using System.Net;
using System.Text;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

public sealed class ApiClientTests
{
    [Fact]
    public async Task Login_parses_envelope_and_stores_session()
    {
        var handler = new StubHandler(_ => Json(HttpStatusCode.OK,
            """{"success":true,"data":{"accessToken":"a1","refreshToken":"r1","expiresIn":3600,"user":{"id":"US-1","email":"admin@toir-prof.ru","phone":null,"fullName":"Администратор","position":"Администратор","role":"admin","workshopId":null,"brigadeId":null,"isActive":true,"createdAt":"2026-12-07T06:57:57+00:00"}},"message":"Вход выполнен"}"""));
        var session = new SessionService();
        var api = new ApiClient(new HttpClient(handler), session);

        var result = await api.LoginAsync("http://127.0.0.1:18000/api/v1/", "admin@toir-prof.ru", "toir2027");

        Assert.Equal("a1", result.AccessToken);
        Assert.Equal("r1", result.RefreshToken);
        Assert.True(session.IsAuthenticated);
        Assert.Equal("http://127.0.0.1:18000/api/v1", session.BaseUrl);
        var request = Assert.Single(handler.Requests);
        Assert.Equal(HttpMethod.Post, request.Method);
        Assert.Equal("/api/v1/auth/login", request.Uri.AbsolutePath);
        Assert.Contains("admin@toir-prof.ru", request.Body);
        Assert.Null(request.Authorization);
    }

    [Fact]
    public async Task Validation_error_exposes_message_code_and_fields()
    {
        var handler = new StubHandler(_ => Json(HttpStatusCode.BadRequest,
            """{"success":false,"data":null,"message":"Некорректно заполнены поля","error_code":"VALIDATION_ERROR","details":[{"field":"email","message":"Неверный email"}]}"""));
        var api = new ApiClient(new HttpClient(handler), new SessionService());

        var error = await Assert.ThrowsAsync<ApiException>(() =>
            api.LoginAsync("http://127.0.0.1:18000/api/v1", "bad", "short"));

        Assert.Equal(400, error.StatusCode);
        Assert.Equal("VALIDATION_ERROR", error.ErrorCode);
        Assert.Equal("Некорректно заполнены поля", error.Message);
        var field = Assert.Single(error.FieldErrors);
        Assert.Equal("email", field.Field);
        Assert.Equal("Неверный email", field.Message);
    }

    [Fact]
    public async Task Network_failure_is_reported_as_status_zero()
    {
        var handler = new StubHandler(_ => throw new HttpRequestException("connection refused"));
        var api = new ApiClient(new HttpClient(handler), new SessionService());

        var error = await Assert.ThrowsAsync<ApiException>(() => api.GetMeAsync());

        Assert.Equal(0, error.StatusCode);
        Assert.Equal("NETWORK_ERROR", error.ErrorCode);
        Assert.True(error.IsNetworkError);
    }

    [Fact]
    public async Task Unauthorized_request_refreshes_and_retries_with_same_idempotency_key()
    {
        var handler = new StubHandler(
            _ => Json(HttpStatusCode.Unauthorized, """{"success":false,"data":null,"message":"expired","error_code":"UNAUTHORIZED"}"""),
            _ => Json(HttpStatusCode.OK, LoginJson("access-2", "refresh-2")),
            _ => Json(HttpStatusCode.OK, WorkOrderJson()));
        var session = new SessionService();
        session.SetLogin("http://127.0.0.1:18000/api/v1", new LoginResult("access-1", "refresh-1", 3600, TestData.User()));
        var api = new ApiClient(new HttpClient(handler), session);

        var order = await api.StartWorkOrderAsync("WO-1");

        Assert.Equal("WO-1", order.Id);
        Assert.Equal("access-2", session.AccessToken);
        Assert.Equal(3, handler.Requests.Count);
        Assert.Equal("/api/v1/auth/refresh", handler.Requests[1].Uri.AbsolutePath);
        Assert.Contains("refresh-1", handler.Requests[1].Body);
        Assert.Equal("Bearer access-1", handler.Requests[0].Authorization);
        Assert.Equal("Bearer access-2", handler.Requests[2].Authorization);
        Assert.NotNull(handler.Requests[0].IdempotencyKey);
        Assert.Equal(handler.Requests[0].IdempotencyKey, handler.Requests[2].IdempotencyKey);
    }

    [Fact]
    public async Task Failed_refresh_clears_session_and_raises_expired()
    {
        var handler = new StubHandler(
            _ => Json(HttpStatusCode.Unauthorized, """{"success":false,"data":null,"message":"expired","error_code":"UNAUTHORIZED"}"""),
            _ => Json(HttpStatusCode.Unauthorized, """{"success":false,"data":null,"message":"bad refresh","error_code":"UNAUTHORIZED"}"""));
        var session = new SessionService();
        session.SetLogin("http://127.0.0.1:18000/api/v1", new LoginResult("access-1", "refresh-1", 3600, TestData.User()));
        var expired = false;
        session.SessionExpired += () => expired = true;
        var api = new ApiClient(new HttpClient(handler), session);

        var error = await Assert.ThrowsAsync<ApiException>(() => api.CloseWorkOrderAsync("WO-1"));

        Assert.Equal(401, error.StatusCode);
        Assert.False(session.IsAuthenticated);
        Assert.True(expired);
        Assert.Equal(2, handler.Requests.Count);
    }

