package com.example.toipapp

import android.content.Context
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.util.UUID

class ApiException(val status: Int, message: String) : RuntimeException(message)

object ApiEndpoint {
    const val DEFAULT_URL = "https://toip-pro-for-spec.onrender.com/api/v1"

    fun normalize(input: String): String {
        val value = input.trim().trimEnd('/')
        val uri = try { URI(value) } catch (_: Exception) { null }
        require(uri != null && uri.scheme in setOf("http", "https") && !uri.host.isNullOrBlank() &&
            uri.rawQuery == null && uri.rawFragment == null && uri.rawUserInfo == null) {
            "Укажите полный адрес API с http:// или https://"
        }
        val path = uri.path.trimEnd('/')
        require(path.isEmpty() || path.endsWith("/api/v1")) {
            "Укажите адрес API с /api/v1, например $DEFAULT_URL"
        }
        return if (path.isEmpty()) "$value/api/v1" else value
    }
}

object AppSession {
    internal val guard = Any()
    @Volatile internal var generation = 0L
    @Volatile var current: CrewSession? = null
    @Volatile internal var accessToken = ""
    @Volatile internal var refreshToken = ""
    @Volatile var baseUrl = ""
    @Volatile private var appContext: Context? = null
    private var backgroundRestored = false

    fun attach(context: Context) { appContext = context.applicationContext }
    fun login(context: Context, endpoint: String, email: String, password: String): CrewSession {
        val url = ApiEndpoint.normalize(endpoint)
        val loginGeneration = synchronized(guard) {
            generation++; current = null; accessToken = ""; refreshToken = ""; baseUrl = url; backgroundRestored = false; generation
        }
        val data = ApiClient.request("POST", "/auth/login", JSONObject().put("email", email).put("password", password), authenticated = false, expectedEndpoint = url, expectedGeneration = loginGeneration) as JSONObject
        synchronized(guard) {
            checkGeneration(loginGeneration)
            accessToken = data.getString("accessToken"); refreshToken = data.getString("refreshToken")
        }
        val user = data.getJSONObject("user")
        val brigade = user.optString("brigadeId").takeUnless { it == "null" }.orEmpty()
        val role = user.getString("role")
        var leader = role in setOf("admin", "master")
        if (role == "brigade_member" && brigade.isNotBlank()) {
            val brigades = ApiClient.request("GET", "/brigades", expectedEndpoint = url, expectedGeneration = loginGeneration) as org.json.JSONArray
            for (i in 0 until brigades.length()) {
                val b = brigades.getJSONObject(i)
                if (b.optString("id") == brigade) leader = b.optString("leaderId") == user.getString("id")
            }
        }
        val session = CrewSession(user.optString("fullName", email), if (leader) CrewRole.FOREMAN else CrewRole.MEMBER, brigade, user.getString("id"), role, url)
        synchronized(guard) { checkGeneration(loginGeneration); current = session }
        BackgroundAuth.save(context, session, data.getString("refreshToken"))
        context.getSharedPreferences("api_settings", Context.MODE_PRIVATE).edit().putString("base_url", url).apply()
        return session
    }
    fun logout(context: Context) {
        val (token,endpoint) = synchronized(guard) {
            val old = accessToken to baseUrl
            generation++; current = null; accessToken = ""; refreshToken = ""; backgroundRestored = false; old
        }
        BackgroundAuth.clear(context)
        Thread {
            try {
                val connection = URL("$endpoint/auth/logout").openConnection() as HttpURLConnection
                connection.requestMethod = "POST"; connection.connectTimeout = 5000; connection.readTimeout = 5000
                connection.setRequestProperty("Authorization", "Bearer $token")
                try { connection.inputStream.close() } finally { connection.disconnect() }
            } catch (_: Exception) { /* Local logout always succeeds, including offline. */ }
        }.start()
    }

    /**
     * WorkManager runs in a fresh process after the app is evicted. It temporarily restores the
     * saved refresh token so the repository and its outbox can be reused, then releases it.
     */
    fun loginOffline(context: Context): CrewSession? = restore(context, false)

    fun resumeBackground(context: Context): CrewSession? = restore(context, true)

    private fun restore(context: Context, background: Boolean): CrewSession? = synchronized(guard) {
        current?.let { return@synchronized it }
        val saved = BackgroundAuth.load(context) ?: return@synchronized null
        generation++
        accessToken = ""
        refreshToken = saved.refreshToken
        baseUrl = saved.session.serverUrl
        current = saved.session
        backgroundRestored = background
        saved.session
    }

    fun releaseBackground(session: CrewSession) = synchronized(guard) {
        if (current === session && backgroundRestored) {
            generation++; current = null; accessToken = ""; refreshToken = ""; backgroundRestored = false
        }
    }

    internal fun persistTokens() {
        val context = appContext ?: return
        val session = current ?: return
        val token = synchronized(guard) { refreshToken }
        if (token.isNotBlank()) BackgroundAuth.save(context, session, token)
    }
    internal fun checkGeneration(expected: Long) {
        if(generation != expected) throw kotlinx.coroutines.CancellationException("Сессия изменилась")
    }
}

