package com.example.toipapp

import java.math.BigDecimal

/** Session and domain model kept free of Android types so the rules below stay JVM-testable. */
enum class CrewRole { FOREMAN, MEMBER }
data class CrewSession(val login: String, val role: CrewRole, val crewId: String, val userId: String = "", val apiRole: String = "brigade_member", val serverUrl: String = "")
enum class OrderStatus { CREATED, ASSIGNED, IN_PROGRESS, AWAITING_PARTS, COMPLETED, CLOSED, CANCELED }
enum class QueueState { LOCAL, WAITING, SYNCED, CONFLICT }
enum class PhotoKind { BEFORE, AFTER }
data class RepairOrder(val id: String, val number: String, val equipment: String, val description: String, val status: OrderStatus, val priority: String, val deadline: Long, val crewId: String, val startedAt: Long?, val completedAt: Long?, val report: String, val version: Int)
data class RepairPhoto(val id: String, val orderId: String, val path: String, val kind: PhotoKind, val createdAt: Long)
data class RepairOperation(val id: String, val orderId: String, val label: String, val state: QueueState, val createdAt: Long, val message: String? = null)
data class EquipmentMaterial(val id: String, val title: String, val body: String, val url: String? = null)

/** A row of the warehouse catalogue returned by GET /materials. */
data class StockMaterial(
    val id: String,
    val code: String,
    val name: String,
    val unit: String,
    val quantity: BigDecimal,
    val minQuantity: BigDecimal = BigDecimal.ZERO,
    val price: BigDecimal = BigDecimal.ZERO,
    val storagePlace: String = "",
)

/** A material selected for write-off together with the server-side quantity check. */
data class MaterialPick(
    val materialId: String,
    val name: String,
    val unit: String,
    val quantity: BigDecimal,
)

enum class OperationType(val wire: String, val path: String, val label: String) {
    START("start", "start", "Начало работы"),
    COMPLETE("complete", "complete", "Завершение работы"),
    AWAIT_PARTS("await_parts", "await-parts", "Ожидание материалов"),
    RESUME("resume", "resume", "Возобновление работы"),
    PHOTO("photo", "photos", "Фотография");

    companion object {
        fun fromWire(value: String): OperationType? = entries.firstOrNull { it.wire == value }
    }
}

data class QueueEntry(val id: String, val orderId: String, val type: OperationType, val state: QueueState, val createdAt: Long)

/** Pure outbox rules: duplicate suppression, conflict blocking and restart-safe retries. */
object QueueRules {
    private val singletonTypes = setOf(OperationType.START, OperationType.COMPLETE, OperationType.AWAIT_PARTS, OperationType.RESUME)

    fun isDuplicate(entries: List<QueueEntry>, orderId: String, type: OperationType): Boolean =
        type in singletonTypes && entries.any { it.orderId == orderId && it.type == type && it.state != QueueState.CONFLICT }

    fun blockedOrders(entries: List<QueueEntry>): Set<String> =
        entries.filter { it.state == QueueState.CONFLICT }.map { it.orderId }.toSet()

    /** Entries that may be sent now, in insertion order, excluding orders blocked by a conflict. */
    fun sendable(entries: List<QueueEntry>): List<QueueEntry> {
        val blocked = blockedOrders(entries)
        return entries.filter { it.state != QueueState.SYNCED && it.orderId !in blocked }
    }

    /**
     * A retry after a lost response must not repeat a state transition the server already applied.
     * `serverStatus` is the wire status (`awaiting_parts`, `completed`, ...).
     */
    fun alreadySettled(type: OperationType, serverStatus: String): Boolean = when (type) {
        OperationType.START -> serverStatus in setOf("in_progress", "completed", "closed")
        OperationType.AWAIT_PARTS -> serverStatus == "awaiting_parts"
        OperationType.RESUME -> serverStatus == "in_progress"
        OperationType.COMPLETE, OperationType.PHOTO -> false
    }

    /** Completion is idempotent only when the server already stores the same report. */
    fun completedAlready(serverStatus: String, queuedReport: String, serverReport: String?): Boolean =
        serverStatus in setOf("completed", "closed") && serverReport == queuedReport
}

/** Both the leader and ordinary crew members may work on their own brigade's orders. */
object CrewAccess {
    fun isAssigned(session: CrewSession, brigadeId: String?): Boolean =
        session.apiRole != "brigade_member" || (brigadeId != null && brigadeId == session.crewId)

