package com.example.toipapp

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CrewAccessTest {
    private fun session(role: CrewRole, brigade: String = "crew-1", apiRole: String = "brigade_member") =
        CrewSession("Участник", role, brigade, "user-1", apiRole, "http://localhost/api/v1")

    @Test
    fun foremanMayChangeAnAssignedOrder() {
        assertTrue(CrewAccess.canWrite(session(CrewRole.FOREMAN), "crew-1"))
    }

    @Test
    fun ordinaryMemberMayAlsoChangeAnAssignedOrder() {
        assertTrue(CrewAccess.canWrite(session(CrewRole.MEMBER), "crew-1"))
    }

    @Test
    fun memberCannotChangeAnotherBrigadesOrder() {
        assertFalse(CrewAccess.canWrite(session(CrewRole.MEMBER), "crew-2"))
        assertFalse(CrewAccess.canWrite(session(CrewRole.FOREMAN), "crew-2"))
    }

    @Test
    fun memberWithoutABrigadeCannotWriteAnyOrder() {
        val unassigned = session(CrewRole.MEMBER, brigade = "")
        assertFalse(CrewAccess.canWrite(unassigned, "crew-1"))
        assertFalse(CrewAccess.canWrite(unassigned, null))
    }

    @Test
    fun masterAndAdministratorAreNotLimitedToABrigade() {
        assertTrue(CrewAccess.canWrite(session(CrewRole.FOREMAN, brigade = "", apiRole = "master"), "crew-9"))
        assertTrue(CrewAccess.canWrite(session(CrewRole.FOREMAN, brigade = "", apiRole = "admin"), "crew-9"))
    }
}