    [Fact]
    public async Task Network_failure_during_refresh_preserves_session()
    {
        var handler = new StubHandler(
            _ => Json(HttpStatusCode.Unauthorized, """{"success":false,"data":null,"message":"expired","error_code":"UNAUTHORIZED"}"""),
            _ => throw new HttpRequestException("connection refused"));
        var session = new SessionService();
        session.SetLogin("http://127.0.0.1:18000/api/v1", new LoginResult("access-1", "refresh-1", 3600, TestData.User()));
        var expired = false;
        session.SessionExpired += () => expired = true;
        var api = new ApiClient(new HttpClient(handler), session);

        var error = await Assert.ThrowsAsync<ApiException>(() => api.GetMeAsync());

        Assert.True(error.IsNetworkError);
        Assert.True(session.IsAuthenticated);
        Assert.Equal("refresh-1", session.RefreshToken);
        Assert.False(expired);
    }

    [Fact]
    public async Task Export_download_is_anonymous_and_accepts_same_origin()
    {
        var handler = new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new ByteArrayContent([10, 20, 30])
        });
        var session = new SessionService();
        session.SetLogin("http://127.0.0.1:18000/api/v1", new LoginResult("access-1", "refresh-1", 3600, TestData.User()));
        var api = new ApiClient(new HttpClient(handler), session);

        var bytes = await api.DownloadExportAsync("/api/v1/export/file/token");

        Assert.Equal([10, 20, 30], bytes);
        var request = Assert.Single(handler.Requests);
        Assert.Null(request.Authorization);
        Assert.Equal("/api/v1/export/file/token", request.Uri.AbsolutePath);
    }

    [Fact]
    public async Task Export_download_rejects_foreign_host()
    {
        var handler = new StubHandler();
        var session = new SessionService();
        session.SetLogin("http://127.0.0.1:18000/api/v1", new LoginResult("access-1", "refresh-1", 3600, TestData.User()));
        var api = new ApiClient(new HttpClient(handler), session);

        var error = await Assert.ThrowsAsync<ApiException>(() => api.DownloadExportAsync("http://evil.example/report.pdf"));

        Assert.Equal(400, error.StatusCode);
        Assert.Empty(handler.Requests);
    }

    private static HttpResponseMessage Json(HttpStatusCode status, string json) => new(status)
    {
        Content = new StringContent(json, Encoding.UTF8, "application/json")
    };

    private static string LoginJson(string access, string refresh) =>
        """{"success":true,"data":{"accessToken":"__ACCESS__","refreshToken":"__REFRESH__","expiresIn":3600,"user":{"id":"US-1","email":"admin@toir-prof.ru","phone":null,"fullName":"Администратор","position":"Администратор","role":"admin","workshopId":null,"brigadeId":null,"isActive":true,"createdAt":"2026-12-07T06:57:57+00:00"}},"message":"ok"}"""
            .Replace("__ACCESS__", access, StringComparison.Ordinal)
            .Replace("__REFRESH__", refresh, StringComparison.Ordinal);

    private static string WorkOrderJson() =>
        """{"success":true,"data":{"id":"WO-1","number":"Z-2026-000001","equipmentId":"EQ-001","equipmentName":"Станок","equipmentModel":"16К20","maintenanceTypeId":null,"scheduleEntryId":null,"createdById":"US-1","createdByName":"Администратор","brigadeId":"BR-1","brigadeCode":"Бригада №1","type":"planned","priority":"medium","description":"Работы","reason":null,"status":"in_progress","plannedStart":"2026-12-07T10:00:00+03:00","plannedEnd":"2026-12-07T18:00:00+03:00","actualStart":null,"actualEnd":null,"completionReport":null,"cancelReason":null,"createdAt":"2026-12-06T10:00:00+03:00","updatedAt":"2026-12-07T10:00:00+03:00","downtimeHours":0,"isOverdue":false},"message":"ok"}""";
}

internal sealed record CapturedRequest(
    HttpMethod Method,
    Uri Uri,
    string? Authorization,
    string? IdempotencyKey,
    string Body);

internal sealed class StubHandler : HttpMessageHandler
{
    private readonly Queue<Func<HttpRequestMessage, HttpResponseMessage>> _responses;

    public StubHandler(params Func<HttpRequestMessage, HttpResponseMessage>[] responses)
    {
        _responses = new Queue<Func<HttpRequestMessage, HttpResponseMessage>>(responses);
    }

    public List<CapturedRequest> Requests { get; } = [];

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var body = request.Content is null
            ? ""
            : request.Content.ReadAsStringAsync(cancellationToken).GetAwaiter().GetResult();
        Requests.Add(new CapturedRequest(
            request.Method,
            request.RequestUri!,
            request.Headers.Authorization?.ToString(),
            request.Headers.TryGetValues("Idempotency-Key", out var keys) ? keys.FirstOrDefault() : null,
            body));
        if (_responses.Count == 0)
            throw new InvalidOperationException("StubHandler: no response configured for " + request.RequestUri);
        return Task.FromResult(_responses.Dequeue()(request));
    }
}
