using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Toir.Prof.Desktop.Models;

namespace Toir.Prof.Desktop.Services;

public sealed class ApiClient : IApiClient
{
    private readonly HttpClient _http;
    private readonly SessionService _session;
    private readonly SemaphoreSlim _refreshLock = new(1, 1);
    private readonly JsonSerializerOptions _json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    public ApiClient(HttpClient http, SessionService session)
    {
        _http = http;
        _session = session;
    }

    public async Task<LoginResult> LoginAsync(string baseUrl, string email, string password, CancellationToken cancellationToken = default)
    {
        var normalized = ValidateBaseUrl(baseUrl);
        _session.SetBaseUrl(normalized);
        var result = await SendJsonAsync<LoginResult>(
            HttpMethod.Post,
            "/auth/login",
            new { email = email.Trim(), password },
            authorized: false,
            cancellationToken: cancellationToken);
        _session.SetLogin(normalized, result);
        return result;
    }

    public async Task LogoutAsync(CancellationToken cancellationToken = default)
    {
        if (_session.IsAuthenticated)
        {
            try
            {
                await SendJsonAsync<object?>(HttpMethod.Post, "/auth/logout", body: null, cancellationToken: cancellationToken);
            }
            catch (ApiException)
            {
                // Выход должен очищать локальную сессию даже при недоступном сервере.
            }
        }
        _session.Clear();
    }

    public Task<User> GetMeAsync(CancellationToken cancellationToken = default) =>
        SendJsonAsync<User>(HttpMethod.Get, "/auth/me", cancellationToken: cancellationToken);

    public Task<OneCStatus> GetOneCStatusAsync(CancellationToken cancellationToken = default) =>
        SendJsonAsync<OneCStatus>(HttpMethod.Get, "/integrations/1c/status", cancellationToken: cancellationToken);

    public Task<OneCSyncResult> SyncOneCAsync(CancellationToken cancellationToken = default) =>
        SendJsonAsync<OneCSyncResult>(HttpMethod.Post, "/integrations/1c/sync", cancellationToken: cancellationToken);

    public Task<PagedResult<Equipment>> GetEquipmentAsync(EquipmentQuery query, CancellationToken cancellationToken = default)
    {
        var path = Query("/equipment",
            ("page", query.Page.ToString(CultureInfo.InvariantCulture)),
            ("pageSize", query.PageSize.ToString(CultureInfo.InvariantCulture)),
            ("search", query.Search),
            ("status", query.Status),
            ("workshopId", query.WorkshopId),
            ("model", query.Model),
            ("sortBy", query.SortBy),
            ("sortDir", query.SortDir));
        return SendJsonAsync<PagedResult<Equipment>>(HttpMethod.Get, path, cancellationToken: cancellationToken);
    }

    public Task<EquipmentDetail> GetEquipmentDetailAsync(string id, CancellationToken cancellationToken = default) =>
        SendJsonAsync<EquipmentDetail>(HttpMethod.Get, $"/equipment/{Escape(id)}", cancellationToken: cancellationToken);

    public Task<Equipment> CreateEquipmentAsync(EquipmentInput input, CancellationToken cancellationToken = default) =>
        SendJsonAsync<Equipment>(HttpMethod.Post, "/equipment", input, idempotencyKey: NewKey(), cancellationToken: cancellationToken);

    public Task<Equipment> UpdateEquipmentAsync(string id, EquipmentInput input, CancellationToken cancellationToken = default) =>
        SendJsonAsync<Equipment>(HttpMethod.Put, $"/equipment/{Escape(id)}", input, cancellationToken: cancellationToken);

    public async Task DeleteEquipmentAsync(string id, CancellationToken cancellationToken = default) =>
        await SendJsonAsync<object?>(HttpMethod.Delete, $"/equipment/{Escape(id)}", cancellationToken: cancellationToken);

    public Task<List<EquipmentStatusCount>> GetEquipmentStatusSummaryAsync(CancellationToken cancellationToken = default) =>
        SendJsonAsync<List<EquipmentStatusCount>>(HttpMethod.Get, "/equipment/status-summary", cancellationToken: cancellationToken);

