using System.Text.Json.Nodes;

namespace Toir.Api;

// Outbound HTTPS from 1C to this API; no public 1C listener and no desktop DB connection.
public static class OneCBridge
{
    public static void Map(Api api, RouteGroupBuilder g)
    {
        api.Map(g,"POST","/admin/example-data",async c=>
        {
            c.Require("admin");c.Body.Allowed("confirm");
            if(c.Body.Text("confirm",true)!="ADD EXAMPLE DATA") throw new ApiError(400,"Подтвердите добавление учебных данных");
            return await ExampleData.Add(c.Db);
        },idempotent:true);
        api.Map(g, "POST", "/integrations/1c/bridge/heartbeat", async c =>
        {
            Access(c); c.Body.Allowed("configuration");
            await c.Db.Query("INSERT INTO onec_state(id,last_seen,configuration) VALUES(1,clock_timestamp(),$1) ON CONFLICT(id) DO UPDATE SET last_seen=EXCLUDED.last_seen,configuration=EXCLUDED.configuration", c.Body.Text("configuration", true, 200));
            return new { protocol = "2.0", serverTime = Json.Now };
        });
        api.Map(g, "GET", "/integrations/1c/bridge/queue", async c =>
        {
            Access(c);
            var rows = await c.Db.Query("SELECT * FROM onec_outbox WHERE status IN ('pending','failed','draft') ORDER BY CASE status WHEN 'draft' THEN 1 ELSE 0 END,created_at,id LIMIT 100");
            return new { protocol = "2.0", items = rows.Select(Outbox) };
        });
        api.Map(g, "GET", "/integrations/1c/bridge/journal", async c =>
        {
            Access(c); var (page, size) = c.Paging();
            return new { items = (await c.Db.Query("SELECT * FROM onec_outbox ORDER BY created_at DESC,id LIMIT $1 OFFSET $2", size, (page-1)*size)).Select(Outbox),
                total = (await c.Db.One("SELECT count(*) n FROM onec_outbox"))!.Num("n"), page, pageSize = size };
        });
        api.Map(g, "POST", "/integrations/1c/bridge/ack", Ack);
        api.Map(g, "POST", "/integrations/1c/bridge/import", Import, idempotent: true);
        api.Map(g, "GET", "/integrations/1c/employees", async c =>
        {
            Access(c); return new { items = (await c.Db.Query("SELECT * FROM onec_employees ORDER BY name,id")).Select(x => Wire.Of(x)) };
        });
        api.Map(g, "POST", "/integrations/1c/procurement", async c =>
        {
            c.Require("admin", "engineer", "master"); c.Body.Allowed("orderId materialId quantity reason");
            var order = await Domain.Order(c, c.Body.Text("orderId", true, 80)!);
            if (order.Str("status") is "closed" or "cancelled") throw new ApiError(409, "Заявка закрыта");
            var material = await c.Db.One("SELECT * FROM materials WHERE id=$1 AND active", c.Body.Text("materialId", true, 80)) ?? throw new ApiError(400, "Материал не найден");
            var quantity = c.Body.Number("quantity", .001m);
            var reason = c.Body.Text("reason", true, 1000);
            var id = "procurement:" + Json.Id();
            await c.Db.Insert("onec_outbox", new Row { ["id"] = id, ["kind"] = "procurement", ["payload"] = Json.Object(new { orderId=order.Str("id"), orderNumber=order.Str("number"), materialId=material.Str("id"), materialCode=material.Str("code"), quantity, reason }) });
            return new { id, status = "pending" };
        }, status: 201, idempotent: true);
        api.Map(g, "POST", "/integrations/1c/labor", async c =>
        {
            c.Require("admin", "engineer", "master"); c.Body.Allowed("orderId employeeId hours note");
            var order = await Domain.Order(c, c.Body.Text("orderId", true, 80)!);
            if (order.Str("status") != "closed") throw new ApiError(409, "Трудозатраты передаются после приёмки заявки");
            var employee = await c.Db.One("SELECT * FROM onec_employees WHERE id=$1 AND active", c.Body.Text("employeeId", true, 80)) ?? throw new ApiError(400, "Сотрудник не найден");
            if (employee.Str("brigade_id") != order.Str("brigade_id")) throw new ApiError(409, "Сотрудник не входит в бригаду заявки");
            var hours = c.Body.Number("hours", .001m); if (hours > 744) throw new ApiError(400, "Не более 744 часов");
            var note = c.Body.Text("note", false, 1000) ?? "";
            var labor = await c.Db.Insert("onec_labor", new Row { ["work_order_id"] = order["id"], ["employee_id"] = employee["id"], ["hours"] = hours, ["note"] = note, ["actor_id"] = c.User["id"] });
            var id = "labor:" + labor.Str("id");
            await c.Db.Insert("onec_outbox", new Row { ["id"] = id, ["kind"] = "labor", ["payload"] = Json.Object(new { orderId=order.Str("id"), orderNumber=order.Str("number"), employeeId=employee.Str("id"), employeeName=employee.Str("name"), hours, note }) });
            return new { id, status="pending" };
        }, status: 201, idempotent: true);
        api.Map(g, "GET", "/integrations/1c/planning", async c =>
        {
            Access(c); var (page,size)=c.Paging();
            return new { items=(await c.Db.Query("SELECT s.*,e.inventory_number FROM schedules s JOIN equipment e ON e.id=s.equipment_id ORDER BY s.planned_date,s.id LIMIT $1 OFFSET $2",size,(page-1)*size)).Select(x=>Wire.Of(x)),page,pageSize=size };
        });
        api.Map(g, "POST", "/integrations/1c/planning", async c =>
        {
            Access(c); c.Body.Allowed("equipmentId maintenanceTypeId plannedDate note");
            var equipment=await Domain.Equipment(c,c.Body.Text("equipmentId",true,80)!);
            if(equipment.Str("status")=="decommissioned") throw new ApiError(409,"Оборудование списано");
            var type=c.Body.Text("maintenanceTypeId",true,80);
            if(await c.Db.One("SELECT id FROM maintenance_types WHERE id=$1 AND active",type) is null) throw new ApiError(400,"Вид ТО не найден");
            var date=c.Body.Date("plannedDate",true)!.Value;
            if(date<Json.Today) throw new ApiError(400,"Дата планирования в прошлом");
            var row=await c.Db.One("INSERT INTO schedules(equipment_id,maintenance_type_id,planned_date,note) VALUES($1,$2,$3,$4) ON CONFLICT(equipment_id,maintenance_type_id,planned_date) DO UPDATE SET note=EXCLUDED.note WHERE schedules.status='planned' RETURNING *",equipment["id"],type,date,c.Body.Text("note",false,1000));
            if(row is null) throw new ApiError(409,"Запись уже назначена или выполнена");
            c.Emit("schedule",row.Str("id"),"planned"); return Wire.Of(row);
        },status:201,idempotent:true);
    }
    private static void Access(Call c) => c.Require("admin", "engineer");
    private static object Outbox(Row r) => new { id=r.Str("id"),kind=r.Str("kind"),payload=JsonNode.Parse(r.Str("payload")),status=r.Str("status"),remoteId=r["remote_id"],message=r["message"],createdAt=r["created_at"],acknowledgedAt=r["acknowledged_at"] };
    public static async Task<object> Status(Call c)
    {
        Access(c); var state=await c.Db.One("SELECT * FROM onec_state WHERE id=1") ?? new Row { ["last_seen"]=null,["configuration"]=null,["last_import"]=null };
        var counts=await c.Db.Query("SELECT status,count(*) count FROM onec_outbox GROUP BY status");
        var pending=counts.Where(x=>x.Str("status") is "pending" or "failed" or "draft").Sum(x=>x.Num("count"));
        var history=await c.Db.Query("SELECT * FROM integration_log WHERE system='1c' ORDER BY created_at DESC,id LIMIT 20");
        return new { mode="outbound-1c",protocol="2.0",configured=state["last_seen"] is not null,lastSeen=state["last_seen"],configuration=state["configuration"],lastImport=state["last_import"],pending,counts=counts.Select(x=>new{status=x.Str("status"),count=x.Num("count")}),
            history=history.Select(x=>new{id=x.Str("id"),createdAt=x["created_at"],result=JsonNode.Parse(x.Str("result"))}) };
    }
    public static async Task<object?> Request(Call c)
    {
        Access(c); c.Body.Allowed("");
        await c.Db.Query("UPDATE onec_state SET request_at=clock_timestamp() WHERE id=1");
        var pending=(await c.Db.One("SELECT count(*) n FROM onec_outbox WHERE status IN ('pending','draft','failed')"))!.Num("n");
        return new{status="queued",sent=0,received=0,pending,message="Запрос сохранён. Откройте обработку ТОиР в 1С и нажмите «Обменять»"};
    }
    private static async Task<object?> Ack(Call c)
    {
        Access(c); c.Body.Allowed("id status remoteId message");
        var id=c.Body.Text("id",true,160)!;
        var row=await c.Db.One("SELECT * FROM onec_outbox WHERE id=$1 FOR UPDATE",id) ?? throw new ApiError(404,"Событие не найдено");
        var status=c.Body.Enum("status","draft posted registered failed");
        var remote=c.Body.Text("remoteId",status!="failed",100);
        var message=c.Body.Text("message",false,1000) ?? "";
        if(row.Str("kind")=="writeoff" && status=="registered" || row.Str("kind")!="writeoff" && status is "draft" or "posted") throw new ApiError(400,"Неверный статус для типа события");
        if(row.Str("status") is "posted" or "registered")
        {
            if(row.Str("status")!=status || row.Str("remote_id")!=remote) throw new ApiError(409,"Подтверждённое событие неизменно");
            return Outbox(row);
        }
        if(row["remote_id"] is not null && remote is not null && row.Str("remote_id")!=remote) throw new ApiError(409,"Документ 1С уже связан");
        row=(await c.Db.Update("onec_outbox",id,new Row{["status"]=status,["remote_id"]=remote ?? row["remote_id"],["message"]=message,["acknowledged_at"]=Json.Now}))!;
        await c.Db.Insert("integration_log",new Row{["actor_id"]=c.User["id"],["system"]="1c",["result"]=Json.Object(new{status,sent=1,received=0,pending=0,message,id})});
        return Outbox(row);
    }
    private static async Task<object?> Import(Call c)
    {
        Access(c); c.Body.Allowed("kind items capturedAt");
        var kind=c.Body.Enum("kind","workshops equipment employees brigades materials stock");
        if(c.Body["items"] is not JsonArray list || list.Count>500) throw new ApiError(400,"items: массив до 500 строк");
        await c.Db.Query("SELECT pg_advisory_xact_lock(82734196)");
        // Stock is a snapshot after 1C posts every local usage. Block concurrent app writes while applying it.
        if(kind=="stock")
        {
            var captured=c.Body.Instant("capturedAt") ?? throw new ApiError(400,"Укажите capturedAt");
            if(captured>Json.Now.AddMinutes(2) || captured<Json.Now.AddMinutes(-10)) throw new ApiError(409,"Снимок остатков устарел");
            await c.Db.Query("LOCK TABLE materials IN SHARE ROW EXCLUSIVE MODE");
            if(await c.Db.One("SELECT u.id FROM material_usages u LEFT JOIN onec_outbox o ON o.id='writeoff:'||u.id WHERE o.status IS DISTINCT FROM 'posted' LIMIT 1") is not null) throw new ApiError(409,"Сначала проведите все списания в 1С, включая незакрытые заявки");
            if(await c.Db.One("SELECT id FROM onec_outbox WHERE kind='writeoff' AND acknowledged_at>$1 LIMIT 1",captured) is not null) throw new ApiError(409,"Снимок получен до подтверждения списаний");
        }
        var seen=new HashSet<string>();
        foreach(var node in list)
        {
            var b=node as JsonObject ?? throw new ApiError(400,"Строка должна быть объектом");
            var external=b.Text("externalId",true,80)!;
            if(!seen.Add(external)) throw new ApiError(400,"Повтор externalId");
            var linkKind=kind=="stock"?"materials":kind;
            var link=await c.Db.One("SELECT local_id FROM onec_links WHERE kind=$1 AND external_id=$2",linkKind,external);
            var local=link?.Str("local_id") ?? "1c-"+Json.Hash(kind+":"+external)[..32];
            if(kind=="stock")
            {
                b.Allowed("externalId quantity"); if(link is null) throw new ApiError(409,"Материал сначала должен быть импортирован");
                await c.Db.Query("UPDATE materials SET quantity=$1 WHERE id=$2",b.Number("quantity"),local); continue;
            }
            if(kind is "workshops" or "brigades")
            {
                b.Allowed(kind=="workshops"?"externalId code name":"externalId code name workshopExternalId specialization active");
                var code=b.Text("code",true,100)!; var name=b.Text("name",true,200)!;
                // Codes alone never silently bind an unrelated existing record.
                if(kind=="workshops") await c.Db.Query("INSERT INTO workshops(id,code,name) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET code=EXCLUDED.code,name=EXCLUDED.name",local,code,name);
                else await c.Db.Query("INSERT INTO brigades(id,code,name,specialization,workshop_id,active) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO UPDATE SET code=EXCLUDED.code,name=EXCLUDED.name,specialization=EXCLUDED.specialization,workshop_id=EXCLUDED.workshop_id,active=EXCLUDED.active",local,code,name,b.Text("specialization",false,200)??"Ремонт",await Link(c,"workshops",b.Text("workshopExternalId")),b.Flag("active"));
            }
            else if(kind=="materials")
            {
                b.Allowed("externalId code name unit price active"); var unit=b.Text("unit",true,30)!;
                var old=await c.Db.One("SELECT unit,price FROM materials WHERE id=$1",local);
                if(old is not null && old.Str("unit")!=unit) throw new ApiError(409,"Смена единицы требует ручной сверки");
                await c.Db.Query("INSERT INTO materials(id,code,name,unit,price,quantity,min_quantity,active) VALUES($1,$2,$3,$4,$5,0,0,$6) ON CONFLICT(id) DO UPDATE SET code=EXCLUDED.code,name=EXCLUDED.name,price=EXCLUDED.price,active=EXCLUDED.active",local,b.Text("code",true,100),b.Text("name",true,200),unit,b.ContainsKey("price")?b.Number("price",scale:2):old?.Num("price")??0m,b.Flag("active"));
            }
            else if(kind=="employees")
            {
                b.Allowed("externalId code name workshopExternalId brigadeExternalId active");
                await c.Db.Query("INSERT INTO onec_employees(id,code,name,workshop_id,brigade_id,active) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO UPDATE SET code=EXCLUDED.code,name=EXCLUDED.name,workshop_id=EXCLUDED.workshop_id,brigade_id=EXCLUDED.brigade_id,active=EXCLUDED.active",local,b.Text("code",true,100),b.Text("name",true,200),await Link(c,"workshops",b.Text("workshopExternalId")),await Link(c,"brigades",b.Text("brigadeExternalId")),b.Flag("active"));
            }
            else
            {
                b.Allowed("externalId inventoryNumber name model workshopExternalId commissioningDate startDate factoryNumber");
                var workshop=await Link(c,"workshops",b.Text("workshopExternalId",true))!;
                var commissioned=b.Date("commissioningDate",true)!.Value; var start=b.Date("startDate",true)!.Value;
                if(start>Json.Today||start<commissioned) throw new ApiError(400,"Неверные даты оборудования");
                await c.Db.Query("INSERT INTO equipment(id,inventory_number,name,model,workshop_id,commissioned_on,started_on,serial_number) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(id) DO UPDATE SET inventory_number=EXCLUDED.inventory_number,name=EXCLUDED.name,model=EXCLUDED.model,workshop_id=EXCLUDED.workshop_id,serial_number=EXCLUDED.serial_number",local,b.Text("inventoryNumber",true,100),b.Text("name",true,200),b.Text("model",false,200)??"",workshop,commissioned,start,b.Text("factoryNumber",false,100));
            }
            await c.Db.Query("INSERT INTO onec_links(kind,external_id,local_id) VALUES($1,$2,$3) ON CONFLICT(kind,external_id) DO NOTHING",kind,external,local);
        }
        await c.Db.Query("UPDATE onec_state SET last_import=clock_timestamp(),last_seen=clock_timestamp() WHERE id=1");
        await c.Db.Insert("integration_log",new Row{["actor_id"]=c.User["id"],["system"]="1c",["result"]=Json.Object(new{status="success",sent=0,received=list.Count,pending=0,message="Импорт "+kind})});
        c.Emit("integration",null,kind); return new{kind,received=list.Count};
    }
    private static async Task<string?> Link(Call c,string kind,string? external)
    {
        if(external is null)return null;
        return (await c.Db.One("SELECT local_id FROM onec_links WHERE kind=$1 AND external_id=$2",kind,external))?.Str("local_id") ?? throw new ApiError(409,"Сначала импортируйте зависимость: "+kind);
    }
}
