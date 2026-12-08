// Example for a .NET desktop client's transport layer. Add to your own C# project.
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

public sealed class ToirClient(string baseUrl) : IDisposable
{
    private readonly HttpClient http = new() { BaseAddress = new Uri(baseUrl.TrimEnd('/') + "/") };

    public async Task LoginAsync(string email, string password)
    {
        using var response = await http.PostAsJsonAsync("auth/login", new { email, password });
        var data = await ReadAsync(response);
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", data!["accessToken"]!.GetValue<string>());
        // Store refreshToken in the platform's protected credential store in the real client.
    }

    public async Task<JsonNode?> GetEquipmentAsync()
    {
        using var response = await http.GetAsync("equipment?page=1&pageSize=25");
        return await ReadAsync(response);
    }

    public async Task SaveReportAsync(string type, string format, string destination)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "export/report")
        {
            Content = JsonContent.Create(new { type, format })
        };
        request.Headers.Add("Idempotency-Key", Guid.NewGuid().ToString());
        using var created = await http.SendAsync(request);
        var link = await ReadAsync(created);
        var origin = new Uri(http.BaseAddress!.GetLeftPart(UriPartial.Authority));
        var url = new Uri(origin, link!["url"]!.GetValue<string>());
        using var download = await http.GetAsync(url);
        download.EnsureSuccessStatusCode();
        await File.WriteAllBytesAsync(destination, await download.Content.ReadAsByteArrayAsync());
    }

    private static async Task<JsonNode?> ReadAsync(HttpResponseMessage response)
    {
        var envelope = await response.Content.ReadFromJsonAsync<JsonObject>();
        if (!response.IsSuccessStatusCode || envelope?["success"]?.GetValue<bool>() != true)
            throw new HttpRequestException(envelope?["message"]?.ToString() ?? "Некорректный ответ API", null, response.StatusCode);
        return envelope["data"];
    }

    public void Dispose() => http.Dispose();
}