    public Task<List<EquipmentDocument>> GetEquipmentDocumentsAsync(string equipmentId, CancellationToken cancellationToken = default) =>
        SendJsonAsync<List<EquipmentDocument>>(HttpMethod.Get, $"/equipment/{Escape(equipmentId)}/documents", cancellationToken: cancellationToken);

    public Task<EquipmentDocument> CreateEquipmentDocumentAsync(string equipmentId, DocumentInput input, CancellationToken cancellationToken = default) =>
        SendJsonAsync<EquipmentDocument>(HttpMethod.Post, $"/equipment/{Escape(equipmentId)}/documents", input, cancellationToken: cancellationToken);

    public Task<List<MaintenanceType>> GetMaintenanceTypesAsync(bool? isActive = null, CancellationToken cancellationToken = default)
    {
        var path = Query("/maintenance-types", ("isActive", isActive is null ? null : isActive.Value ? "true" : "false"));
        return SendJsonAsync<List<MaintenanceType>>(HttpMethod.Get, path, cancellationToken: cancellationToken);
    }

    public Task<List<Material>> GetMaterialsAsync(MaterialQuery query, CancellationToken cancellationToken = default)
    {
        var path = Query("/materials", ("search", query.Search), ("lowStock", query.LowStock ? "true" : null));
        return SendJsonAsync<List<Material>>(HttpMethod.Get, path, cancellationToken: cancellationToken);
    }

    public Task<MaterialDetail> GetMaterialDetailAsync(string id, CancellationToken cancellationToken = default) =>
        SendJsonAsync<MaterialDetail>(HttpMethod.Get, $"/materials/{Escape(id)}", cancellationToken: cancellationToken);

    public Task<Material> CreateMaterialAsync(MaterialInput input, CancellationToken cancellationToken = default) =>
        SendJsonAsync<Material>(HttpMethod.Post, "/materials", input, idempotencyKey: NewKey(), cancellationToken: cancellationToken);

    public Task<Material> UpdateMaterialAsync(string id, MaterialInput input, CancellationToken cancellationToken = default) =>
        SendJsonAsync<Material>(HttpMethod.Put, $"/materials/{Escape(id)}", input, cancellationToken: cancellationToken);

    public Task<PagedResult<ScheduleEntry>> GetScheduleAsync(ScheduleQuery query, CancellationToken cancellationToken = default)
    {
        var path = Query("/maintenance-schedule",
            ("page", query.Page.ToString(CultureInfo.InvariantCulture)),
            ("pageSize", query.PageSize.ToString(CultureInfo.InvariantCulture)),
            ("search", query.Search),
            ("status", query.Status),
            ("maintenanceTypeId", query.MaintenanceTypeId),
            ("from", Date(query.From)),
            ("to", Date(query.To)),
            ("sortBy", query.SortBy),
            ("sortDir", query.SortDir));
        return SendJsonAsync<PagedResult<ScheduleEntry>>(HttpMethod.Get, path, cancellationToken: cancellationToken);
    }

    public Task<List<ScheduleEntry>> GetScheduleUpcomingAsync(int days = 7, CancellationToken cancellationToken = default) =>
        SendJsonAsync<List<ScheduleEntry>>(HttpMethod.Get, Query("/maintenance-schedule/upcoming", ("days", days.ToString(CultureInfo.InvariantCulture))), cancellationToken: cancellationToken);

    public Task<List<ScheduleEntry>> GetScheduleOverdueAsync(CancellationToken cancellationToken = default) =>
        SendJsonAsync<List<ScheduleEntry>>(HttpMethod.Get, "/maintenance-schedule/overdue", cancellationToken: cancellationToken);

    public Task<ScheduleEntry> CreateScheduleAsync(ScheduleInput input, CancellationToken cancellationToken = default) =>
        SendJsonAsync<ScheduleEntry>(HttpMethod.Post, "/maintenance-schedule", input, idempotencyKey: NewKey(), cancellationToken: cancellationToken);

    public Task<ScheduleEntry> UpdateScheduleAsync(string id, ScheduleInput input, CancellationToken cancellationToken = default) =>
        SendJsonAsync<ScheduleEntry>(HttpMethod.Put, $"/maintenance-schedule/{Escape(id)}", input, cancellationToken: cancellationToken);

