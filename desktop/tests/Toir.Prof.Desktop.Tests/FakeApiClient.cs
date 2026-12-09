using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.Tests;

public sealed class FakeApiClient : IApiClient
{
    public Task<OneCStatus> GetOneCStatusAsync(CancellationToken cancellationToken = default) => Task.FromResult(new OneCStatus(false, 0, []));
    public Task<OneCSyncResult> SyncOneCAsync(CancellationToken cancellationToken = default) => Task.FromResult(new OneCSyncResult("success", 0, 0, 0, "Обмен выполнен"));
    public List<string> Calls { get; } = [];
    public Dictionary<string, Exception> Errors { get; } = new(StringComparer.Ordinal);

    public WorkOrderQuery? LastWorkOrderQuery { get; private set; }
    public EquipmentQuery? LastEquipmentQuery { get; private set; }
    public ScheduleQuery? LastScheduleQuery { get; private set; }
    public List<ScheduleQuery> ScheduleQueries { get; } = [];
    public MaterialQuery? LastMaterialQuery { get; private set; }
    public ExportRequest? LastExportRequest { get; private set; }
    public CompleteInput? LastCompleteInput { get; private set; }
    public UsageInput? LastUsageInput { get; private set; }
    public string? LastLeaderId { get; private set; }
    public string? LastLoginEmail { get; private set; }
    public string? LastBaseUrl { get; private set; }
    public List<WorkOrderPhoto> Photos { get; } = [];
    public byte[] PhotoBytes { get; set; } = [1, 2, 3];
    public byte[] ExportBytes { get; set; } = [4, 5, 6];
    public LoginResult LoginResult { get; set; } = TestData.Login();
    public WorkOrderDetail Detail { get; set; } = TestData.Detail();
    public List<WorkOrder> Orders { get; set; } = [TestData.Order()];
    public List<Equipment> EquipmentItems { get; set; } = [TestData.Equipment()];
    public List<Material> Materials { get; set; } = [TestData.Material()];
    public List<Brigade> Brigades { get; set; } = [TestData.Brigade()];
    public List<Workshop> Workshops { get; set; } = [TestData.Workshop()];
    public List<User> Users { get; set; } = [TestData.User()];
    public List<ScheduleEntry> ScheduleItems { get; set; } = [TestData.Schedule()];
    public List<Notification> Notifications { get; set; } = [TestData.Notification()];
    public List<AuditEntry> AuditEntries { get; set; } = [TestData.Audit()];
    public List<EquipmentDocument> Documents { get; set; } = [];
    public Dashboard DashboardValue { get; set; } = TestData.Dashboard();
    public WorkOrder OrderResult { get; set; } = TestData.Order();
    public ReportPreview PreviewResult { get; set; } = TestData.ReportPreview();

    private Task<T> Result<T>(string name, T value)
    {
        Calls.Add(name);
        return Errors.TryGetValue(name, out var error) ? Task.FromException<T>(error) : Task.FromResult(value);
    }

    private Task Done(string name)
    {
        Calls.Add(name);
        return Errors.TryGetValue(name, out var error) ? Task.FromException(error) : Task.CompletedTask;
    }

    public Task<LoginResult> LoginAsync(string baseUrl, string email, string password, CancellationToken cancellationToken = default)
    {
        LastBaseUrl = baseUrl;
        LastLoginEmail = email;
        return Result("LoginAsync", LoginResult);
    }

    public Task LogoutAsync(CancellationToken cancellationToken = default) => Done("LogoutAsync");

    public Task<User> GetMeAsync(CancellationToken cancellationToken = default) => Result("GetMeAsync", TestData.User());

    public Task<PagedResult<Equipment>> GetEquipmentAsync(EquipmentQuery query, CancellationToken cancellationToken = default)
    {
        LastEquipmentQuery = query;
        IEnumerable<Equipment> items = EquipmentItems;
        if (!string.IsNullOrWhiteSpace(query.Search))
            items = items.Where(x => x.Name.Contains(query.Search, StringComparison.OrdinalIgnoreCase) ||
                                     x.InventoryNumber.Contains(query.Search, StringComparison.OrdinalIgnoreCase) ||
                                     x.Model.Contains(query.Search, StringComparison.OrdinalIgnoreCase));
        if (!string.IsNullOrWhiteSpace(query.Status))
            items = items.Where(x => x.Status == query.Status);
        if (!string.IsNullOrWhiteSpace(query.Model))
            items = items.Where(x => x.Model.Contains(query.Model, StringComparison.OrdinalIgnoreCase));
        var filtered = items.ToList();
        var page = filtered.Skip((query.Page - 1) * query.PageSize).Take(query.PageSize).ToList();
        return Result("GetEquipmentAsync", new PagedResult<Equipment>(page, filtered.Count, query.Page, query.PageSize));
    }

    public Task<EquipmentDetail> GetEquipmentDetailAsync(string id, CancellationToken cancellationToken = default) =>
        Result("GetEquipmentDetailAsync", TestData.EquipmentDetail());

    public Task<Equipment> CreateEquipmentAsync(EquipmentInput input, CancellationToken cancellationToken = default) =>
        Result("CreateEquipmentAsync", TestData.Equipment());

