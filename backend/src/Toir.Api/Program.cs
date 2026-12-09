using System.Security.Claims;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.HttpsPolicy;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.HttpOverrides;
using Npgsql;
using Toir.Api;

var root = Environment.GetEnvironmentVariable("TOIR_ROOT") ?? Directory.GetCurrentDirectory();
while (!File.Exists(Path.Combine(root, "sql", "schema.sql"))) { root = Directory.GetParent(root)?.FullName ?? throw new InvalidOperationException("Cannot locate sql/schema.sql; run from the project root."); }
var settings = AppSettings.Load(root);
var source = NpgsqlDataSource.Create(settings.ConnectionString);
if (args.Contains("--migrate")) { await Bootstrap.Migrate(settings, source); Console.WriteLine("PostgreSQL schema ready"); await source.DisposeAsync(); return; }
if (args.Contains("--seed")) { await Bootstrap.Seed(settings, source); Console.WriteLine("Demo data ready: admin@toir-prof.ru / toir2027"); await source.DisposeAsync(); return; }
if (args.Contains("--example-data")) { await ExampleData.Add(source); await source.DisposeAsync(); return; }
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSingleton(settings);
builder.Services.AddSingleton(source);
builder.Services.AddSingleton<Security>();
builder.Services.AddSingleton<EventHub>();
builder.Services.AddSingleton<Api>();

