package com.example.toipapp

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class ApiEndpointTest {
    @Test fun addsApiPathToServerRoot() {
        assertEquals(ApiEndpoint.DEFAULT_URL, ApiEndpoint.normalize("https://toip-pro-for-spec.onrender.com/"))
    }

    @Test fun keepsCompleteApiAddress() {
        assertEquals("http://10.0.2.2:5188/api/v1", ApiEndpoint.normalize(" http://10.0.2.2:5188/api/v1/ "))
    }

    @Test fun rejectsWebsitePath() {
        assertThrows(IllegalArgumentException::class.java) { ApiEndpoint.normalize("https://example.com/login") }
    }
}
