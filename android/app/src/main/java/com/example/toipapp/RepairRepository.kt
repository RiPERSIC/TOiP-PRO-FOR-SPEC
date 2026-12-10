package com.example.toipapp

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.Closeable
import java.io.File
import java.io.IOException
import java.math.BigDecimal
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.UUID

interface RepairRepository : Closeable {
    fun orders(session: CrewSession): List<RepairOrder>
    fun order(session: CrewSession, id: String): RepairOrder?
    fun start(session: CrewSession, id: String)
    fun complete(session: CrewSession, id: String, report: String, materials: List<MaterialPick> = emptyList())
    fun awaitParts(session: CrewSession, id: String, reason: String)
    fun resume(session: CrewSession, id: String)
    fun addPhoto(session: CrewSession, id: String, path: String, kind: PhotoKind)
    fun photos(session: CrewSession, id: String): List<RepairPhoto>
    fun materials(session: CrewSession, id: String): List<EquipmentMaterial>
    fun stock(session: CrewSession): List<StockMaterial>
    fun operations(session: CrewSession): List<RepairOperation>
    fun enqueueLocal(session: CrewSession)
    fun sync(session: CrewSession)
}

/** Each authenticated user/server has an independent atomic cache and durable outbox. */
class ApiRepairRepository(private val context: Context) : RepairRepository {
    companion object {
        private val lock = Any()
        private val mutableTypes = setOf(OperationType.START, OperationType.COMPLETE, OperationType.AWAIT_PARTS, OperationType.RESUME)
    }

    private fun file(session: CrewSession): AtomicFile {
        val key = java.security.MessageDigest.getInstance("SHA-256").digest((session.serverUrl + "|" + session.userId).toByteArray()).joinToString("") { "%02x".format(it) }
        return AtomicFile(File(context.filesDir, "api-cache-$key.json"))
    }
    private fun load(session: CrewSession): JSONObject = try {
        JSONObject(file(session).readFully().toString(Charsets.UTF_8))
    } catch (_: java.io.FileNotFoundException) {
        JSONObject().put("orders", JSONArray()).put("photos", JSONArray()).put("operations", JSONArray()).put("documents", JSONObject()).put("stock", JSONArray())
    }
    private fun save(session: CrewSession, state: JSONObject) {
        verify(session)
        val atomic = file(session); val stream = atomic.startWrite()
        try { stream.write(state.toString().toByteArray(Charsets.UTF_8)); atomic.finishWrite(stream) }
        catch (error: Exception) { atomic.failWrite(stream); throw error }
    }
    private fun verify(session: CrewSession) { if(AppSession.current !== session || session.userId.isBlank()) throw kotlinx.coroutines.CancellationException("Сессия завершена. Войдите снова.") }

    /**
     * The server is the authority for permissions. Locally only assignment to the active
     * brigade is enforced; both the leader and ordinary members may change an assigned order.
     */
    private fun requireMember(session: CrewSession) { verify(session) }
    private fun permitted(session: CrewSession, row: JSONObject) = CrewAccess.isAssigned(session, row.optString("brigadeId"))
    private fun find(state: JSONObject, id: String): JSONObject? = state.getJSONArray("orders").objects().firstOrNull { it.optString("id") == id }
    private fun requireRow(session: CrewSession, state: JSONObject, id: String): JSONObject {
        verify(session); val row = find(state, id) ?: throw IllegalStateException("Заявка отсутствует в сохранённых данных")
        check(permitted(session, row)) { "Заявка недоступна" }; return row
    }
    private fun storeOrder(state: JSONObject, row: JSONObject) {
        val rows = state.getJSONArray("orders"); val index = (0 until rows.length()).firstOrNull { rows.getJSONObject(it).optString("id") == row.optString("id") }
        if (index == null) rows.put(row) else rows.put(index, row)
    }

