package com.example.toipapp

import android.content.Context
import org.json.JSONObject

/**
 * Refresh token for periodic background synchronization. The token is private to the app; only
 * the `brigade_member` account that signed in can use it and logout removes it.
 */
data class SavedAuth(val session: CrewSession, val refreshToken: String)

object BackgroundAuth {
    private const val PREFS = "background_auth"
    private const val KEY = "session"

    fun save(context: Context, session: CrewSession, refreshToken: String) {
        if (session.userId.isBlank() || session.serverUrl.isBlank() || refreshToken.isBlank()) return
        val data = JSONObject()
            .put("refreshToken", refreshToken)
            .put("login", session.login)
            .put("role", session.role.name)
            .put("crewId", session.crewId)
            .put("userId", session.userId)
            .put("apiRole", session.apiRole)
            .put("serverUrl", session.serverUrl)
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, data.toString()).apply()
    }

    fun load(context: Context): SavedAuth? = try {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) ?: return null
        val data = JSONObject(raw)
        val session = CrewSession(
            data.getString("login"),
            CrewRole.valueOf(data.getString("role")),
            data.getString("crewId"),
            data.getString("userId"),
            data.getString("apiRole"),
            data.getString("serverUrl"))
        if (session.userId.isBlank() || session.serverUrl.isBlank()) null
        else SavedAuth(session, data.getString("refreshToken"))
    } catch (_: Exception) { null }

    fun exists(context: Context): Boolean = load(context) != null

    fun clear(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
    }
}
