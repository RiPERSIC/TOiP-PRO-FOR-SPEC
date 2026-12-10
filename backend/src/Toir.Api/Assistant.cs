using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Toir.Api;

public static class Assistant
{
    private static readonly HttpClient Client = new() { Timeout = TimeSpan.FromSeconds(20) };

    public static void Map(Api api, RouteGroupBuilder group) => api.Map(group, "POST", "/assistant", Ask);

    private static async Task<object?> Ask(Call call)
    {
        call.Body.Allowed("mode question orderId draft history");
        var mode = call.Body.Text("mode", true, 20);
        if (mode is not ("question" or "chat" or "rewrite_report")) throw new ApiError(400, "Неизвестный режим помощника");
        var question = call.Body.Text("question", mode is "question" or "chat", 1000);
        var draft = call.Body.Text("draft", mode == "rewrite_report", 5000);
        var orderId = call.Body.Text("orderId", false, 80);
        var history = new JsonArray();
        if (call.Body.ContainsKey("history"))
        {
            if (mode != "chat" || call.Body["history"] is not JsonArray messages || messages.Count > 12)
                throw new ApiError(400, "История чата должна содержать не более 12 сообщений");
            foreach (var item in messages)
            {
                if (item is not JsonObject message) throw new ApiError(400, "Некорректное сообщение чата");
                message.Allowed("role text");
                var role = message.Enum("role", "user model");
                var messageText = message.Text("text", true, 1000)!;
                history.Add(new JsonObject { ["role"] = role, ["parts"] = new JsonArray(new JsonObject { ["text"] = messageText }) });
            }
        }
        Row? order = null;
        if (orderId is not null) order = await Domain.Order(call, orderId);
        if (mode == "rewrite_report" && order is null) throw new ApiError(400, "Для отчёта нужна заявка");

        var key = Environment.GetEnvironmentVariable("GEMINI_API_KEY");
        var model = Environment.GetEnvironmentVariable("GEMINI_MODEL") ?? "gemini-flash-latest";
        var fallbackModel = Environment.GetEnvironmentVariable("GEMINI_FALLBACK_MODEL") ?? "gemini-flash-lite-latest";
        if (string.IsNullOrWhiteSpace(key)) throw new ApiError(503, "Ключ Gemini API ещё не настроен на сервере");
        if (!System.Text.RegularExpressions.Regex.IsMatch(model, "^[A-Za-z0-9._-]+$")
            || !System.Text.RegularExpressions.Regex.IsMatch(fallbackModel, "^[A-Za-z0-9._-]+$"))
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
        var instruction = mode switch
        {
            "rewrite_report" => "Перепиши черновик отчёта по-русски ясно и профессионально. Не добавляй факты, работы, материалы или результаты, которых нет в черновике. Верни только новый текст отчёта, максимум 5000 символов.",
            "chat" => "Ты чат-помощник ТОиР-Проф. Отвечай по-русски на общие вопросы и веди диалог с учётом истории. Факты о конкретных заявках бери только из приведённых данных базы; если их недостаточно, прямо скажи об этом. Если пользователь просит изменить описание выбранной незавершённой заявки, предложи новый текст до 500 символов без выдуманных фактов. Верни JSON объект с полями answer (текст ответа) и proposedDescription (новое описание или null). При отсутствии выбранной незавершённой заявки proposedDescription всегда null. Ты только предлагаешь изменение; сохранение выполняется отдельно после подтверждения пользователя.",
            _ => "Отвечай по-русски на вопрос о заявке и работе системы. Используй только данные заявки ниже. Если сведений недостаточно, прямо скажи об этом. Не выдумывай данные базы."
        };
        var prompt = mode == "rewrite_report" ? $"{context}\nЧерновик: {draft}" : $"{context}\nВопрос: {question}";
        history.Add(new JsonObject { ["role"] = "user", ["parts"] = new JsonArray(new JsonObject { ["text"] = prompt }) });
        var payload = new JsonObject
        {
            ["systemInstruction"] = new JsonObject { ["parts"] = new JsonArray(new JsonObject { ["text"] = instruction }) },
            ["contents"] = history,
            ["generationConfig"] = new JsonObject { ["maxOutputTokens"] = 1600 }
        };
        if (mode == "chat") ((JsonObject)payload["generationConfig"]!)["responseMimeType"] = "application/json";
        try
        {
            for (var attempt = 0; ; attempt++)
            {
            using var request = new HttpRequestMessage(HttpMethod.Post,
                $"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent");
            request.Headers.Add("x-goog-api-key", key);
            request.Content = new StringContent(payload.ToJsonString(), Encoding.UTF8, "application/json");
            using var response = await Client.SendAsync(request, call.Http.RequestAborted);
            if (((int)response.StatusCode is 500 or 502 or 503) && attempt < 2)
            {
                model = fallbackModel;
                await Task.Delay(TimeSpan.FromMilliseconds((1 << attempt) * 1000 + Random.Shared.Next(200, 700)), call.Http.RequestAborted);
                continue;
            }
            if (!response.IsSuccessStatusCode)
            {
                var status = (int)response.StatusCode;
                var message = status switch
                {
                    400 => "Gemini API отклонил формат запроса",
                    401 or 403 => "Ключ Gemini API не принят сервером Google",
                    429 => "Лимит запросов Gemini API исчерпан",
                    500 or 502 or 503 => "Gemini API временно недоступен",
                    _ => "Gemini API отклонил запрос"
                };
                throw new ApiError(502, message, new { upstreamStatus = status });
            }
            var json = JsonNode.Parse(await response.Content.ReadAsStringAsync(call.Http.RequestAborted));
            var parts = json?["candidates"]?[0]?["content"]?["parts"] as JsonArray;
            var answer = parts is null ? null : string.Join("\n", parts.Select(p => p?["text"]?.GetValue<string>()).Where(p => !string.IsNullOrWhiteSpace(p))).Trim();
            if (string.IsNullOrWhiteSpace(answer)) throw new ApiError(502, "ИИ сервис вернул пустой ответ");
            if (mode == "chat")
            {
                JsonObject? chat;
                try { chat = JsonNode.Parse(answer) as JsonObject; }
                catch (JsonException) { chat = null; }
                if (chat is null) throw new ApiError(502, "Gemini API вернул некорректный ответ чата");
                var reply = chat.Text("answer", true, 5000)!;
                var editable = order is not null
                    && order.Str("status") is not ("completed" or "closed" or "cancelled")
                    && WantsDescriptionEdit(question!);
                var proposal = editable ? chat.Text("proposedDescription", false, 500) : null;
                if (proposal is not null && (proposal.Length == 0 || proposal == order!.Str("description"))) proposal = null;
                return new { answer = reply, editProposal = proposal is null ? null : new { orderId, description = proposal, expectedDescription = order!.Str("description") } };
            }
            return new { answer = answer.Length > 5000 ? answer[..5000] : answer };
            }
        }
        catch (HttpRequestException) { throw new ApiError(502, "Нет соединения с ИИ сервисом"); }
        catch (TaskCanceledException) when (!call.Http.RequestAborted.IsCancellationRequested) { throw new ApiError(504, "ИИ сервис не ответил вовремя"); }
        catch (JsonException) { throw new ApiError(502, "Gemini API вернул некорректный ответ"); }
    }

    private static bool WantsDescriptionEdit(string question) =>
        System.Text.RegularExpressions.Regex.IsMatch(question,
            @"\b(измени\w*|изменить|редактир\w*|отредактир\w*|исправ\w*|поменя\w*|перепиш\w*|переформулир\w*|обнов\w*|переоформ\w*|сдела\w*)\b",
            System.Text.RegularExpressions.RegexOptions.IgnoreCase)
        && System.Text.RegularExpressions.Regex.IsMatch(question,
            @"\b(описани\w*|заявк\w*|текст\w*)\b",
            System.Text.RegularExpressions.RegexOptions.IgnoreCase);
}
