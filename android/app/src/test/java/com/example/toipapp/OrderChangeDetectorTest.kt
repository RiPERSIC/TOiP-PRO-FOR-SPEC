package com.example.toipapp

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class OrderChangeDetectorTest {
    private fun order(id: String, number: String, status: OrderStatus) =
        RepairOrder(id, number, "Станок", "", status, "Средний", 0L, "crew-1", null, null, "", 1)

    @Test
    fun firstObservationIsABaselineWithoutNotifications() {
        val current = listOf(order("1", "Z-1", OrderStatus.ASSIGNED))
        assertTrue(OrderChangeDetector.detect(emptyMap(), current, initialized = false).isEmpty())
    }

    @Test
    fun newlyAssignedOrderIsReportedOnce() {
        val first = listOf(order("1", "Z-1", OrderStatus.ASSIGNED))
        val snapshot = OrderChangeDetector.snapshot(first)
        val changes = OrderChangeDetector.detect(snapshot, first, initialized = true)
        assertTrue(changes.isEmpty())

        val withNew = first + order("2", "Z-2", OrderStatus.ASSIGNED)
        val detected = OrderChangeDetector.detect(snapshot, withNew, initialized = true)
        assertEquals(listOf("2"), detected.map { it.orderId })
        assertEquals(OrderChangeKind.NEW, detected.single().kind)

        val nextSnapshot = OrderChangeDetector.snapshot(withNew)
        assertTrue(OrderChangeDetector.detect(nextSnapshot, withNew, initialized = true).isEmpty())
    }

    @Test
    fun statusTransitionIsReportedWithOldAndNewValues() {
        val previous = OrderChangeDetector.snapshot(listOf(order("1", "Z-1", OrderStatus.ASSIGNED)))
        val detected = OrderChangeDetector.detect(previous, listOf(order("1", "Z-1", OrderStatus.IN_PROGRESS)), initialized = true)
        assertEquals(1, detected.size)
        assertEquals(OrderChangeKind.STATUS, detected.single().kind)
        assertEquals(OrderStatus.ASSIGNED, detected.single().oldStatus)
        assertEquals(OrderStatus.IN_PROGRESS, detected.single().newStatus)
    }

    @Test
    fun unchangedOrdersDoNotProduceRepeatedNotifications() {
        val current = listOf(order("1", "Z-1", OrderStatus.IN_PROGRESS), order("2", "Z-2", OrderStatus.COMPLETED))
        val snapshot = OrderChangeDetector.snapshot(current)
        assertTrue(OrderChangeDetector.detect(snapshot, current, initialized = true).isEmpty())
    }

    @Test
    fun brandNewClosedOrCancelledOrderDoesNotAlert() {
        val snapshot = emptyMap<String, OrderSnapshot>()
        val current = listOf(order("1", "Z-1", OrderStatus.CLOSED), order("2", "Z-2", OrderStatus.CANCELED))
        assertTrue(OrderChangeDetector.detect(snapshot, current, initialized = true).isEmpty())
    }
}