    public Task<Equipment> UpdateEquipmentAsync(string id, EquipmentInput input, CancellationToken cancellationToken = default) =>
        Result("UpdateEquipmentAsync", TestData.Equipment());

    public Task DeleteEquipmentAsync(string id, CancellationToken cancellationToken = default) => Done("DeleteEquipmentAsync");

    public Task<List<EquipmentStatusCount>> GetEquipmentStatusSummaryAsync(CancellationToken cancellationToken = default) =>
        Result("GetEquipmentStatusSummaryAsync", new List<EquipmentStatusCount> { new("active", 10) });

    public Task<List<EquipmentDocument>> GetEquipmentDocumentsAsync(string equipmentId, CancellationToken cancellationToken = default) =>
        Result("GetEquipmentDocumentsAsync", Documents);

    public Task<EquipmentDocument> CreateEquipmentDocumentAsync(string equipmentId, DocumentInput input, CancellationToken cancellationToken = default) =>
        Result("CreateEquipmentDocumentAsync", new EquipmentDocument("DOC-1", input.Title, input.Body, null));

    public Task<List<MaintenanceType>> GetMaintenanceTypesAsync(bool? isActive = null, CancellationToken cancellationToken = default) =>
        Result("GetMaintenanceTypesAsync", new List<MaintenanceType> { TestData.MaintenanceType() });

    public Task<List<Material>> GetMaterialsAsync(MaterialQuery query, CancellationToken cancellationToken = default)
    {
        LastMaterialQuery = query;
        return Result("GetMaterialsAsync", Materials);
    }

    public Task<MaterialDetail> GetMaterialDetailAsync(string id, CancellationToken cancellationToken = default) =>
        Result("GetMaterialDetailAsync", TestData.MaterialDetail());

    public Task<Material> CreateMaterialAsync(MaterialInput input, CancellationToken cancellationToken = default) =>
        Result("CreateMaterialAsync", TestData.Material());

    public Task<Material> UpdateMaterialAsync(string id, MaterialInput input, CancellationToken cancellationToken = default) =>
        Result("UpdateMaterialAsync", TestData.Material());

    public Task<PagedResult<ScheduleEntry>> GetScheduleAsync(ScheduleQuery query, CancellationToken cancellationToken = default)
    {
        LastScheduleQuery = query;
        ScheduleQueries.Add(query);
        return Result("GetScheduleAsync", new PagedResult<ScheduleEntry>(ScheduleItems, ScheduleItems.Count, query.Page, query.PageSize));
    }

    public Task<List<ScheduleEntry>> GetScheduleUpcomingAsync(int days = 7, CancellationToken cancellationToken = default) =>
        Result("GetScheduleUpcomingAsync", ScheduleItems);

    public Task<List<ScheduleEntry>> GetScheduleOverdueAsync(CancellationToken cancellationToken = default) =>
        Result("GetScheduleOverdueAsync", ScheduleItems);

    public Task<ScheduleEntry> CreateScheduleAsync(ScheduleInput input, CancellationToken cancellationToken = default) =>
        Result("CreateScheduleAsync", TestData.Schedule());

    public Task<ScheduleEntry> UpdateScheduleAsync(string id, ScheduleInput input, CancellationToken cancellationToken = default) =>
        Result("UpdateScheduleAsync", TestData.Schedule());

    public Task DeleteScheduleAsync(string id, CancellationToken cancellationToken = default) => Done("DeleteScheduleAsync");

    public Task<WorkOrder> CreateRequestFromScheduleAsync(string id, CancellationToken cancellationToken = default) =>
        Result("CreateRequestFromScheduleAsync", TestData.Order());

    public Task<PagedResult<WorkOrder>> GetWorkOrdersAsync(WorkOrderQuery query, CancellationToken cancellationToken = default)
    {
        LastWorkOrderQuery = query;
        return Result("GetWorkOrdersAsync", new PagedResult<WorkOrder>(Orders, Orders.Count, query.Page, query.PageSize));
    }

    public Task<WorkOrderDetail> GetWorkOrderDetailAsync(string id, CancellationToken cancellationToken = default) =>
        Result("GetWorkOrderDetailAsync", Detail);

    public Task<WorkOrder> CreateWorkOrderAsync(WorkOrderInput input, CancellationToken cancellationToken = default) =>
        Result("CreateWorkOrderAsync", OrderResult);

    public Task<WorkOrder> UpdateWorkOrderAsync(string id, WorkOrderUpdate input, CancellationToken cancellationToken = default) =>
        Result("UpdateWorkOrderAsync", OrderResult);

    public Task DeleteWorkOrderAsync(string id, CancellationToken cancellationToken = default) => Done("DeleteWorkOrderAsync");

    public Task<WorkOrder> AssignWorkOrderAsync(string id, string brigadeId, CancellationToken cancellationToken = default) =>
        Result("AssignWorkOrderAsync", OrderResult);

    public Task<WorkOrder> StartWorkOrderAsync(string id, CancellationToken cancellationToken = default) =>
        Result("StartWorkOrderAsync", OrderResult);

