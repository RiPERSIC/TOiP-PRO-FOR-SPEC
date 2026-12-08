using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Konscious.Security.Cryptography;
using Microsoft.IdentityModel.Tokens;

namespace Toir.Api;

public sealed class Security(AppSettings settings)
{
    private readonly JwtSecurityTokenHandler handler = new() { MapInboundClaims = false };
    public static async Task<string> HashPassword(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(16);
        using var a = new Argon2id(Encoding.UTF8.GetBytes(password)) { Salt = salt, MemorySize = 65536, Iterations = 3, DegreeOfParallelism = 4 };
        var hash = await a.GetBytesAsync(32);
        return $"$argon2id$v=19$m=65536,t=3,p=4${Convert.ToBase64String(salt).TrimEnd('=')}${Convert.ToBase64String(hash).TrimEnd('=')}";
    }
    public static async Task<bool> VerifyPassword(string password, string encoded)
    {
        try
        {
            var parts = encoded.Split('$');
            if (parts.Length != 6 || parts[1] != "argon2id" || parts[2] != "v=19")
                return false;
            var parameters = parts[3].Split(',').Select(s => s.Split('=')).ToDictionary(s => s[0], s => int.Parse(s[1]));
            if (parameters["m"] is < 8192 or > 262144 || parameters["t"] is < 1 or > 10 || parameters["p"] is < 1 or > 16)
                return false;
            static byte[] Decode(string s) => Convert.FromBase64String(s.PadRight((s.Length + 3) / 4 * 4, '='));
            var hash = Decode(parts[5]);
            using var a = new Argon2id(Encoding.UTF8.GetBytes(password)) { Salt = Decode(parts[4]), MemorySize = parameters["m"], Iterations = parameters["t"], DegreeOfParallelism = parameters["p"] };
            return CryptographicOperations.FixedTimeEquals(await a.GetBytesAsync(hash.Length), hash);
        }
        catch (Exception e) when (e is FormatException or ArgumentException or KeyNotFoundException) { return false; }
    }
    public string Sign(Row user, string sid, string type)
    {
        var now = Json.Now;
        var claims = new List<Claim> { new("sub", user.Str("id")), new("sid", sid), new("typ", type), new("iat", new DateTimeOffset(now).ToUnixTimeSeconds().ToString(), ClaimValueTypes.Integer64) };
        if (type == "refresh")
            claims.Add(new("jti", Convert.ToHexString(RandomNumberGenerator.GetBytes(24))));
        else
            claims.Add(new("role", user.Str("role")));
        return handler.WriteToken(new JwtSecurityToken("toir-prof", "toir-clients", claims, now, type == "access" ? now.AddHours(1) : now.AddDays(7),
            new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(settings.JwtSecret)), SecurityAlgorithms.HmacSha256)));
    }
    public ClaimsPrincipal Decode(string token, string type = "access")
    {
        try
        {
            var principal = handler.ValidateToken(token, new TokenValidationParameters
            {
                ValidateIssuerSigningKey = true,
                IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(settings.JwtSecret)),
                ValidateIssuer = true,
                ValidIssuer = "toir-prof",
                ValidateAudience = true,
                ValidAudience = "toir-clients",
                ValidateLifetime = true,
                RequireExpirationTime = true,
                ClockSkew = TimeSpan.Zero,
                ValidAlgorithms = [SecurityAlgorithms.HmacSha256]
            }, out _);
            if (principal.FindFirstValue("typ") != type || principal.FindFirstValue("sid") is null || principal.FindFirstValue("sub") is null)
                throw new ApiError(401, "Недействительный тип токена");
            return principal;
        }
        catch (SecurityTokenException) { throw new ApiError(401, "Недействительный или истёкший токен"); }
        catch (ArgumentException) { throw new ApiError(401, "Недействительный токен"); }
    }
    public async Task<object> Tokens(Db db, Row user, string? existingSession = null)
    {
        var sid = existingSession ?? Json.Id();
        var refresh = Sign(user, sid, "refresh");
        if (existingSession is null)
            await db.Insert("auth_sessions", new Row { ["id"] = sid, ["user_id"] = user.Str("id"), ["refresh_hash"] = Json.Hash(refresh), ["expires_at"] = Json.Now.AddDays(7) });
        else
            await db.Query("UPDATE auth_sessions SET refresh_hash=$1,expires_at=$2 WHERE id=$3", Json.Hash(refresh), Json.Now.AddDays(7), sid);
        return new
        {
            accessToken = Sign(user, sid, "access"),
            refreshToken = refresh,
            expiresIn = 3600,
            user = Wire.Of(user)
        };
    }
    public async Task<Row> Authenticate(Db db, HttpContext http)
    {
        var header = http.Request.Headers.Authorization.ToString();
        if (!header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            throw new ApiError(401, "Требуется Bearer-токен");
        var claims = Decode(header[7..]);
        var user = await db.One("SELECT u.*,s.id AS session_id FROM users u JOIN auth_sessions s ON s.user_id=u.id WHERE u.id=$1 AND s.id=$2 AND u.active AND s.revoked_at IS NULL AND s.expires_at>now()", claims.FindFirstValue("sub"), claims.FindFirstValue("sid"));
        if (user is null)
            throw new ApiError(401, "Сессия завершена или пользователь заблокирован");
        await db.Query("SELECT set_config('app.actor_id',$1,true),set_config('app.ip',$2,true)", user.Str("id"), http.Connection.RemoteIpAddress?.ToString() ?? "unknown");
        return user;
    }
    public static void Require(Row user, params string[] roles)
    {
        if (!roles.Contains(user.Str("role")))
            throw new ApiError(403, "Недостаточно прав");
    }
}
