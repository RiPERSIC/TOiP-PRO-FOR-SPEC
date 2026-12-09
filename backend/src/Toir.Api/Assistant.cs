using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Toir.Api;

public static class Assistant
{
    private static readonly HttpClient Client = new() { Timeout = TimeSpan.FromSeconds(30) };

    public static void Map(Api api, RouteGroupBuilder group) => api.Map(group, "POST", "/assistant", Ask);

    private static async Task<object?> Ask(Call call)
    {
        call.Body.Allowed("mode question orderId draft");
        var mode = call.Body.Text("mode", true, 20);
        if (mode is not ("question" or "rewrite_report")) throw new ApiError(400, "Неизвестный режим помощника");
        var question = call.Body.Text("question", mode == "question", 1000);
        var draft = call.Body.Text("draft", mode == "rewrite_report", 5000);
        var orderId = call.Body.Text("orderId", false, 80);
        Row? order = null;
        if (orderId is not null) order = await Domain.Order(call, orderId);
        if (mode == "rewrite_report" && order is null) throw new ApiError(400, "Для отчёта нужна заявка");

        var key = Environment.GetEnvironmentVariable("GEMINI_API_KEY");
        var model = Environment.GetEnvironmentVariable("GEMINI_MODEL") ?? "gemini-flash-latest";
        if (string.IsNullOrWhiteSpace(key)) throw new ApiError(503, "Ключ Gemini API ещё не настроен на сервере");
        if (!System.Text.RegularExpressions.Regex.IsMatch(model, "^[A-Za-z0-9._-]+$"))
            throw new ApiError(500, "Некорректная модель Gemini");

        string context;
        if (order is null)
        {
            var scope = new Filter();
            Domain.OrderScope(call, scope);
            var recent = await call.Db.Query(
                "SELECT w.number,w.description,w.status FROM work_orders w WHERE " + scope + " ORDER BY w.created_at DESC LIMIT 10",
                scope.Args.ToArray());
            context = recent.Count == 0 ? "Доступных заявок нет." : "Последние доступные заявки:\n" +
                string.Join("\n", recent.Select(x => $"{x.Str("number")}: {x.Str("description")}; статус {x.Str("status")}"));
        }
        else context = $"Заявка {order.Str("number")}; описание: {order.Str("description")}; статус: {order.Str("status")}; текущий отчёт: {order.Str("report")}.";
        var instruction = mode == "rewrite_report"
            ? "Перепиши черновик отчёта по-русски ясно и профессионально. Не добавляй факты, работы, материалы или результаты, которых нет в черновике. Верни только новый текст отчёта, максимум 5000 символов."
            : "Отвечай по-русски на вопрос о заявке и работе системы. Используй только данные заявки ниже. Если сведений недостаточно, прямо скажи об этом. Не выдумывай данные базы.";
        var prompt = mode == "rewrite_report" ? $"{context}\nЧерновик: {draft}" : $"{context}\nВопрос: {question}";
        var payload = new JsonObject
        {
            ["systemInstruction"] = new JsonObject { ["parts"] = new JsonArray(new JsonObject { ["text"] = instruction }) },
            ["contents"] = new JsonArray(new JsonObject
            {
                ["role"] = "user",
                ["parts"] = new JsonArray(new JsonObject { ["text"] = prompt })
            }),
            ["generationConfig"] = new JsonObject { ["maxOutputTokens"] = 1200 }
        };
        using var request = new HttpRequestMessage(HttpMethod.Post,
            $"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent");
        request.Headers.Add("x-goog-api-key", key);
        request.Content = new StringContent(payload.ToJsonString(), Encoding.UTF8, "application/json");
        try
        {
            using var response = await Client.SendAsync(request, call.Http.RequestAborted);
            if (!response.IsSuccessStatusCode) throw new ApiError(502, "Gemini API отклонил запрос или временно недоступен");
            var json = JsonNode.Parse(await response.Content.ReadAsStringAsync(call.Http.RequestAborted));
            var parts = json?["candidates"]?[0]?["content"]?["parts"] as JsonArray;
            var answer = parts is null ? null : string.Join("\n", parts.Select(p => p?["text"]?.GetValue<string>()).Where(p => !string.IsNullOrWhiteSpace(p))).Trim();
            if (string.IsNullOrWhiteSpace(answer)) throw new ApiError(502, "ИИ сервис вернул пустой ответ");
            return new { answer = answer.Length > 5000 ? answer[..5000] : answer };
        }
        catch (HttpRequestException) { throw new ApiError(502, "Нет соединения с ИИ сервисом"); }
        catch (TaskCanceledException) when (!call.Http.RequestAborted.IsCancellationRequested) { throw new ApiError(504, "ИИ сервис не ответил вовремя"); }
        catch (JsonException) { throw new ApiError(502, "Gemini API вернул некорректный ответ"); }
    }
}
