using Toir.Prof.Desktop.Models;

namespace Toir.Prof.Desktop.Services;

public interface IApiClient
{
    Task<LoginResult> LoginAsync(string baseUrl, string email, string password, CancellationToken cancellationToken = default);
    Task LogoutAsync(CancellationToken cancellationToken = default);
    Task<User> GetMeAsync(CancellationToken cancellationToken = default);
    Task<OneCStatus> GetOneCStatusAsync(CancellationToken cancellationToken = default);
    Task<OneCSyncResult> SyncOneCAsync(CancellationToken cancellationToken = default);

    Task<PagedResult<Equipment>> GetEquipmentAsync(EquipmentQuery query, CancellationToken cancellationToken = default);
    Task<EquipmentDetail> GetEquipmentDetailAsync(string id, CancellationToken cancellationToken = default);
    Task<Equipment> CreateEquipmentAsync(EquipmentInput input, CancellationToken cancellationToken = default);
    Task<Equipment> UpdateEquipmentAsync(string id, EquipmentInput input, CancellationToken cancellationToken = default);
    Task DeleteEquipmentAsync(string id, CancellationToken cancellationToken = default);
    Task<List<EquipmentStatusCount>> GetEquipmentStatusSummaryAsync(CancellationToken cancellationToken = default);
    Task<List<EquipmentDocument>> GetEquipmentDocumentsAsync(string equipmentId, CancellationToken cancellationToken = default);
    Task<EquipmentDocument> CreateEquipmentDocumentAsync(string equipmentId, DocumentInput input, CancellationToken cancellationToken = default);

    Task<List<MaintenanceType>> GetMaintenanceTypesAsync(bool? isActive = null, CancellationToken cancellationToken = default);

    Task<List<Material>> GetMaterialsAsync(MaterialQuery query, CancellationToken cancellationToken = default);
    Task<MaterialDetail> GetMaterialDetailAsync(string id, CancellationToken cancellationToken = default);
    Task<Material> CreateMaterialAsync(MaterialInput input, CancellationToken cancellationToken = default);
    Task<Material> UpdateMaterialAsync(string id, MaterialInput input, CancellationToken cancellationToken = default);

    Task<PagedResult<ScheduleEntry>> GetScheduleAsync(ScheduleQuery query, CancellationToken cancellationToken = default);
    Task<List<ScheduleEntry>> GetScheduleUpcomingAsync(int days = 7, CancellationToken cancellationToken = default);
    Task<List<ScheduleEntry>> GetScheduleOverdueAsync(CancellationToken cancellationToken = default);
    Task<ScheduleEntry> CreateScheduleAsync(ScheduleInput input, CancellationToken cancellationToken = default);
    Task<ScheduleEntry> UpdateScheduleAsync(string id, ScheduleInput input, CancellationToken cancellationToken = default);
    Task DeleteScheduleAsync(string id, CancellationToken cancellationToken = default);
    Task<WorkOrder> CreateRequestFromScheduleAsync(string id, CancellationToken cancellationToken = default);

    Task<PagedResult<WorkOrder>> GetWorkOrdersAsync(WorkOrderQuery query, CancellationToken cancellationToken = default);
    Task<WorkOrderDetail> GetWorkOrderDetailAsync(string id, CancellationToken cancellationToken = default);
    Task<WorkOrder> CreateWorkOrderAsync(WorkOrderInput input, CancellationToken cancellationToken = default);
    Task<WorkOrder> UpdateWorkOrderAsync(string id, WorkOrderUpdate input, CancellationToken cancellationToken = default);
    Task DeleteWorkOrderAsync(string id, CancellationToken cancellationToken = default);
    Task<WorkOrder> AssignWorkOrderAsync(string id, string brigadeId, CancellationToken cancellationToken = default);
    Task<WorkOrder> StartWorkOrderAsync(string id, CancellationToken cancellationToken = default);
    Task<WorkOrder> AwaitPartsAsync(string id, string reason, CancellationToken cancellationToken = default);
    Task<WorkOrder> ResumeWorkOrderAsync(string id, CancellationToken cancellationToken = default);
    Task<WorkOrder> CompleteWorkOrderAsync(string id, CompleteInput input, CancellationToken cancellationToken = default);
    Task<WorkOrder> CloseWorkOrderAsync(string id, CancellationToken cancellationToken = default);
    Task<WorkOrder> CancelWorkOrderAsync(string id, string reason, CancellationToken cancellationToken = default);
    Task<MaterialUsage> AddMaterialUsageAsync(string id, UsageInput input, CancellationToken cancellationToken = default);
    Task<List<WorkOrderPhoto>> GetPhotosAsync(string orderId, CancellationToken cancellationToken = default);
    Task<byte[]> DownloadPhotoAsync(string orderId, string photoId, CancellationToken cancellationToken = default);

    Task<List<Workshop>> GetWorkshopsAsync(CancellationToken cancellationToken = default);
    Task<Workshop> CreateWorkshopAsync(WorkshopInput input, CancellationToken cancellationToken = default);
    Task<List<Brigade>> GetBrigadesAsync(CancellationToken cancellationToken = default);
    Task<Brigade> CreateBrigadeAsync(BrigadeInput input, CancellationToken cancellationToken = default);
    Task<Brigade> SetBrigadeLeaderAsync(string id, string? userId, CancellationToken cancellationToken = default);

    Task<List<User>> GetUsersAsync(string? search = null, string? role = null, CancellationToken cancellationToken = default);
    Task<User> CreateUserAsync(UserCreateInput input, CancellationToken cancellationToken = default);
    Task<User> UpdateUserAsync(string id, UserUpdateInput input, CancellationToken cancellationToken = default);

    Task<Dashboard> GetDashboardAsync(CancellationToken cancellationToken = default);
    Task<List<Violation>> GetViolationsAsync(CancellationToken cancellationToken = default);

    Task<List<Notification>> GetNotificationsAsync(bool unread = false, CancellationToken cancellationToken = default);
    Task<Notification> MarkNotificationReadAsync(string id, CancellationToken cancellationToken = default);
    Task<int> MarkAllNotificationsReadAsync(CancellationToken cancellationToken = default);

    Task<PagedResult<AuditEntry>> GetAuditAsync(string? entity, string? entityId, int page, int pageSize, CancellationToken cancellationToken = default);

    Task<ExportResult> CreateExportAsync(ExportRequest request, CancellationToken cancellationToken = default);
    Task<byte[]> DownloadExportAsync(string url, CancellationToken cancellationToken = default);

    Task<ReportPreview> PreviewReportAsync(ReportPreviewRequest request, CancellationToken cancellationToken = default);
}
