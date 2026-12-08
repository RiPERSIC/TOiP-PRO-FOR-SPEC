package com.example.toipapp

import java.math.BigDecimal
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class MaterialRulesTest {
    private val bolt = StockMaterial("M-1", "B-1", "Болт", "шт", BigDecimal("5"), price = BigDecimal("10"))
    private val gasket = StockMaterial("M-2", "G-1", "Прокладка", "шт", BigDecimal("2.5"))

    @Test
    fun quantityAcceptsCommaAndDotWithUpToThreeDecimals() {
        assertEquals(0, MaterialRules.parseQuantity("2,5")!!.compareTo(BigDecimal("2.5")))
        assertEquals(0, MaterialRules.parseQuantity(" 0.125 ")!!.compareTo(BigDecimal("0.125")))
        assertEquals(0, MaterialRules.parseQuantity("7")!!.compareTo(BigDecimal("7")))
    }

    @Test
    fun quantityRejectsZeroNegativeAndTooPreciseValues() {
        assertNull(MaterialRules.parseQuantity("0"))
        assertNull(MaterialRules.parseQuantity("-1"))
        assertNull(MaterialRules.parseQuantity("1.2345"))
        assertNull(MaterialRules.parseQuantity("два"))
        assertNull(MaterialRules.parseQuantity(""))
    }

    @Test
    fun duplicateRowsAreAggregatedForOneServerWriteOff() {
        val merged = MaterialRules.merge(listOf(
            MaterialPick("M-1", "Болт", "шт", BigDecimal("1")),
            MaterialPick("M-2", "Прокладка", "шт", BigDecimal("0.5")),
            MaterialPick("M-1", "Болт", "шт", BigDecimal("2")),
        ))
        assertEquals(2, merged.size)
        assertEquals(0, merged.first { it.materialId == "M-1" }.quantity.compareTo(BigDecimal("3")))
    }

    @Test
    fun addRejectsQuantityAboveRemainingStock() {
        val error = assertThrows(IllegalArgumentException::class.java) {
            MaterialRules.add(emptyList(), bolt, BigDecimal("6"))
        }
        assertTrue(error.message!!.contains("остаток"))
    }

    @Test
    fun addAccountsForAnAlreadySelectedRow() {
        val picks = MaterialRules.add(emptyList(), bolt, BigDecimal("4"))
        val error = assertThrows(IllegalArgumentException::class.java) {
            MaterialRules.add(picks, bolt, BigDecimal("2"))
        }
        assertTrue(error.message!!.contains("остаток 1"))
    }

    @Test
    fun validationRejectsAggregatedOverdraw() {
        val picks = listOf(
            MaterialPick("M-1", "Болт", "шт", BigDecimal("3")),
            MaterialPick("M-1", "Болт", "шт", BigDecimal("3")),
        )
        val error = assertThrows(IllegalArgumentException::class.java) {
            MaterialRules.validate(picks, listOf(bolt, gasket))
        }
        assertTrue(error.message!!.contains("Недостаточно"))
    }

    @Test
    fun remainingSubtractsEveryRowForTheSameMaterial() {
        val picks = listOf(
            MaterialPick("M-1", "Болт", "шт", BigDecimal("1.5")),
            MaterialPick("M-2", "Прокладка", "шт", BigDecimal("0.5")),
            MaterialPick("M-1", "Болт", "шт", BigDecimal("2")),
        )
        assertEquals(0, MaterialRules.remaining(bolt, picks).compareTo(BigDecimal("1.5")))
        assertEquals(0, MaterialRules.remaining(gasket, picks).compareTo(BigDecimal("2.0")))
    }

    @Test
    fun validationAcceptsExactRemainderAndTrimsDisplay() {
        val merged = MaterialRules.validate(
            listOf(MaterialPick("M-2", "Прокладка", "шт", BigDecimal("2.500"))),
            listOf(gasket))
        assertEquals(0, merged.single().quantity.compareTo(BigDecimal("2.5")))
        assertEquals("2.5", MaterialRules.display(merged.single().quantity))
        assertEquals("5", MaterialRules.display(BigDecimal("5.000")))
    }
}