    fun canWrite(session: CrewSession, brigadeId: String?): Boolean = isAssigned(session, brigadeId)
}

/** Validation and aggregation of material write-off rows. */
object MaterialRules {
    private val quantity = Regex("^\\d{1,9}([.,]\\d{1,3})?$")
    private val limit = BigDecimal("100000000000")

    fun parseQuantity(raw: String): BigDecimal? {
        val text = raw.trim().replace(',', '.')
        if (!quantity.matches(text)) return null
        val value = text.toBigDecimalOrNull() ?: return null
        return value.takeIf { it > BigDecimal.ZERO && it < limit }
    }

    fun display(value: BigDecimal): String =
        value.stripTrailingZeros().let { if (it.scale() < 0) it.setScale(0) else it }.toPlainString()

    fun merge(picks: List<MaterialPick>): List<MaterialPick> {
        val result = LinkedHashMap<String, MaterialPick>()
        for (pick in picks) {
            require(pick.quantity > BigDecimal.ZERO) { "Количество материала должно быть больше нуля" }
            val previous = result[pick.materialId]
            result[pick.materialId] = if (previous == null) pick else previous.copy(quantity = previous.quantity + pick.quantity)
        }
        return result.values.toList()
    }

    fun remaining(material: StockMaterial, picks: List<MaterialPick>): BigDecimal =
        material.quantity - picks.filter { it.materialId == material.id }.fold(BigDecimal.ZERO) { sum, pick -> sum + pick.quantity }

    fun add(picks: List<MaterialPick>, material: StockMaterial, quantity: BigDecimal): List<MaterialPick> {
        require(quantity > BigDecimal.ZERO) { "Количество материала должно быть больше нуля" }
        val available = remaining(material, picks)
        require(quantity <= available) {
            "Недостаточно «${material.name}»: остаток ${display(available)} ${material.unit}"
        }
        return merge(picks + MaterialPick(material.id, material.name, material.unit, quantity))
    }

    /** Aggregates duplicate rows and verifies every quantity against the cached stock. */
    fun validate(picks: List<MaterialPick>, stock: List<StockMaterial>): List<MaterialPick> {
        val merged = merge(picks)
        val catalogue = stock.associateBy { it.id }
        for (pick in merged) {
            val material = catalogue[pick.materialId] ?: throw IllegalArgumentException("Материал «${pick.name}» отсутствует на складе")
            require(pick.quantity <= material.quantity) {
                "Недостаточно «${material.name}»: остаток ${display(material.quantity)} ${material.unit}"
            }
        }
        return merged
    }
}

data class OrderSnapshot(val status: OrderStatus, val number: String, val equipment: String)
enum class OrderChangeKind { NEW, STATUS }
data class OrderChange(val orderId: String, val number: String, val equipment: String, val oldStatus: OrderStatus?, val newStatus: OrderStatus, val kind: OrderChangeKind)

/** Detects new assignments and status transitions without re-reporting a known state. */
object OrderChangeDetector {
    private val hiddenNewStatuses = setOf(OrderStatus.CREATED, OrderStatus.CLOSED, OrderStatus.CANCELED)

    fun snapshot(orders: List<RepairOrder>): Map<String, OrderSnapshot> =
        orders.associate { it.id to OrderSnapshot(it.status, it.number, it.equipment) }

    fun detect(previous: Map<String, OrderSnapshot>, current: List<RepairOrder>, initialized: Boolean): List<OrderChange> {
        if (!initialized) return emptyList()
        val changes = mutableListOf<OrderChange>()
        for (order in current) {
            val old = previous[order.id]
            when {
                old == null && order.status !in hiddenNewStatuses ->
                    changes += OrderChange(order.id, order.number, order.equipment, null, order.status, OrderChangeKind.NEW)
                old != null && old.status != order.status ->
                    changes += OrderChange(order.id, order.number, order.equipment, old.status, order.status, OrderChangeKind.STATUS)
            }
        }
        return changes
    }
}

fun OrderStatus.title(): String = when (this) {
    OrderStatus.CREATED -> "Создана"
    OrderStatus.ASSIGNED -> "Назначена"
    OrderStatus.IN_PROGRESS -> "В работе"
    OrderStatus.COMPLETED -> "Выполнена"
    OrderStatus.AWAITING_PARTS -> "Ожидает материалов"
    OrderStatus.CLOSED -> "Закрыта"
    OrderStatus.CANCELED -> "Отменена"
}