    override fun orders(session: CrewSession): List<RepairOrder> = synchronized(lock) {
        verify(session); val state = load(session)
        try {
            val rows = JSONArray(); var page = 1
            do {
                val result = ApiClient.request("GET", "/work-orders?pageSize=200&page=$page",session=session) as JSONObject
                result.getJSONArray("items").objects().filter { permitted(session,it) }.forEach { rows.put(it) }
                page++
                val done = (page - 1) * 200 >= result.getInt("total")
            } while (!done)
            // Preserve optimistic rows until their pending operations have been reconciled.
            val pending = state.getJSONArray("operations").objects().filter { it.optString("state") != "SYNCED" }.map { it.getString("orderId") }.toSet()
            val old = state.getJSONArray("orders").objects().filter { it.getString("id") in pending }
            state.put("orders", rows); old.forEach { storeOrder(state,it) }; save(session,state)
        } catch (error: IOException) { if(state.getJSONArray("orders").length()==0) throw IOException("Нет соединения с API и сохранённых заявок",error) }
        state.getJSONArray("orders").objects().filter { permitted(session,it) }.map(::model)
    }

    override fun order(session: CrewSession, id: String): RepairOrder? = synchronized(lock) {
        verify(session); val state = load(session)
        try {
            val result = ApiClient.request("GET", "/work-orders/$id",session=session) as JSONObject
            val row = result.getJSONObject("workOrder")
            if (!permitted(session,row)) return@synchronized null
            val pending = state.getJSONArray("operations").objects().any { it.optString("orderId")==id && it.optString("state")!="SYNCED" }
            if (!pending) { storeOrder(state,row); save(session,state) }
        } catch (error: ApiException) { if(error.status==404 || error.status==403) return@synchronized null; throw error }
        catch (error: IOException) { if(find(state,id)==null) throw error }
        find(state,id)?.takeIf { permitted(session,it) }?.let(::model)
    }

    private fun queueEntry(row: JSONObject) = QueueEntry(
        row.getString("id"), row.getString("orderId"),
        OperationType.fromWire(row.optString("type")) ?: OperationType.PHOTO,
        QueueState.valueOf(row.optString("state", "LOCAL")), row.optLong("createdAt"))
    private fun queue(session: CrewSession, id: String, type: OperationType, body: JSONObject = JSONObject(), alter: (JSONObject)->Unit = {}) = synchronized(lock) {
        requireMember(session); val state=load(session); val row=requireRow(session,state,id)
        val entries=state.getJSONArray("operations")
        if (QueueRules.isDuplicate(entries.objects().map(::queueEntry), id, type)) return@synchronized
        alter(row)
        entries.put(JSONObject().put("id",UUID.randomUUID().toString()).put("orderId",id).put("type",type.wire).put("body",body).put("state","LOCAL").put("createdAt",System.currentTimeMillis()))
        save(session,state)
    }

    override fun start(session: CrewSession,id: String) {
        val body=JSONObject().put("actualStart",isoNow())
        queue(session,id,OperationType.START,body) { row ->
            check(row.getString("status") in setOf("assigned","awaiting_parts")) { "Начало недоступно для этого статуса" }
            if (!row.has("actualStart") || row.isNull("actualStart")) row.put("actualStart",body.getString("actualStart"))
            row.put("status","in_progress")
        }
        trySync(session)
    }

    override fun complete(session: CrewSession,id: String,report: String, materials: List<MaterialPick>) {
        require(report.trim().isNotEmpty() && report.length<=5000) { "Введите отчёт от 1 до 5000 символов" }
        val picks = MaterialRules.merge(materials)
        // Validate against the cached warehouse when it is available; the server re-checks the real balance.
        val cachedStock = synchronized(lock) { verify(session); parseStock(load(session).optJSONArray("stock") ?: JSONArray()) }
        if (picks.isNotEmpty() && cachedStock.isNotEmpty()) MaterialRules.validate(picks, cachedStock)
        val writtenOff = JSONArray()
        picks.forEach { pick ->
            writtenOff.put(JSONObject().put("materialId", pick.materialId).put("quantity", pick.quantity.toDouble()))
        }
        val body=JSONObject().put("report",report.trim()).put("materials",writtenOff).put("actualEnd",isoNow())
        queue(session,id,OperationType.COMPLETE,body) { row ->
            check(row.getString("status")=="in_progress") { "Сначала начните работу" }
            row.put("status","completed").put("completionReport",report.trim()).put("actualEnd",body.getString("actualEnd"))
        }
        trySync(session)
    }

