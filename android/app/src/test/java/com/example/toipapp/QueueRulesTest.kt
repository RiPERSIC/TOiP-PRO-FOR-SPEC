package com.example.toipapp

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class QueueRulesTest {
    private fun entry(id: String, orderId: String, type: OperationType, state: QueueState) =
        QueueEntry(id, orderId, type, state, 1L)

    @Test
    fun duplicateStartForSameOrderIsNotQueuedTwice() {
        val entries = listOf(entry("1", "order-1", OperationType.START, QueueState.LOCAL))
        assertTrue(QueueRules.isDuplicate(entries, "order-1", OperationType.START))
        assertFalse(QueueRules.isDuplicate(entries, "order-2", OperationType.START))
        assertFalse(QueueRules.isDuplicate(entries, "order-1", OperationType.COMPLETE))
    }

    @Test
    fun failedStartDoesNotBlockANewAttemptAfterConflictReview() {
        val entries = listOf(entry("1", "order-1", OperationType.START, QueueState.CONFLICT))
        assertFalse(QueueRules.isDuplicate(entries, "order-1", OperationType.START))
    }

    @Test
    fun photosAreNotDeduplicatedByType() {
        val entries = listOf(entry("1", "order-1", OperationType.PHOTO, QueueState.LOCAL))
        assertFalse(QueueRules.isDuplicate(entries, "order-1", OperationType.PHOTO))
    }

    @Test
    fun conflictBlocksEveryLaterOperationOfTheSameOrderOnly() {
        val entries = listOf(
            entry("1", "order-1", OperationType.START, QueueState.SYNCED),
            entry("2", "order-1", OperationType.COMPLETE, QueueState.CONFLICT),
            entry("3", "order-1", OperationType.AWAIT_PARTS, QueueState.LOCAL),
            entry("4", "order-2", OperationType.START, QueueState.LOCAL),
        )
        assertEquals(setOf("order-1"), QueueRules.blockedOrders(entries))
        assertEquals(listOf("4"), QueueRules.sendable(entries).map { it.id })
    }

    @Test
    fun syncedOperationsAreNeverSentAgain() {
        val entries = listOf(
            entry("1", "order-1", OperationType.START, QueueState.SYNCED),
            entry("2", "order-1", OperationType.COMPLETE, QueueState.SYNCED),
            entry("3", "order-1", OperationType.RESUME, QueueState.LOCAL),
        )
        assertEquals(listOf("3"), QueueRules.sendable(entries).map { it.id })
        assertTrue(QueueRules.sendable(entries.filter { it.state == QueueState.SYNCED }).isEmpty())
    }

    @Test
    fun retryAfterLostResponseKeepsServerSideTransition() {
        assertTrue(QueueRules.alreadySettled(OperationType.START, "in_progress"))
        assertTrue(QueueRules.alreadySettled(OperationType.AWAIT_PARTS, "awaiting_parts"))
        assertTrue(QueueRules.alreadySettled(OperationType.RESUME, "in_progress"))
        assertFalse(QueueRules.alreadySettled(OperationType.START, "awaiting_parts"))
        assertFalse(QueueRules.alreadySettled(OperationType.RESUME, "awaiting_parts"))
    }

    @Test
    fun completionRetryComparesTheStoredReport() {
        assertTrue(QueueRules.completedAlready("completed", "Печать заменена", "Печать заменена"))
        assertFalse(QueueRules.completedAlready("completed", "Печать заменена", "Другой отчёт"))
        assertFalse(QueueRules.completedAlready("in_progress", "Печать заменена", "Печать заменена"))
    }

    @Test
    fun operationPathsMatchTheServerContract() {
        assertEquals("start", OperationType.START.path)
        assertEquals("complete", OperationType.COMPLETE.path)
        assertEquals("await-parts", OperationType.AWAIT_PARTS.path)
        assertEquals("resume", OperationType.RESUME.path)
        assertEquals(OperationType.AWAIT_PARTS, OperationType.fromWire("await_parts"))
        assertEquals(OperationType.PHOTO, OperationType.fromWire("photo"))
    }
}