    public async Task DeleteScheduleAsync(string id, CancellationToken cancellationToken = default) =>
        await SendJsonAsync<object?>(HttpMethod.Delete, $"/maintenance-schedule/{Escape(id)}", cancellationToken: cancellationToken);

    public Task<WorkOrder> CreateRequestFromScheduleAsync(string id, CancellationToken cancellationToken = default) =>
        SendJsonAsync<WorkOrder>(HttpMethod.Post, $"/maintenance-schedule/{Escape(id)}/create-request", body: null, idempotencyKey: NewKey(), cancellationToken: cancellationToken);

    public Task<PagedResult<WorkOrder>> GetWorkOrdersAsync(WorkOrderQuery query, CancellationToken cancellationToken = default)
    {
        var path = Query("/work-orders",
            ("page", query.Page.ToString(CultureInfo.InvariantCulture)),
            ("pageSize", query.PageSize.ToString(CultureInfo.InvariantCulture)),
            ("search", query.Search),
            ("status", query.Status),
            ("priority", query.Priority),
            ("type", query.Type),
            ("brigadeId", query.BrigadeId),
            ("overdue", query.Overdue ? "true" : null),
            ("from", Date(query.From)),
            ("to", Date(query.To)),
            ("sort", query.Sort),
            ("order", query.Order));
        return SendJsonAsync<PagedResult<WorkOrder>>(HttpMethod.Get, path, cancellationToken: cancellationToken);
    }

    public Task<WorkOrderDetail> GetWorkOrderDetailAsync(string id, CancellationToken cancellationToken = default) =>
        SendJsonAsync<WorkOrderDetail>(HttpMethod.Get, $"/work-orders/{Escape(id)}", cancellationToken: cancellationToken);

    public Task<WorkOrder> CreateWorkOrderAsync(WorkOrderInput input, CancellationToken cancellationToken = default) =>
        SendJsonAsync<WorkOrder>(HttpMethod.Post, "/work-orders", input, idempotencyKey: NewKey(), cancellationToken: cancellationToken);

    public Task<WorkOrder> UpdateWorkOrderAsync(string id, WorkOrderUpdate input, CancellationToken cancellationToken = default) =>
        SendJsonAsync<WorkOrder>(HttpMethod.Put, $"/work-orders/{Escape(id)}", input, cancellationToken: cancellationToken);

    public async Task DeleteWorkOrderAsync(string id, CancellationToken cancellationToken = default) =>
        await SendJsonAsync<object?>(HttpMethod.Delete, $"/work-orders/{Escape(id)}", cancellationToken: cancellationToken);

    public Task<WorkOrder> AssignWorkOrderAsync(string id, string brigadeId, CancellationToken cancellationToken = default) =>
        SendJsonAsync<WorkOrder>(HttpMethod.Post, $"/work-orders/{Escape(id)}/assign",
            new { brigadeId }, idempotencyKey: NewKey(), cancellationToken: cancellationToken);

    public Task<WorkOrder> StartWorkOrderAsync(string id, CancellationToken cancellationToken = default) =>
        SendJsonAsync<WorkOrder>(HttpMethod.Post, $"/work-orders/{Escape(id)}/start",
            body: null, idempotencyKey: NewKey(), cancellationToken: cancellationToken);

    public Task<WorkOrder> AwaitPartsAsync(string id, string reason, CancellationToken cancellationToken = default) =>
        SendJsonAsync<WorkOrder>(HttpMethod.Post, $"/work-orders/{Escape(id)}/await-parts",
            new { reason }, cancellationToken: cancellationToken);

    public Task<WorkOrder> ResumeWorkOrderAsync(string id, CancellationToken cancellationToken = default) =>
        SendJsonAsync<WorkOrder>(HttpMethod.Post, $"/work-orders/{Escape(id)}/resume",
            body: null, cancellationToken: cancellationToken);

    public Task<WorkOrder> CompleteWorkOrderAsync(string id, CompleteInput input, CancellationToken cancellationToken = default) =>
        SendJsonAsync<WorkOrder>(HttpMethod.Post, $"/work-orders/{Escape(id)}/complete",
            input, idempotencyKey: NewKey(), cancellationToken: cancellationToken);