    override fun awaitParts(session: CrewSession,id: String,reason: String) {
        require(reason.trim().isNotEmpty() && reason.length<=1000) { "Укажите причину от 1 до 1000 символов" }
        val body=JSONObject().put("reason",reason.trim())
        queue(session,id,OperationType.AWAIT_PARTS,body) { row ->
            check(row.getString("status")=="in_progress") { "Приостановить можно только начатую заявку" }
            row.put("status","awaiting_parts")
        }
        trySync(session)
    }

    override fun resume(session: CrewSession,id: String) {
        queue(session,id,OperationType.RESUME) { row ->
            check(row.getString("status")=="awaiting_parts") { "Заявка не ожидает материалы" }
            row.put("status","in_progress")
        }
        trySync(session)
    }

    override fun addPhoto(session: CrewSession,id: String,path: String,kind: PhotoKind) = synchronized(lock) {
        requireMember(session); val state=load(session); requireRow(session,state,id); val file=File(path)
        require(file.isFile && file.length()>0) { "Файл снимка отсутствует" }
        require(file.length()<=5L*1024*1024) { "Фотография превышает 5 МБ. Уменьшите качество съёмки и повторите." }
        if(state.getJSONArray("photos").objects().any { it.optString("path")==file.canonicalPath }) return@synchronized
        val photo=JSONObject().put("id",UUID.randomUUID().toString()).put("orderId",id).put("path",file.canonicalPath).put("kind",kind.name.lowercase()).put("createdAt",System.currentTimeMillis())
        state.getJSONArray("photos").put(photo)
        state.getJSONArray("operations").put(JSONObject().put("id",photo.getString("id")).put("orderId",id).put("type",OperationType.PHOTO.wire).put("body",photo).put("state","LOCAL").put("createdAt",System.currentTimeMillis()))
        save(session,state); trySync(session)
    }

    override fun photos(session: CrewSession,id: String): List<RepairPhoto> = synchronized(lock) {
        val state=load(session); requireRow(session,state,id)
        try {
            val remote=ApiClient.request("GET","/work-orders/$id/photos",session=session) as JSONArray
            val dir=File(context.filesDir,"photos/${file(session).baseFile.nameWithoutExtension}").apply { mkdirs() }
            for (photo in remote.objects()) {
                if(state.getJSONArray("photos").objects().any { it.optString("id")==photo.getString("id") || it.optString("serverId")==photo.getString("id") }) continue
                val suffix=when(photo.optString("mimeType")) { "image/webp" -> "webp"; "image/png" -> "png"; else -> "jpg" }
                val target=File(dir,"server-${photo.getString("id").replace(Regex("[^A-Za-z0-9-]"),"")}.$suffix")
                if(!target.exists()) ApiClient.download("/work-orders/$id/photos/${photo.getString("id")}/file",target,session)
                photo.put("orderId",id).put("path",target.absolutePath).put("createdAt",timestamp(photo.optString("createdAt")) ?: 0L)
                state.getJSONArray("photos").put(photo)
            }
            save(session,state)
        } catch (_: IOException) { /* Saved files remain available offline. */ }
        state.getJSONArray("photos").objects().filter { it.optString("orderId")==id }.map { RepairPhoto(it.getString("id"),id,it.getString("path"),PhotoKind.valueOf(it.getString("kind").uppercase()),it.getLong("createdAt")) }
    }

    override fun materials(session: CrewSession,id: String): List<EquipmentMaterial> = synchronized(lock) {
        val state=load(session); val row=requireRow(session,state,id)
        try { state.getJSONObject("documents").put(id,ApiClient.request("GET","/equipment/${row.getString("equipmentId")}/documents",session=session)); save(session,state) }
        catch (_: IOException) { }
        (state.getJSONObject("documents").optJSONArray(id) ?: JSONArray()).objects().map { EquipmentMaterial(it.getString("id"),it.getString("title"),it.optString("body"),it.optString("url").takeIf { value -> value.isNotBlank() && value!="null" }) }
    }