if (settings.RequireHttps)
{
    builder.Services.Configure<ForwardedHeadersOptions>(o =>
    {
        o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto | ForwardedHeaders.XForwardedHost;
        // The API normally runs behind a local reverse proxy (Caddy/Nginx/IIS).
        o.KnownIPNetworks.Clear();
        o.KnownProxies.Clear();
        o.ForwardLimit = 1;
    });
    builder.Services.AddHsts(o =>
    {
        o.MaxAge = TimeSpan.FromDays(365);
        o.IncludeSubDomains = true;
        o.Preload = false;
    });
    builder.Services.Configure<HttpsRedirectionOptions>(o =>
    {
        o.HttpsPort = 443;
        o.RedirectStatusCode = StatusCodes.Status307TemporaryRedirect;
    });
}
builder.Services.Configure<FormOptions>(o => { o.MultipartBodyLengthLimit = 6 * 1024 * 1024; o.ValueLengthLimit = 1024 * 1024; });
builder.WebHost.ConfigureKestrel(k => k.Limits.MaxRequestBodySize = 6 * 1024 * 1024);
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.WithOrigins(settings.CorsOrigins).WithMethods("GET", "POST", "PUT", "DELETE", "OPTIONS").WithHeaders("Authorization", "Content-Type", "Idempotency-Key", "X-Request-ID").WithExposedHeaders("Retry-After", "Content-Disposition", "X-Request-ID")));
if (Environment.GetEnvironmentVariable("DISABLE_HOUSEKEEPING") != "1") builder.Services.AddHostedService<Housekeeping>();
var app = builder.Build();
if (settings.RequireHttps)
{
    app.UseForwardedHeaders();
    app.UseHsts();
    app.UseHttpsRedirection();
}
Files.RegisterFont(settings);
app.UseCors();
app.Use(async (http, next) =>
{
    var rid = Guid.NewGuid().ToString();
    http.Response.Headers["X-Request-ID"] = rid;
    http.Response.Headers.CacheControl = "no-store";
    http.Response.Headers["X-Content-Type-Options"] = "nosniff";
    try
    {
        var request = http.Request;
        var max = request.Path.Value?.Contains("/import/") == true ? 6 * 1024 * 1024 : 1024 * 1024;
        var bodyLimit = http.Features.Get<IHttpMaxRequestBodySizeFeature>();
        if (bodyLimit is { IsReadOnly: false }) bodyLimit.MaxRequestBodySize = max;
        if (request.ContentLength > max)
            throw new ApiError(400, "Превышен размер запроса");
        if (request.Method != "OPTIONS" && request.Path.StartsWithSegments("/api"))
        {
            var identity = "ip:" + http.Connection.RemoteIpAddress;
            var auth = request.Headers.Authorization.ToString();
            if (auth.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
                try
                {
                    identity = "user:" + app.Services.GetRequiredService<Security>().Decode(auth[7..]).FindFirstValue("sub");
                }
                catch (ApiError) { }
            await Limit(identity, settings.RateLimit, source);
            if (request.Path.Value!.EndsWith("/auth/login") || request.Path.Value.EndsWith("/auth/refresh"))
                await Limit("auth:" + http.Connection.RemoteIpAddress, settings.LoginRateLimit, source);
        }
        await next();
        if (http.Response.StatusCode is 404 or 405 && !http.Response.HasStarted)
            throw new ApiError(404, "Маршрут не найден");
    }
    catch (Exception e) when (!http.Response.HasStarted)
    {
        var error = e switch
        {
            ApiError a => a,
            PostgresException p => DatabaseError(p),
            JsonException => new ApiError(400, "Некорректный JSON"),
            BadHttpRequestException => new ApiError(400, "Некорректный запрос"),
            _ => new ApiError(500, "Внутренняя ошибка сервера")
        };
        if (error.Status == 500)
            app.Logger.LogError("Request {Id} failed: {Type}", rid, e.GetType().Name);
        http.Response.StatusCode = error.Status;
        if (error.Status == 429)
            http.Response.Headers.RetryAfter = (60 - DateTime.UtcNow.Second).ToString();
        await http.Response.WriteAsJsonAsync(new
        {
            success = false,
            data = (object?)null,
            message = error.Message,
            error_code = error.Code,
            details = error.Details
        }, Json.Options);
    }
});
app.UseSwaggerUI(o => { o.RoutePrefix = "docs"; o.SwaggerEndpoint("/openapi.json", "ТОиР-Проф C# API 2.0"); });
app.MapGet("/openapi.json", () => Results.File(Path.Combine(settings.Root, "docs", "openapi.json"), "application/json"));
app.MapGet("/health", async () => { await using var connection = await source.OpenConnectionAsync(); await new Db(connection).One("SELECT 1"); return Results.Json(Json.Ok(new { status = "ok", database = "postgresql", contract = "2.0.0", runtime = "ASP.NET Core / C#" }), Json.Options); });
var api = app.Services.GetRequiredService<Api>();
var security = app.Services.GetRequiredService<Security>();
var events = app.Services.GetRequiredService<EventHub>();
foreach (var prefix in new[] { "/api/v1", "/api" })
{
    var g = app.MapGroup(prefix);
    People.Map(api, g, security); Catalogs.Map(api, g); Schedules.Map(api, g); WorkOrders.Map(api, g); Analytics.Map(api, g); Reports.Map(api, g); Files.Map(api, g, settings); Assistant.Map(api, g); OneC.Map(api, g);
    g.MapGet("/events", async (HttpContext http) => await EventStream.Stream(http, security, events, source))
        .WithMetadata(new ApiRoute("GET", "/events"));
}
await app.RunAsync();

static async Task Limit(string key, int limit, NpgsqlDataSource source) { await using var conn = await source.OpenConnectionAsync(); var r = await new Db(conn).One("INSERT INTO rate_buckets(key,bucket,hits) VALUES($1,floor(extract(epoch FROM clock_timestamp())/60)::bigint,1) ON CONFLICT(key,bucket) DO UPDATE SET hits=rate_buckets.hits+1 RETURNING hits", key); if (r!.Num("hits") > limit) throw new ApiError(429, "Превышен лимит запросов"); }
static ApiError DatabaseError(PostgresException e) => e.SqlState switch
{
    "23505" => new(409, "Дубликат уникального значения"),
    "23P01" => new(409, "Бригада занята в пересекающийся период"),
    "23503" => new(409, "Связанная запись отсутствует или используется"),
    "23514" => e.MessageText switch
    {
        "Invalid work order dates" => new(400, "Неверная последовательность дат заявки"),
        "Equipment start cannot be in the future" => new(400, "Дата ввода в работу не может быть в будущем"),
        "Decommissioned equipment cannot be reactivated" => new(409, "Списанное оборудование нельзя вернуть в работу"),
        "Cannot cancel a started order" => new(409, "Начатую заявку нельзя отменить"),
        "Invalid work order transition" => new(409, "Недопустимый переход статуса"),
        "Insufficient material stock" => new(409, "Недостаточный остаток материала"),
        "Usage requires an in-progress order" => new(409, "Списание доступно только во время выполнения"),
        "Material usages are immutable" => new(409, "Списания нельзя изменять"),
        "Only created orders can be deleted" => new(409, "Удаляется только созданная заявка"),
        _ => new(400, "Нарушено ограничение данных")
    },
    "23502" or "22007" or "22008" or "22P02" or "22003" => new(400, "Некорректное значение поля"),
    "40001" or "40P01" => new(409, "Конкурирующее изменение: повторите запрос"),
    _ => new(500, "Внутренняя ошибка сервера")
};
public partial class Program
{
}