    public Task<WorkOrder> AwaitPartsAsync(string id, string reason, CancellationToken cancellationToken = default) =>
        Result("AwaitPartsAsync", OrderResult);

    public Task<WorkOrder> ResumeWorkOrderAsync(string id, CancellationToken cancellationToken = default) =>
        Result("ResumeWorkOrderAsync", OrderResult);

    public Task<WorkOrder> CompleteWorkOrderAsync(string id, CompleteInput input, CancellationToken cancellationToken = default)
    {
        LastCompleteInput = input;
        return Result("CompleteWorkOrderAsync", OrderResult);
    }

    public Task<WorkOrder> CloseWorkOrderAsync(string id, CancellationToken cancellationToken = default) =>
        Result("CloseWorkOrderAsync", OrderResult);

    public Task<WorkOrder> CancelWorkOrderAsync(string id, string reason, CancellationToken cancellationToken = default) =>
        Result("CancelWorkOrderAsync", OrderResult);

    public Task<MaterialUsage> AddMaterialUsageAsync(string id, UsageInput input, CancellationToken cancellationToken = default)
    {
        LastUsageInput = input;
        return Result("AddMaterialUsageAsync", TestData.MaterialUsage());
    }

    public Task<List<WorkOrderPhoto>> GetPhotosAsync(string orderId, CancellationToken cancellationToken = default) =>
        Result("GetPhotosAsync", Photos);

    public Task<byte[]> DownloadPhotoAsync(string orderId, string photoId, CancellationToken cancellationToken = default) =>
        Result("DownloadPhotoAsync", PhotoBytes);

    public Task<List<Workshop>> GetWorkshopsAsync(CancellationToken cancellationToken = default) =>
        Result("GetWorkshopsAsync", Workshops);

    public Task<Workshop> CreateWorkshopAsync(WorkshopInput input, CancellationToken cancellationToken = default) =>
        Result("CreateWorkshopAsync", TestData.Workshop());

    public Task<List<Brigade>> GetBrigadesAsync(CancellationToken cancellationToken = default) =>
        Result("GetBrigadesAsync", Brigades);

    public Task<Brigade> CreateBrigadeAsync(BrigadeInput input, CancellationToken cancellationToken = default) =>
        Result("CreateBrigadeAsync", TestData.Brigade());

    public Task<Brigade> SetBrigadeLeaderAsync(string id, string? userId, CancellationToken cancellationToken = default)
    {
        LastLeaderId = userId;
        return Result("SetBrigadeLeaderAsync", TestData.Brigade());
    }

    public Task<List<User>> GetUsersAsync(string? search = null, string? role = null, CancellationToken cancellationToken = default) =>
        Result("GetUsersAsync", Users);

    public Task<User> CreateUserAsync(UserCreateInput input, CancellationToken cancellationToken = default) =>
        Result("CreateUserAsync", TestData.User());

    public Task<User> UpdateUserAsync(string id, UserUpdateInput input, CancellationToken cancellationToken = default) =>
        Result("UpdateUserAsync", TestData.User());

    public Task<Dashboard> GetDashboardAsync(CancellationToken cancellationToken = default) =>
        Result("GetDashboardAsync", DashboardValue);

    public Task<List<Violation>> GetViolationsAsync(CancellationToken cancellationToken = default) =>
        Result("GetViolationsAsync", DashboardValue.Violations);

    public Task<List<Notification>> GetNotificationsAsync(bool unread = false, CancellationToken cancellationToken = default) =>
        Result("GetNotificationsAsync", Notifications);

    public Task<Notification> MarkNotificationReadAsync(string id, CancellationToken cancellationToken = default) =>
        Result("MarkNotificationReadAsync", TestData.Notification() with { IsRead = true });

    public Task<int> MarkAllNotificationsReadAsync(CancellationToken cancellationToken = default) =>
        Result("MarkAllNotificationsReadAsync", Notifications.Count);

    public Task<PagedResult<AuditEntry>> GetAuditAsync(string? entity, string? entityId, int page, int pageSize, CancellationToken cancellationToken = default) =>
        Result("GetAuditAsync", new PagedResult<AuditEntry>(AuditEntries, AuditEntries.Count, page, pageSize));

    public Task<ExportResult> CreateExportAsync(ExportRequest request, CancellationToken cancellationToken = default)
    {
        LastExportRequest = request;
        return Result("CreateExportAsync", new ExportResult(
            "/api/v1/export/file/test-token",
            TestData.Now.AddSeconds(15),
            $"report.{request.Format}",
            "application/pdf",
            ExportBytes.Length,
            "binary",
            "US-1"));
    }

    public Task<byte[]> DownloadExportAsync(string url, CancellationToken cancellationToken = default) =>
        Result("DownloadExportAsync", ExportBytes);

    public ReportPreviewRequest? LastPreviewRequest { get; private set; }

    public Task<ReportPreview> PreviewReportAsync(ReportPreviewRequest request, CancellationToken cancellationToken = default)
    {
        LastPreviewRequest = request;
        return Result("PreviewReportAsync", PreviewResult);
    }
}