    override fun stock(session: CrewSession): List<StockMaterial> = synchronized(lock) {
        verify(session); val state=load(session)
        try {
            val remote = ApiClient.request("GET","/materials",session=session) as JSONArray
            state.put("stock", remote); save(session,state)
        } catch (error: IOException) {
            if (!state.has("stock")) throw IOException("Склад недоступен без соединения с API", error)
        }
        parseStock(state.optJSONArray("stock") ?: JSONArray())
    }

    override fun operations(session: CrewSession): List<RepairOperation> = synchronized(lock) {
        verify(session); load(session).getJSONArray("operations").objects().map {
            val type = OperationType.fromWire(it.getString("type"))
            RepairOperation(it.getString("id"),it.getString("orderId"),type?.label ?: "Фотография",QueueState.valueOf(it.getString("state")),it.getLong("createdAt"),
                it.optString("error").takeUnless { value -> value.isBlank() })
        }
    }

    override fun enqueueLocal(session: CrewSession) = sync(session)

    private fun trySync(session: CrewSession) { try { sync(session) } catch (_: IOException) { } }

    override fun sync(session: CrewSession) = synchronized(lock) {
        requireMember(session); val state=load(session); val entries=state.getJSONArray("operations"); val blocked=mutableSetOf<String>()
        for (op in entries.objects()) {
            val id=op.getString("orderId")
            val entry=queueEntry(op)
            // A failed photo can be retried after the server is updated or converted to JPEG below.
            if(entry.state==QueueState.CONFLICT && entry.type!=OperationType.PHOTO) { blocked.add(id); continue }
            if(entry.state==QueueState.SYNCED || id in blocked) continue
            op.put("state","WAITING"); save(session,state)
            try {
                val body=op.getJSONObject("body")
                var result: Any?
                if(entry.type==OperationType.PHOTO) {
                    var photoFile=File(body.getString("path"))
                    try {
                        result=ApiClient.upload("/work-orders/$id/photos",photoFile,body.getString("kind"),op.getString("id"),session)
                    } catch(error: ApiException) {
                        if(error.status!=400 || !photoFile.extension.equals("webp",true)) throw error
                        // Older servers accept JPEG/PNG only; keep the local WebP and retry
                        // with the same operation ID so the upload remains idempotent.
                        photoFile=jpegCopy(photoFile)
                        body.put("path",photoFile.canonicalPath); save(session,state)
                        result=ApiClient.upload("/work-orders/$id/photos",photoFile,body.getString("kind"),op.getString("id"),session)
                    }
                } else {
                    val server=(ApiClient.request("GET","/work-orders/$id",session=session) as JSONObject).getJSONObject("workOrder")
                    val settled=if(entry.type==OperationType.COMPLETE)
                        QueueRules.completedAlready(server.getString("status"),body.optString("report"),server.optString("completionReport"))
                    else QueueRules.alreadySettled(entry.type,server.getString("status"))
                    if(settled) result=server
                    else {
                        if(entry.type==OperationType.COMPLETE) {
                            val serverStart=timestamp(server.optString("actualStart")); val clientEnd=timestamp(body.optString("actualEnd"))
                            // C# records its own start time when actualStart was queued offline; omit an earlier end.
                            if(serverStart!=null && clientEnd!=null && clientEnd<=serverStart) { body.remove("actualEnd"); op.put("body",body); save(session,state) }
                        }
                        try { result=ApiClient.request("POST","/work-orders/$id/${entry.type.path}",body,op.getString("id"),session=session) }
                        catch(error: ApiException) {
                            if(entry.type!=OperationType.COMPLETE || error.status!=400 || !body.has("actualEnd") || error.message?.contains("время завершения")!=true) throw error
                            // Server clock is ahead of the device: let the API use its own completion time.
                            body.remove("actualEnd"); op.put("body",body); save(session,state)
                            result=ApiClient.request("POST","/work-orders/$id/${entry.type.path}",body,op.getString("id"),session=session)
                        }
                    }
                }
                if(entry.type==OperationType.PHOTO) state.getJSONArray("photos").objects().firstOrNull { it.getString("id")==op.getString("id") }?.put("serverId",(result as JSONObject).getString("id"))
                else {
                    val later=entries.objects().any { it.optString("id") != op.optString("id") && it.getString("orderId")==id && it.optString("state")!="SYNCED" &&
                        (OperationType.fromWire(it.optString("type")) in mutableTypes) }
                    if(!later) storeOrder(state,result as JSONObject)
                }
                op.put("state","SYNCED"); op.remove("error"); save(session,state)
            } catch (error: ApiException) {
                if(error.status in setOf(400,403,404,409,422)) {
                    op.put("state","CONFLICT"); op.put("error",error.message ?: "Сервер отклонил операцию")
                    blocked.add(id); save(session,state)
                }
                else throw error
            }
        }
    }

