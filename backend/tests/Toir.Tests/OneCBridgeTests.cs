using System.Text.Json.Nodes;
using Npgsql;
using Xunit;

namespace Toir.Tests;

public sealed partial class BackendTests
{
    [Fact]
    public async Task RealOneCImportIsAtomicAndDoesNotCreateLoginAccounts()
    {
        var token=await Token();
        await Send("POST","integrations/1c/bridge/import",new{kind="workshops",items=new[]{new{externalId="ws",code="ONEC-WS",name="Цех 1С"}}},token:token);
        await Send("POST","integrations/1c/bridge/import",new{kind="employees",items=new[]{new{externalId="emp",code="EMP1",name="Сотрудник 1С",workshopExternalId="ws"}}},token:token);
        await using var db=await Db();
        Assert.NotNull(await db.Value.One("SELECT id FROM onec_employees WHERE code='EMP1'"));
        Assert.Null(await db.Value.One("SELECT id FROM users WHERE full_name='Сотрудник 1С'"));
        await Send("POST","integrations/1c/bridge/import",new{kind="workshops",items=new object[]{new{externalId="ok",code="ATOMIC",name="Valid"},new{externalId="bad",code="BAD"}}},400,token);
        Assert.Null(await db.Value.One("SELECT id FROM workshops WHERE code='ATOMIC'"));
    }
    [Fact]
    public async Task RealOneCImportRejectsCodeHijackAndUnitChange()
    {
        var token=await Token();
        await Send("POST","integrations/1c/bridge/import",new{kind="workshops",items=new[]{new{externalId="hijack",code="Цех №1",name="Override"}}},409,token);
        await Send("POST","integrations/1c/bridge/import",new{kind="materials",items=new[]{new{externalId="m1",code="ONEC-M1",name="Деталь",unit="шт",price=12.30}}},token:token,key:"import-m1");
        await Send("POST","integrations/1c/bridge/import",new{kind="materials",items=new[]{new{externalId="m1",code="ONEC-M1",name="Деталь",unit="кг",price=12.30}}},409,token);
    }
    [Fact]
    public async Task OneCAcknowledgementKeepsDraftSeparateFromPostingAndDeduplicates()
    {
        var token=await Token(); var id=await Running(token);
        await Send("POST",$"work-orders/{id}/materials",new{materialId="M-001",quantity=1},201,token);
        await Send("POST",$"work-orders/{id}/complete",new{report="Готово"},token:token);
        await Send("POST",$"work-orders/{id}/close",token:token);
        var queue=(await Send("GET","integrations/1c/bridge/queue",token:token))["data"]!["items"]!.AsArray();
        var doc=queue.First(x=>x!["kind"]!.GetValue<string>()=="writeoff")!["id"]!.GetValue<string>();
        await Send("POST","integrations/1c/bridge/ack",new{id=doc,status="draft",remoteId="DOC-1"},token:token);
        queue=(await Send("GET","integrations/1c/bridge/queue",token:token))["data"]!["items"]!.AsArray();
        Assert.Contains(queue,x=>x!["id"]!.GetValue<string>()==doc);
        await Send("POST","integrations/1c/bridge/ack",new{id=doc,status="posted",remoteId="DOC-1"},token:token);
        await Send("POST","integrations/1c/bridge/ack",new{id=doc,status="posted",remoteId="DOC-1"},token:token);
        await Send("POST","integrations/1c/bridge/ack",new{id=doc,status="posted",remoteId="OTHER"},409,token);
        queue=(await Send("GET","integrations/1c/bridge/queue",token:token))["data"]!["items"]!.AsArray();
        Assert.DoesNotContain(queue,x=>x!["id"]!.GetValue<string>()==doc);
    }
    [Fact]
    public async Task RealOneCBridgeIsRestrictedAndKeepsPoolingOff()
    {
        await Send("GET","integrations/1c/bridge/queue",status:401);
        await Send("GET","integrations/1c/bridge/queue",status:403,token:await Token("ivanov"));
        Assert.False(new NpgsqlConnectionStringBuilder(server.Settings.ConnectionString).Pooling);
        var token=await Token();
        await Send("POST","integrations/1c/bridge/heartbeat",new{configuration="Бухгалтерия 3.0.203.24"},token:token);
        var status=(await Send("GET","integrations/1c/status",token:token))["data"]!;
        Assert.True(status["configured"]!.GetValue<bool>());
        Assert.Equal("outbound-1c",status["mode"]!.GetValue<string>());
    }
    [Fact]
    public async Task StockSnapshotDoesNotEraseUnpostedLocalConsumption()
    {
        var token=await Token(); var id=await Running(token);
        await Send("POST",$"work-orders/{id}/materials",new{materialId="M-001",quantity=1},201,token);
        await Send("POST","integrations/1c/bridge/import",new{kind="stock",capturedAt=DateTime.UtcNow,items=Array.Empty<object>()},409,token);
        await Send("POST","integrations/1c/bridge/import",new{kind="stock",capturedAt=DateTime.UtcNow.AddDays(-1),items=Array.Empty<object>()},409,token);
    }
    [Fact]
    public async Task ProcurementIsDurableIdempotentAndVisibleToOneC()
    {
        var token=await Token(); var order=await Create(token);
        var body=new{orderId=order["id"]!.GetValue<string>(),materialId="M-001",quantity=10,reason="Нужны детали"};
        var first=await Send("POST","integrations/1c/procurement",body,201,token,"procurement-once");
        var second=await Send("POST","integrations/1c/procurement",body,201,token,"procurement-once");
        Assert.True(JsonNode.DeepEquals(first,second));
        var queue=(await Send("GET","integrations/1c/bridge/queue",token:token))["data"]!["items"]!.AsArray();
        Assert.Single(queue,x=>x!["kind"]!.GetValue<string>()=="procurement");
    }
    [Fact]
    public async Task HostedExampleDataIsExplicitAdminOnlyAndIdempotent()
    {
        await Send("POST","admin/example-data",new{confirm="ADD EXAMPLE DATA"},403,await Token("belov"));
        var token=await Token();
        await Send("POST","admin/example-data",new{confirm="wrong"},400,token);
        await using(var db=await Db())Assert.Null(await db.Value.One("SELECT id FROM equipment WHERE id='EX-EQ-001'"));
        await Send("POST","admin/example-data",new{confirm="ADD EXAMPLE DATA"},token:token);
        var second=await Send("POST","admin/example-data",new{confirm="ADD EXAMPLE DATA"},token:token);
        Assert.True(second["data"]!["alreadyExists"]!.GetValue<bool>());
        await using(var db=await Db())Assert.Equal(30,(await db.Value.One("SELECT count(*) n FROM equipment WHERE id LIKE 'EX-EQ-%'"))!.Num("n"));
    }
    [Fact]
    public async Task PlanningFromOneCIsValidatedAndVisibleInApplication()
    {
        var token=await Token(); var date=DateTime.UtcNow.AddDays(100).ToString("yyyy-MM-dd");
        await Send("POST","integrations/1c/planning",new{equipmentId="EQ-002",maintenanceTypeId="TO-1",plannedDate=date,note="Из 1С"},201,token);
        var page=await Send("GET","integrations/1c/planning?pageSize=200",token:token);
        Assert.Contains(page["data"]!["items"]!.AsArray(),x=>x!["note"]?.GetValue<string>()=="Из 1С");
        await Send("POST","integrations/1c/planning",new{equipmentId="EQ-002",maintenanceTypeId="TO-1",plannedDate="2000-01-01"},400,token);
    }
}