    public Task<WorkOrder> CloseWorkOrderAsync(string id, CancellationToken cancellationToken = default) =>
        SendJsonAsync<WorkOrder>(HttpMethod.Post, $"/work-orders/{Escape(id)}/close",
            body: null, cancellationToken: cancellationToken);

    public Task<WorkOrder> CancelWorkOrderAsync(string id, string reason, CancellationToken cancellationToken = default) =>
        SendJsonAsync<WorkOrder>(HttpMethod.Post, $"/work-orders/{Escape(id)}/cancel",
            new { reason }, cancellationToken: cancellationToken);

    public Task<MaterialUsage> AddMaterialUsageAsync(string id, UsageInput input, CancellationToken cancellationToken = default) =>
        SendJsonAsync<MaterialUsage>(HttpMethod.Post, $"/work-orders/{Escape(id)}/materials",
            input, idempotencyKey: NewKey(), cancellationToken: cancellationToken);

    public Task<List<WorkOrderPhoto>> GetPhotosAsync(string orderId, CancellationToken cancellationToken = default) =>
        SendJsonAsync<List<WorkOrderPhoto>>(HttpMethod.Get, $"/work-orders/{Escape(orderId)}/photos", cancellationToken: cancellationToken);

    public async Task<byte[]> DownloadPhotoAsync(string orderId, string photoId, CancellationToken cancellationToken = default)
    {
        var path = $"/work-orders/{Escape(orderId)}/photos/{Escape(photoId)}/file";
        using var response = await SendAuthorizedAsync(
            () => CreateRequest(HttpMethod.Get, path, body: null, authorized: true),
            cancellationToken);
        if (!response.IsSuccessStatusCode)
            throw await ErrorAsync(response, cancellationToken);
        return await response.Content.ReadAsByteArrayAsync(cancellationToken);
    }

    public Task<List<Workshop>> GetWorkshopsAsync(CancellationToken cancellationToken = default) =>
        SendJsonAsync<List<Workshop>>(HttpMethod.Get, "/workshops", cancellationToken: cancellationToken);

    public Task<Workshop> CreateWorkshopAsync(WorkshopInput input, CancellationToken cancellationToken = default) =>
        SendJsonAsync<Workshop>(HttpMethod.Post, "/workshops", input, cancellationToken: cancellationToken);

    public Task<List<Brigade>> GetBrigadesAsync(CancellationToken cancellationToken = default) =>
        SendJsonAsync<List<Brigade>>(HttpMethod.Get, "/brigades", cancellationToken: cancellationToken);

    public Task<Brigade> CreateBrigadeAsync(BrigadeInput input, CancellationToken cancellationToken = default) =>
        SendJsonAsync<Brigade>(HttpMethod.Post, "/brigades", input, cancellationToken: cancellationToken);

    public Task<Brigade> SetBrigadeLeaderAsync(string id, string? userId, CancellationToken cancellationToken = default)
    {
        // JsonObject сохраняет null: это явное снятие бригадира.
        var body = new JsonObject { ["leaderId"] = userId is null ? null : JsonValue.Create(userId) };
        return SendJsonAsync<Brigade>(HttpMethod.Put, $"/brigades/{Escape(id)}/leader", body, cancellationToken: cancellationToken);
    }

    public Task<List<User>> GetUsersAsync(string? search = null, string? role = null, CancellationToken cancellationToken = default)
    {
        var path = Query("/users", ("search", search), ("role", role));
        return SendJsonAsync<List<User>>(HttpMethod.Get, path, cancellationToken: cancellationToken);
    }

    public Task<User> CreateUserAsync(UserCreateInput input, CancellationToken cancellationToken = default) =>
        SendJsonAsync<User>(HttpMethod.Post, "/users", input, cancellationToken: cancellationToken);

    public Task<User> UpdateUserAsync(string id, UserUpdateInput input, CancellationToken cancellationToken = default) =>
        SendJsonAsync<User>(HttpMethod.Put, $"/users/{Escape(id)}", input, cancellationToken: cancellationToken);

    public Task<Dashboard> GetDashboardAsync(CancellationToken cancellationToken = default) =>
        SendJsonAsync<Dashboard>(HttpMethod.Get, "/dashboard", cancellationToken: cancellationToken);

