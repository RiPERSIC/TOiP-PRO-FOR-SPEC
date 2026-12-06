package com.example.toipapp

import android.content.Context
import android.content.ContextWrapper
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.net.ServerSocket
import java.net.InetAddress
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

@RunWith(AndroidJUnit4::class)
class ApiRepositoryInstrumentedTest {
    private lateinit var context: Context
    private lateinit var directory: File
    private lateinit var server: LocalHttp
    private lateinit var session: CrewSession
    private val row get() = JSONObject().put("id","order-1").put("number","Z-1").put("equipmentId","equipment-1")
        .put("equipmentName","Pump").put("description","Repair seal").put("status","assigned").put("priority","high")
        .put("brigadeId","crew-1").put("plannedEnd","2026-12-07T12:00:00Z").put("actualStart","2026-12-06T12:00:00.123456Z")

    @Before fun setup() {
        val base=InstrumentationRegistry.getInstrumentation().targetContext
        directory=File(base.cacheDir,"http-test-${UUID.randomUUID()}").apply { mkdirs() }
        context=object: ContextWrapper(base) {
            override fun getApplicationContext(): Context=this
            override fun getFilesDir(): File=directory
        }
        server=LocalHttp { JSONObject().put("items",JSONArray().put(row)).put("total",1) }
        session=CrewSession("Worker",CrewRole.FOREMAN,"crew-1","test-user","brigade_member",server.url)
        synchronized(AppSession.guard) { AppSession.generation++; AppSession.baseUrl=server.url; AppSession.accessToken="test-token"; AppSession.current=session }
    }
    @After fun cleanup() {
        server.close()
        synchronized(AppSession.guard) { AppSession.generation++; AppSession.current=null; AppSession.accessToken=""; AppSession.refreshToken="" }
        directory.deleteRecursively()
    }
    @Test fun staleAuthenticationCannotSendCredentialsToAnotherServer() {
        val expected=AppSession.generation
        synchronized(AppSession.guard) {
            AppSession.generation++
            AppSession.baseUrl="http://127.0.0.1:1/api/v1"
        }
        assertThrows(kotlinx.coroutines.CancellationException::class.java) {
            ApiClient.request("POST","/auth/login",JSONObject().put("email","test@example.local").put("password","test-only"),
                authenticated=false,expectedEndpoint=server.url,expectedGeneration=expected)
        }
    }
    @Test fun readsRealHttpAndReopensUserCacheOfflineWithoutSeedData() {
        ApiRepairRepository(context).use { repo ->
            val orders=repo.orders(session)
            assertEquals(listOf("order-1"),orders.map { it.id })
            assertEquals(123L,orders.single().startedAt!! % 1000)
            assertTrue(repo.operations(session).isEmpty())
        }
        server.close()
        ApiRepairRepository(context).use { repo -> assertEquals("Z-1",repo.orders(session).single().number) }
    }
    @Test fun offlineStartAndCompletionPreserveOutboxTimesAndOptimisticReport() {
        ApiRepairRepository(context).use { it.orders(session) }
        server.close()
        ApiRepairRepository(context).use { repo ->
            repo.start(session,"order-1")
            repo.complete(session,"order-1","Seal replaced")
        }
        ApiRepairRepository(context).use { repo ->
            assertEquals(2,repo.operations(session).size)
            assertEquals(OrderStatus.COMPLETED,repo.order(session,"order-1")?.status)
            assertEquals("Seal replaced",repo.order(session,"order-1")?.report)
        }
        val state=JSONObject(directory.listFiles()!!.single { it.extension=="json" }.readText())
        val operations=state.getJSONArray("operations")
        assertTrue(operations.getJSONObject(0).getJSONObject("body").has("actualStart"))
        assertTrue(operations.getJSONObject(1).getJSONObject("body").has("actualEnd"))
        assertNotEquals(operations.getJSONObject(0).getString("id"),operations.getJSONObject(1).getString("id"))
    }
    @Test fun changedSessionCancelsInFlightResponseBeforeCacheCommit() {
        val entered=CountDownLatch(1); val release=CountDownLatch(1)
        server.handler={ entered.countDown(); release.await(5,TimeUnit.SECONDS); JSONObject().put("items",JSONArray().put(row)).put("total",1) }
        val failure=AtomicReference<Throwable?>()
        val worker=Thread { try { ApiRepairRepository(context).use { it.orders(session) } } catch(error: Throwable) { failure.set(error) } }
        worker.start(); assertTrue(entered.await(5,TimeUnit.SECONDS))
        synchronized(AppSession.guard) { AppSession.generation++; AppSession.current=session.copy(userId="other-user") }
        release.countDown(); worker.join(5000)
        assertFalse(worker.isAlive)
        assertTrue(failure.get() is kotlinx.coroutines.CancellationException)
        assertTrue(directory.listFiles()!!.none { it.extension=="json" })
    }
    private class LocalHttp(@Volatile var handler: ()->JSONObject): java.io.Closeable {
        private val socket=ServerSocket(0,10,InetAddress.getByName("127.0.0.1"))
        val url="http://127.0.0.1:${socket.localPort}/api/v1"
        init {
            Thread {
                while(!socket.isClosed) try {
                    socket.accept().use { client ->
                        client.soTimeout=5000
                        val input=client.getInputStream(); val header=StringBuilder()
                        while(!header.endsWith("\r\n\r\n")) { val value=input.read(); if(value<0) break; header.append(value.toChar()) }
                        val payload=JSONObject().put("success",true).put("data",handler()).toString().toByteArray()
                        client.getOutputStream().write(("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: ${payload.size}\r\n\r\n").toByteArray()+payload)
                    }
                } catch (_: java.io.IOException) { }
            }.apply { isDaemon=true; start() }
        }
        override fun close() { socket.close() }
    }
}