object ApiClient {
    @Synchronized private fun refresh(generation: Long) {
        val credentials = synchronized(AppSession.guard) {
            AppSession.checkGeneration(generation)
            AppSession.refreshToken to AppSession.baseUrl
        }
        if (credentials.first.isBlank()) throw ApiException(401, "Сессия завершена. Войдите снова.")
        val data = request("POST", "/auth/refresh", JSONObject().put("refreshToken", credentials.first), authenticated = false, expectedEndpoint = credentials.second, expectedGeneration = generation) as JSONObject
        synchronized(AppSession.guard) {
            AppSession.checkGeneration(generation)
            AppSession.accessToken = data.getString("accessToken"); AppSession.refreshToken = data.getString("refreshToken")
        }
        AppSession.persistTokens()
    }
    fun request(method: String, path: String, body: JSONObject? = null, key: String? = null, authenticated: Boolean = true, retry: Boolean = true, session: CrewSession? = null, expectedEndpoint: String? = null, expectedGeneration: Long? = null): Any {
        val (connection,generation) = open(method, path, authenticated,session,expectedEndpoint,expectedGeneration)
        if (key != null) connection.setRequestProperty("Idempotency-Key", key)
        try {
            if (body != null) {
                connection.doOutput = true; connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            }
            AppSession.checkGeneration(generation)
            if (connection.responseCode == 401 && authenticated && retry) {
                connection.disconnect(); refresh(generation); return request(method, path, body, key, true, false,session,expectedEndpoint,generation)
            }
            return parse(connection).also { AppSession.checkGeneration(generation) }
        } finally { connection.disconnect() }
    }
    fun upload(path: String, file: File, kind: String, operationId: String, session: CrewSession): Any {
        val boundary = "toir-${UUID.randomUUID()}"
        val (connection,generation) = open("POST", path, true,session)
        connection.doOutput = true
        connection.setRequestProperty("Idempotency-Key", operationId)
        connection.setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
        try {
            connection.outputStream.use { output ->
                fun text(value: String) = output.write(value.toByteArray(Charsets.UTF_8))
                for ((name, value) in mapOf("kind" to kind, "operationId" to operationId)) text("--$boundary\r\nContent-Disposition: form-data; name=\"$name\"\r\n\r\n$value\r\n")
                val webp = file.extension.equals("webp", ignoreCase = true)
                text("--$boundary\r\nContent-Disposition: form-data; name=\"file\"; filename=\"photo.${if (webp) "webp" else "jpg"}\"\r\nContent-Type: image/${if (webp) "webp" else "jpeg"}\r\n\r\n")
                file.inputStream().use { it.copyTo(output) }
                text("\r\n--$boundary--\r\n")
            }
            AppSession.checkGeneration(generation)
            if (connection.responseCode == 401) { refresh(generation); throw IOException("Сессия обновлена. Повторите синхронизацию.") }
            return parse(connection).also { AppSession.checkGeneration(generation) }
        } finally { connection.disconnect() }
    }
    fun download(path: String, target: File,session: CrewSession,retry: Boolean=true) {
        val (connection,generation) = open("GET", path, true,session)
        try {
            if(connection.responseCode==401 && retry) { connection.disconnect(); refresh(generation); download(path,target,session,false); return }
            if (connection.responseCode !in 200..299) { parse(connection); return }
            val temp = File(target.parentFile, target.name + ".part")
            try { connection.inputStream.use { input -> temp.outputStream().use { input.copyTo(it) } }; AppSession.checkGeneration(generation); check(temp.renameTo(target)) }
            finally { temp.delete() }
        } finally { connection.disconnect() }
    }
    private fun open(method: String, path: String, authenticated: Boolean,session: CrewSession?, expectedEndpoint: String? = null, expectedGeneration: Long? = null): Pair<HttpURLConnection,Long> {
        val snapshot = synchronized(AppSession.guard) {
            expectedGeneration?.let { AppSession.checkGeneration(it) }
            if(session != null && AppSession.current !== session) throw kotlinx.coroutines.CancellationException("Сессия изменилась")
            Triple(expectedEndpoint ?: session?.serverUrl ?: AppSession.baseUrl,AppSession.accessToken,AppSession.generation)
        }
        require(snapshot.first.isNotBlank()) { "Адрес API не задан" }
        val connection = (URL(snapshot.first + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method; connectTimeout = 10000; readTimeout = if (path == "/assistant") 90000 else 20000
            setRequestProperty("Accept", "application/json")
            if (authenticated) setRequestProperty("Authorization", "Bearer ${snapshot.second}")
        }
        return connection to snapshot.third
    }
    private fun parse(connection: HttpURLConnection): Any {
        val status = connection.responseCode
        val raw = (if (status in 200..299) connection.inputStream else connection.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
        val payload = try { JSONObject(raw) } catch (_: Exception) {
            val message = if (status in 200..299)
                "Получен ответ HTTP $status без JSON API. Укажите адрес API: ${ApiEndpoint.DEFAULT_URL}, а не адрес сайта."
            else "Сервер вернул некорректный ответ ($status)"
            throw ApiException(status, message)
        }
        if (status !in 200..299 || !payload.optBoolean("success")) throw ApiException(status, payload.optString("message", "Ошибка сервера ($status)"))
        return payload.opt("data") ?: JSONObject.NULL
    }
}