    public Task<List<Violation>> GetViolationsAsync(CancellationToken cancellationToken = default) =>
        SendJsonAsync<List<Violation>>(HttpMethod.Get, "/dashboard/violations", cancellationToken: cancellationToken);

    public Task<List<Notification>> GetNotificationsAsync(bool unread = false, CancellationToken cancellationToken = default)
    {
        var path = Query("/notifications", ("unread", unread ? "true" : null));
        return SendJsonAsync<List<Notification>>(HttpMethod.Get, path, cancellationToken: cancellationToken);
    }

    public Task<Notification> MarkNotificationReadAsync(string id, CancellationToken cancellationToken = default) =>
        SendJsonAsync<Notification>(HttpMethod.Post, $"/notifications/{Escape(id)}/read", body: null, cancellationToken: cancellationToken);

    public async Task<int> MarkAllNotificationsReadAsync(CancellationToken cancellationToken = default)
    {
        var result = await SendJsonAsync<MarkAllResult>(HttpMethod.Post, "/notifications/read-all", body: null, cancellationToken: cancellationToken);
        return result.Updated;
    }

    public Task<PagedResult<AuditEntry>> GetAuditAsync(string? entity, string? entityId, int page, int pageSize, CancellationToken cancellationToken = default)
    {
        var path = Query("/audit",
            ("entity", entity),
            ("entityId", entityId),
            ("page", page.ToString(CultureInfo.InvariantCulture)),
            ("pageSize", pageSize.ToString(CultureInfo.InvariantCulture)));
        return SendJsonAsync<PagedResult<AuditEntry>>(HttpMethod.Get, path, cancellationToken: cancellationToken);
    }

    public Task<ExportResult> CreateExportAsync(ExportRequest request, CancellationToken cancellationToken = default) =>
        SendJsonAsync<ExportResult>(HttpMethod.Post, "/export/report", request, idempotencyKey: NewKey(), cancellationToken: cancellationToken);

    public async Task<byte[]> DownloadExportAsync(string url, CancellationToken cancellationToken = default)
    {
        var baseUri = new Uri(_session.BaseUrl, UriKind.Absolute);
        if (!Uri.TryCreate(url, UriKind.Absolute, out var target) && !Uri.TryCreate(baseUri, url, out target))
            throw new ApiException(400, "Некорректная ссылка на отчёт");
        if (target.Scheme is not ("http" or "https"))
            throw new ApiException(400, "Некорректная ссылка на отчёт");
        if (!string.Equals(target.Host, baseUri.Host, StringComparison.OrdinalIgnoreCase) || target.Port != baseUri.Port)
            throw new ApiException(400, "Ссылка на отчёт указывает на другой сервер");
        using var request = new HttpRequestMessage(HttpMethod.Get, target);
        using var response = await SendRawAsync(request, cancellationToken);
        if (response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Gone)
            throw new ApiException(404, "Ссылка на отчёт недействительна или истекла");
        if (!response.IsSuccessStatusCode)
            throw await ErrorAsync(response, cancellationToken);
        return await response.Content.ReadAsByteArrayAsync(cancellationToken);
    }

    public async Task<ReportPreview> PreviewReportAsync(ReportPreviewRequest request, CancellationToken cancellationToken = default)
    {
        var dto = await SendJsonAsync<ReportPreviewDto>(
            HttpMethod.Post, "/reports/preview", request, cancellationToken: cancellationToken);
        var columns = dto.Columns ?? [];
        var rows = (dto.Rows ?? [])
            .Select(row => new ReportPreviewRow(row.ToDictionary(
                x => x.Key,
                x => CellText(x.Value),
                StringComparer.Ordinal)))
            .ToList();
        return new ReportPreview(
            string.IsNullOrWhiteSpace(dto.Title) ? Labels.ReportType(request.Type ?? "") : dto.Title,
            columns,
            rows,
            dto.Series ?? [],
            dto.Summary ?? []);
    }

    private static string? CellText(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.String => value.GetString(),
        JsonValueKind.Number => value.TryGetDecimal(out var number)
            ? number.ToString("0.##", CultureInfo.CurrentCulture)
            : value.GetRawText(),
        JsonValueKind.True => "Да",
        JsonValueKind.False => "Нет",
        JsonValueKind.Null or JsonValueKind.Undefined => null,
        _ => value.GetRawText()
    };