    override fun close() = Unit

    private fun jpegCopy(source: File): File {
        val bitmap=BitmapFactory.decodeFile(source.absolutePath) ?: throw IOException("Не удалось прочитать фото WebP")
        val target=File(source.parentFile,source.nameWithoutExtension+".jpg")
        val temp=File(source.parentFile,target.name+".part")
        try {
            temp.outputStream().use { require(bitmap.compress(Bitmap.CompressFormat.JPEG,82,it)) { "Не удалось преобразовать фото в JPEG" } }
            require(temp.length() > 0 && temp.length() <= 5L*1024*1024) { "Фото JPEG превышает 5 МБ" }
            if(target.exists()) target.delete()
            check(temp.renameTo(target)) { "Не удалось сохранить фото JPEG" }
            return target
        } finally { bitmap.recycle(); temp.delete() }
    }

    private fun parseStock(rows: JSONArray): List<StockMaterial> = rows.objects().mapNotNull { row ->
        if (row.has("isActive") && !row.optBoolean("isActive", true)) return@mapNotNull null
        StockMaterial(
            row.optString("id"), row.optString("code"), row.optString("name"), row.optString("unit"),
            decimal(row.opt("quantity")), decimal(row.opt("minQuantity")), decimal(row.opt("price")),
            row.optString("storagePlace").ifBlank { row.optString("location") })
    }
    private fun decimal(value: Any?): BigDecimal = try { BigDecimal(value?.toString() ?: "0") } catch (_: NumberFormatException) { BigDecimal.ZERO }

    private fun model(row: JSONObject) = RepairOrder(row.getString("id"),row.getString("number"),row.optString("equipmentName",row.optString("equipmentId")),row.optString("description"),OrderStatus.valueOf(row.getString("status").uppercase()),mapOf("low" to "Низкий","medium" to "Средний","high" to "Высокий","critical" to "Критический")[row.optString("priority")] ?: row.optString("priority"),timestamp(row.optString("plannedEnd")) ?: 0L,row.optString("brigadeId"),timestamp(row.optString("actualStart")),timestamp(row.optString("actualEnd")),row.optString("completionReport").takeUnless { it=="null" }.orEmpty(),row.optString("updatedAt").hashCode())
    private fun timestamp(value: String): Long? {
        if(value.isBlank() || value=="null") return null
        val normalized=value.replace(Regex("(\\.\\d{3})\\d+"),"$1")
        for(pattern in listOf("yyyy-MM-dd'T'HH:mm:ss.SSSXXX","yyyy-MM-dd'T'HH:mm:ssXXX","yyyy-MM-dd")) try { return SimpleDateFormat(pattern,Locale.US).parse(normalized)?.time } catch (_: Exception) { }
        return null
    }
    private fun isoNow() = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX",Locale.US).format(java.util.Date())
    private fun JSONArray.objects(): List<JSONObject> = (0 until length()).map { getJSONObject(it) }
}
