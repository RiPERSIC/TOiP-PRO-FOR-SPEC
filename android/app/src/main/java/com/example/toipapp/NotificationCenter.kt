package com.example.toipapp

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.security.MessageDigest

/** Local notifications about assignments and statuses, independent of FCM. */
object NotificationCenter {
    const val CHANNEL_ID = "crew_updates"
    private const val CHANNEL_NAME = "Заявки бригады"
    private const val CHANNEL_DESCRIPTION = "Новые назначенные заявки и изменения статусов"

    fun createChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return
        manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, CHANNEL_NAME, NotificationManager.IMPORTANCE_DEFAULT).apply {
            description = CHANNEL_DESCRIPTION
            setShowBadge(true)
        })
    }

    fun enabled(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false
        return NotificationManagerCompat.from(context).areNotificationsEnabled()
    }

    fun clear(context: Context) {
        try { NotificationManagerCompat.from(context).cancelAll() } catch (_: SecurityException) { }
    }

    /** Updates the last-seen snapshot and posts only genuinely new assignments/status changes. */
    fun observe(context: Context, session: CrewSession, orders: List<RepairOrder>): List<OrderChange> {
        val changes = NotificationStore.observe(context, session, orders)
        if (changes.isEmpty() || !enabled(context)) return changes
        createChannel(context)
        changes.forEach { post(context, it) }
        return changes
    }

    private fun post(context: Context, change: OrderChange) {
        val newStatus = change.newStatus.title()
        val title = if (change.kind == OrderChangeKind.NEW) "Новая заявка ${change.number}" else "Заявка ${change.number}: $newStatus"
        val body = if (change.kind == OrderChangeKind.NEW) {
            "${change.equipment} · $newStatus"
        } else {
            "${change.equipment} · ${change.oldStatus?.title() ?: "было"} → $newStatus"
        }
        val intent = Intent(context, RepairActivity::class.java).apply {
            putExtra("order_id", change.orderId)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val pending = PendingIntent.getActivity(
            context, change.orderId.hashCode(), intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(pending)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .build()
        try { NotificationManagerCompat.from(context).notify("order-${change.orderId}", 1, notification) }
        catch (_: SecurityException) { }
    }
}

/** Persists the last observed order statuses per user/server so sync does not repeat alerts. */
internal object NotificationStore {
    private const val PREFS = "notification_state"
    private val lock = Any()

    fun observe(context: Context, session: CrewSession, orders: List<RepairOrder>): List<OrderChange> = synchronized(lock) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val key = key(session)
        val raw = prefs.getString(key, null)
        val previous = raw?.let(::parse) ?: emptyMap()
        val changes = OrderChangeDetector.detect(previous, orders, raw != null)
        prefs.edit().putString(key, encode(OrderChangeDetector.snapshot(orders))).apply()
        changes
    }

    private fun key(session: CrewSession): String {
        val digest = MessageDigest.getInstance("SHA-256").digest((session.serverUrl + "|" + session.userId).toByteArray())
        return digest.joinToString("") { "%02x".format(it) }.take(32)
    }

    private fun parse(raw: String): Map<String, OrderSnapshot> = try {
        val data = JSONObject(raw)
        val orders = data.optJSONObject("orders") ?: JSONObject()
        orders.keys().asSequence().associateWith { id ->
            val row = orders.getJSONObject(id)
            OrderSnapshot(OrderStatus.valueOf(row.getString("status")), row.optString("number"), row.optString("equipment"))
        }
    } catch (_: Exception) { emptyMap() }

    private fun encode(snapshot: Map<String, OrderSnapshot>): String {
        val orders = JSONObject()
        snapshot.forEach { (id, row) ->
            orders.put(id, JSONObject().put("status", row.status.name).put("number", row.number).put("equipment", row.equipment))
        }
        return JSONObject().put("orders", orders).toString()
    }
}