    private async Task<T> SendJsonAsync<T>(
        HttpMethod method,
        string path,
        object? body = null,
        bool authorized = true,
        string? idempotencyKey = null,
        CancellationToken cancellationToken = default)
    {
        using var response = authorized
            ? await SendAuthorizedAsync(() => CreateRequest(method, path, body, true, idempotencyKey), cancellationToken)
            : await SendRawAsync(CreateRequest(method, path, body, false, idempotencyKey), cancellationToken);
        return await ParseAsync<T>(response, cancellationToken);
    }

    private async Task<HttpResponseMessage> SendAuthorizedAsync(Func<HttpRequestMessage> requestFactory, CancellationToken cancellationToken)
    {
        var failedToken = _session.AccessToken;
        var response = await SendRawAsync(requestFactory(), cancellationToken);
        if (response.StatusCode != HttpStatusCode.Unauthorized)
            return response;
        response.Dispose();
        await RefreshAsync(failedToken, cancellationToken);
        return await SendRawAsync(requestFactory(), cancellationToken);
    }

    private async Task RefreshAsync(string failedToken, CancellationToken cancellationToken)
    {
        await _refreshLock.WaitAsync(cancellationToken);
        try
        {
            if (!string.Equals(_session.AccessToken, failedToken, StringComparison.Ordinal))
                return;
            var refresh = _session.RefreshToken;
            if (refresh.Length == 0)
            {
                Expire();
                throw new ApiException(401, "Сессия истекла. Войдите повторно.", "UNAUTHORIZED");
            }
            try
            {
                var result = await SendJsonAsync<LoginResult>(
                    HttpMethod.Post,
                    "/auth/refresh",
                    new { refreshToken = refresh },
                    authorized: false,
                    cancellationToken: cancellationToken);
                _session.UpdateTokens(result);
            }
            catch (ApiException ex) when (ex.StatusCode != 0)
            {
                Expire();
                throw new ApiException(401, "Сессия истекла. Войдите повторно.", ex.ErrorCode, ex.Details);
            }
            catch (ApiException)
            {
                Expire();
                throw new ApiException(401, "Сессия истекла. Войдите повторно.", "UNAUTHORIZED");
            }
        }
        finally
        {
            _refreshLock.Release();
        }
    }

    private void Expire()
    {
        _session.Clear();
        _session.NotifyExpired();
    }

    private HttpRequestMessage CreateRequest(HttpMethod method, string path, object? body, bool authorized, string? idempotencyKey = null)
    {
        var request = new HttpRequestMessage(method, new Uri(_session.BaseUrl + path, UriKind.Absolute));
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        if (authorized)
        {
            var token = _session.AccessToken;
            if (token.Length > 0)
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }
        if (!string.IsNullOrWhiteSpace(idempotencyKey))
            request.Headers.TryAddWithoutValidation("Idempotency-Key", idempotencyKey);
        if (body is not null)
        {
            var content = body is JsonNode node
                ? node.ToJsonString(_json)
                : JsonSerializer.Serialize(body, _json);
            request.Content = new StringContent(content, Encoding.UTF8, "application/json");
        }
        return request;
    }

    private async Task<HttpResponseMessage> SendRawAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        using (request)
        {
            try
            {
                return await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
            }
            catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
            {
                throw ApiException.Network("Сервер не ответил за 30 секунд. Проверьте соединение и повторите.");
            }
            catch (HttpRequestException)
            {
                throw ApiException.Network();
            }
        }
    }

    private async Task<T> ParseAsync<T>(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        if (!response.IsSuccessStatusCode)
            throw await ErrorAsync(response, cancellationToken);

        var bytes = await response.Content.ReadAsByteArrayAsync(cancellationToken);
        if (bytes.Length == 0)
            return default!;
        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(bytes);
        }
        catch (JsonException)
        {
            throw new ApiException((int)response.StatusCode, "Сервер вернул ответ другого формата", "INVALID_RESPONSE");
        }
        using (document)
        {
            var root = document.RootElement;
            if (root.ValueKind == JsonValueKind.Object &&
                root.TryGetProperty("success", out var success) && success.ValueKind == JsonValueKind.False)
            {
                throw BuildError(response, root);
            }
            if (root.ValueKind == JsonValueKind.Object && root.TryGetProperty("data", out var data))
            {
                if (data.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
                    return default!;
                try
                {
                    return data.Deserialize<T>(_json) ?? default!;
                }
                catch (JsonException)
                {
                    throw new ApiException((int)response.StatusCode, "Не удалось разобрать ответ сервера", "INVALID_RESPONSE");
                }
            }
            try
            {
                return root.Deserialize<T>(_json) ?? default!;
            }
            catch (JsonException)
            {
                throw new ApiException((int)response.StatusCode, "Не удалось разобрать ответ сервера", "INVALID_RESPONSE");
            }
        }
    }

    private async Task<ApiException> ErrorAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        var bytes = await response.Content.ReadAsByteArrayAsync(cancellationToken);
        if (bytes.Length > 0)
        {
            try
            {
                using var document = JsonDocument.Parse(bytes);
                return BuildError(response, document.RootElement);
            }
            catch (JsonException)
            {
                // Ниже используется общий текст по статусу.
            }
        }
        var message = (int)response.StatusCode switch
        {
            401 => "Требуется вход в систему",
            403 => "Недостаточно прав",
            404 => "Объект не найден или недоступен",
            409 => "Данные устарели. Обновите карточку и повторите действие",
            429 => "Слишком много запросов",
            >= 500 => "Сервер временно недоступен. Попробуйте позже",
            _ => $"Ошибка сервера (HTTP {(int)response.StatusCode})"
        };
        return new ApiException((int)response.StatusCode, message, retryAfter: RetryAfter(response));
    }

    private static ApiException BuildError(HttpResponseMessage response, JsonElement root)
    {
        var message = root.TryGetProperty("message", out var m) && m.ValueKind == JsonValueKind.String
            ? m.GetString() ?? ""
            : $"Ошибка сервера (HTTP {(int)response.StatusCode})";
        var code = root.TryGetProperty("error_code", out var c) && c.ValueKind == JsonValueKind.String
            ? c.GetString()
            : null;
        JsonElement? details = root.TryGetProperty("details", out var d) && d.ValueKind is not (JsonValueKind.Null or JsonValueKind.Undefined)
            ? d.Clone()
            : null;
        var fieldErrors = new List<FieldError>();
        if (details is { ValueKind: JsonValueKind.Array } array)
        {
            foreach (var item in array.EnumerateArray())
            {
                if (item.ValueKind != JsonValueKind.Object)
                    continue;
                var field = item.TryGetProperty("field", out var f) && f.ValueKind == JsonValueKind.String ? f.GetString() : null;
                var text = item.TryGetProperty("message", out var t) && t.ValueKind == JsonValueKind.String ? t.GetString() : null;
                if (!string.IsNullOrWhiteSpace(field) && !string.IsNullOrWhiteSpace(text))
                    fieldErrors.Add(new FieldError(field, text));
            }
        }
        return new ApiException((int)response.StatusCode, message, code, details, RetryAfter(response), fieldErrors);
    }

    private static TimeSpan? RetryAfter(HttpResponseMessage response)
    {
        var retry = response.Headers.RetryAfter;
        if (retry?.Delta is { } delta)
            return delta;
        if (retry?.Date is { } date)
            return date - DateTimeOffset.UtcNow;
        return null;
    }

    private static string ValidateBaseUrl(string baseUrl)
    {
        try
        {
            return AppSettings.NormalizeBaseUrl(baseUrl);
        }
        catch (FormatException ex)
        {
            throw new ApiException(400, ex.Message, "VALIDATION_ERROR");
        }
    }

    private static string NewKey() => Guid.NewGuid().ToString("N");

    private static string Escape(string value) => Uri.EscapeDataString(value);

    private static string? Date(DateOnly? value) => value?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static string Query(string path, params (string Key, string? Value)[] values)
    {
        var builder = new StringBuilder(path);
        var separator = path.Contains('?') ? '&' : '?';
        foreach (var (key, value) in values)
        {
            if (string.IsNullOrWhiteSpace(value))
                continue;
            builder.Append(separator)
                .Append(Uri.EscapeDataString(key))
                .Append('=')
                .Append(Uri.EscapeDataString(value));
            separator = '&';
        }
        return builder.ToString();
    }
}
