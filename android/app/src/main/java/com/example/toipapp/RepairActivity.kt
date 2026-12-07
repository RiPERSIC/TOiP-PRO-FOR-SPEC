package com.example.toipapp

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Typeface
import android.content.res.ColorStateList
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.widget.doAfterTextChanged
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.lifecycleScope
import com.google.android.material.button.MaterialButton
import com.google.android.material.card.MaterialCardView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.text.DateFormat
import java.util.Date
import java.util.UUID


class RepairActivity : AppCompatActivity() {
    companion object { private val captureLock = Any() }
    private lateinit var content: LinearLayout
    private lateinit var root: LinearLayout
    private var selectedId: String? = null
    private var queueVisible = false
    private var busy = false
    private var refreshRequested = false
    private var pendingPhotoPath: String? = null
    private var pendingPhotoOrder: String? = null
    private var pendingPhotoKind = PhotoKind.BEFORE
    private var restoreReport = false
    private var activeReportDialog: AlertDialog? = null
    private var savingPhoto = false
    private var recoveryDialogShowing = false
    private val session get() = AppSession.current

    private val camera = registerForActivityResult(ActivityResultContracts.TakePicture()) { success ->
        val path = pendingPhotoPath
        val orderId = pendingPhotoOrder
        val kind = pendingPhotoKind
        pendingPhotoPath = null
        pendingPhotoOrder = null
        if (path != null && orderId != null && success && File(path).length() > 0) {
            if (session != null && getSharedPreferences("pending_capture", MODE_PRIVATE).getString("owner", null) == captureOwner()) {
                persistPhoto(path, orderId, kind)
            }
        } else {
            path?.let { File(it).delete() }
            clearCapture(path)
            toast(if (success) "Фото не удалось сохранить" else "Съёмка отменена")
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        selectedId = if (savedInstanceState != null) savedInstanceState.getString("selected_id") else intent.getStringExtra("order_id")
        val capture = getSharedPreferences("pending_capture", MODE_PRIVATE)
        pendingPhotoPath = savedInstanceState?.getString("photo_path") ?: capture.getString("path", null)
        pendingPhotoOrder = savedInstanceState?.getString("photo_order") ?: capture.getString("order", null)
        pendingPhotoKind = (savedInstanceState?.getString("photo_kind") ?: capture.getString("kind", null))?.let(PhotoKind::valueOf) ?: PhotoKind.BEFORE
        if (session == null) { login(); return }
        enableEdgeToEdge()
        queueVisible = savedInstanceState?.getBoolean("queue_visible") ?: false
        restoreReport = savedInstanceState?.getBoolean("report_open") ?: false
        root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(Color.parseColor("#F0EDE4")) }
        val scroll = ScrollView(this).apply { isFillViewport = true }
        content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(16), dp(16), dp(24))
        }
        val centered = LinearLayout(this).apply { gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL }
        centered.addView(content, LinearLayout.LayoutParams(
            minOf(resources.displayMetrics.widthPixels, dp(880)), ViewGroup.LayoutParams.WRAP_CONTENT))
        scroll.addView(centered)
        root.addView(scroll, LinearLayout.LayoutParams(-1, -1))
        setContentView(root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val edges = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            view.setPadding(edges.left, edges.top, edges.right, edges.bottom)
            insets
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (selectedId != null || queueVisible) {
                    selectedId = null; queueVisible = false; render()
                } else finish()
            }
        })
        render()
    }

    override fun onPostResume() {
        super.onPostResume()
        if (session == null || savingPhoto || recoveryDialogShowing) return
        val capture = getSharedPreferences("pending_capture", MODE_PRIVATE)
        val path = capture.getString("path", null) ?: return
        val orderId = capture.getString("order", null) ?: return
        if (capture.getString("owner", null) != captureOwner()) return
        val user = session ?: return
        val kind = PhotoKind.valueOf(capture.getString("kind", PhotoKind.BEFORE.name)!!)
        recoveryDialogShowing = true
        lifecycleScope.launch {
            try {
                val recovered = withContext(Dispatchers.IO) {
                    synchronized(captureLock) {
                        val attached = photoAttached(user, orderId, path)
                        if (attached || File(path).length() == 0L) {
                            if (!attached) File(path).delete()
                            clearCapture(path)
                            true
                        } else false
                    }
                }
                if (recovered) {
                    pendingPhotoPath = null; pendingPhotoOrder = null
                    recoveryDialogShowing = false
                    return@launch
                }
                AlertDialog.Builder(this@RepairActivity).setTitle("Незавершённая съёмка")
                    .setMessage("После прерывания приложения найден снимок. Прикрепить его к исходной заявке?")
                    .setCancelable(false)
                    .setPositiveButton("Прикрепить") { _, _ ->
                        recoveryDialogShowing = false
                        pendingPhotoPath = null; pendingPhotoOrder = null
                        persistPhoto(path, orderId, kind)
                    }.setNegativeButton("Удалить снимок") { _, _ ->
                        lifecycleScope.launch {
                            try {
                                withContext(NonCancellable + Dispatchers.IO) {
                                    synchronized(captureLock) {
                                        // Another Activity may have finished committing this file meanwhile.
                                        if (!photoAttached(user, orderId, path)) File(path).delete()
                                        clearCapture(path)
                                    }
                                }
                                pendingPhotoPath = null; pendingPhotoOrder = null
                            } catch (cancelled: CancellationException) { throw cancelled }
                            catch (error: Exception) { toast(error.message ?: "Не удалось удалить снимок") }
                            finally { recoveryDialogShowing = false }
                        }
                    }.show()
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) {
                recoveryDialogShowing = false
                toast(error.message ?: "Не удалось восстановить снимок")
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString("selected_id", selectedId)
        outState.putBoolean("queue_visible", queueVisible)
        outState.putString("photo_path", pendingPhotoPath)
        outState.putString("photo_order", pendingPhotoOrder)
        outState.putString("photo_kind", pendingPhotoKind.name)
        outState.putBoolean("report_open", activeReportDialog?.isShowing == true || restoreReport)
        super.onSaveInstanceState(outState)
    }

    private fun login() {
        startActivity(Intent(this, MainActivity::class.java).apply {
            putExtra("order_id", selectedId ?: intent.getStringExtra("order_id"))
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
        })
        finish()
    }

    private fun render() {
        val user = session ?: run { login(); return }
        if (busy) { refreshRequested = true; return }
        refreshRequested = false
        busy = true
        content.removeAllViews()
        heading("ТОиР-Проф")
        text(if (user.role == CrewRole.FOREMAN) "Бригадир" else "Участник бригады")
        button("Выйти") {
            AppSession.logout(applicationContext)
            getSharedPreferences("report_drafts", MODE_PRIVATE).edit().clear().apply()
            NotificationManagerCompat.from(this).cancelAll()
            selectedId = null; queueVisible = false
            login()
        }
        if (selectedId != null || queueVisible) button("К списку заявок") {
            selectedId = null; queueVisible = false; render()
        }
        val loading = text("Чтение локальных данных…")
        val orderId = selectedId
        val showQueue = queueVisible
        lifecycleScope.launch {
            try {
                val data = withContext(Dispatchers.IO) {
                    ApiRepairRepository(applicationContext).use { repo ->
                        val accessible = orderId?.let { repo.order(user, it) }
                        ScreenData(repo.orders(user), accessible,
                            accessible?.let { repo.photos(user, it.id) }.orEmpty(),
                            accessible?.let { repo.materials(user, it.id) }.orEmpty(), repo.operations(user))
                    }
                }
                content.removeView(loading)
                when {
                    showQueue -> queue(data.operations, user, data.orders)
                    orderId != null -> detail(data, user)
                    else -> orders(data.orders, data.operations)
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                content.removeView(loading)
                if (expiredSession(error)) return@launch
                text("Не удалось прочитать локальный кеш: ${error.message ?: "ошибка хранения"}")
                button("Повторить чтение") { render() }
            } finally {
                busy = false
                if (refreshRequested && !isFinishing && !isDestroyed) render()
            }
        }
    }

    private fun orders(orders: List<RepairOrder>, operations: List<RepairOperation>) {
        heading("Заявки моей бригады")
        button("Уведомления") { serverNotifications() }
        val waiting = operations.count { it.state != QueueState.SYNCED }
        button("Очередь изменений ($waiting)") { queueVisible = true; render() }
        if (orders.isEmpty()) {
            text("Вашей бригаде пока не назначены заявки.")
        }
        orders.forEach { order ->
            card {
                text("${order.number} · ${order.equipment}", 20)
                text("${status(order.status)} · ${order.priority}")
                text("Срок: ${date(order.deadline)}")
                text(order.description)
                button("Открыть ${order.number}") { selectedId = order.id; render() }
            }
        }
    }

    private fun detail(data: ScreenData, user: CrewSession) {
        val order = data.order
        if (order == null) {
            heading("Заявка недоступна")
            text("Заявка отсутствует в кеше или не назначена вашей бригаде.")
            return
        }
        heading("${order.number} · ${order.equipment}")
        text("${status(order.status)} · Приоритет: ${order.priority}", 20)
        text("Срок: ${date(order.deadline)}")
        text(order.description)
        text("Начало: ${order.startedAt?.let(::date) ?: "ещё не зафиксировано"}")
        text("Завершение: ${order.completedAt?.let(::date) ?: "ещё не зафиксировано"}")
        if (order.report.isNotBlank()) text("Отчёт: ${order.report}")
        if (user.role == CrewRole.FOREMAN) {
            if (order.status == OrderStatus.ASSIGNED) button("Начать работу") {
                mutate { repo, current -> repo.start(current, order.id) }
            }
            if (order.status == OrderStatus.IN_PROGRESS) button("Завершить с отчётом") { reportDialog(order) }
        } else text("Начало, завершение и добавление фото доступны бригадиру.")
        if (order.status == OrderStatus.COMPLETED) text("Работа выполнена. Проверка и закрытие заявки — у мастера цеха.")

        heading("Фото до и после ремонта")
        if (user.role == CrewRole.FOREMAN) {
            if (order.status in setOf(OrderStatus.ASSIGNED, OrderStatus.IN_PROGRESS)) button("Снять дефект до ремонта") { takePhoto(order, PhotoKind.BEFORE) }
            if (order.status in setOf(OrderStatus.IN_PROGRESS, OrderStatus.COMPLETED)) button("Снять результат после ремонта") { takePhoto(order, PhotoKind.AFTER) }
        }
        if (data.photos.isEmpty()) text("Прикреплённых фотографий пока нет.")
        data.photos.forEach { photo ->
            button("${if (photo.kind == PhotoKind.BEFORE) "До ремонта" else "После ремонта"} · ${date(photo.createdAt)}") { showPhoto(photo) }
        }

        heading("Материалы оборудования")
        text("Сохранённые материалы доступны без сети.")
        data.materials.forEach { material -> button(material.title) { showMaterial(material) } }
        if (data.materials.isEmpty()) text("Сохранённых материалов в кеше нет.")

        button("Уведомления бригады") { serverNotifications() }
        button("Очередь изменений") { selectedId = null; queueVisible = true; render() }
        if (restoreReport && order.status == OrderStatus.IN_PROGRESS && user.role == CrewRole.FOREMAN) {
            restoreReport = false
            reportDialog(order)
        }
    }

    private fun queue(operations: List<RepairOperation>, user: CrewSession, orders: List<RepairOrder>) {
        heading("Локальная очередь")
        text("Изменения и вложения сохраняются на устройстве.")
        if (user.role == CrewRole.FOREMAN) {
            button("Синхронизировать изменения") { mutate { repo, current -> repo.sync(current) } }
        }
        if (operations.isEmpty()) text("Очередь пуста. Изменения и вложения появятся здесь после сохранения.")
        operations.forEach { op ->
            card {
                text(op.label, 20)
                text("Заявка: ${orders.firstOrNull { it.id == op.orderId }?.number ?: "Недоступна"} · ${date(op.createdAt)}")
                text(when (op.state) {
                    QueueState.LOCAL -> "Сохранено локально"
                    QueueState.WAITING -> "Ожидает отправки"
                    QueueState.SYNCED -> "Отправлено на сервер"
                    QueueState.CONFLICT -> "Требуется сверка изменений"
                })
                if (op.state == QueueState.CONFLICT) text("Операция сохранена. Автоматическая отправка приостановлена.")
            }
        }
    }

    private fun reportDialog(order: RepairOrder) {
        val prefs = getSharedPreferences("report_drafts", MODE_PRIVATE)
        val input = EditText(this).apply {
            hint = "Что выполнено и каков результат"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            minLines = 3; maxLines = 8
            setText(prefs.getString(order.id, ""))
            doAfterTextChanged { prefs.edit().putString(order.id, it.toString()).apply() }
        }
        val wrapper = LinearLayout(this).apply { setPadding(dp(20), dp(4), dp(20), 0); addView(input, LinearLayout.LayoutParams(-1, -2)) }
        val dialog = AlertDialog.Builder(this).setTitle("Краткий отчёт")
            .setView(wrapper).setNegativeButton("Отмена", null).setPositiveButton("Завершить", null).create()
        activeReportDialog = dialog
        dialog.setOnDismissListener { activeReportDialog = null }
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val report = input.text.toString().trim()
                if (report.isEmpty() || report.length > 5000) {
                    input.error = "Введите отчёт от 1 до 5000 символов"
                } else {
                    dialog.dismiss()
                    mutate { repo, current -> repo.complete(current, order.id, report) }
                }
            }
        }
        dialog.show()
    }

    private fun takePhoto(order: RepairOrder, kind: PhotoKind) {
        if (pendingPhotoPath != null) return
        try {
            val directory = File(filesDir, "photos").apply { if (!exists() && !mkdirs()) error("Не удалось создать каталог фото") }
            val photo = File(directory, "${UUID.randomUUID()}.jpg")
            photo.createNewFile()
            pendingPhotoPath = photo.absolutePath; pendingPhotoOrder = order.id; pendingPhotoKind = kind
            getSharedPreferences("pending_capture", MODE_PRIVATE).edit()
                .putString("path", photo.absolutePath).putString("order", order.id)
                .putString("kind", kind.name).putString("owner", captureOwner()).commit()
            camera.launch(FileProvider.getUriForFile(this, "$packageName.photos", photo))
        } catch (error: Exception) {
            pendingPhotoPath?.let { File(it).delete(); clearCapture(it) }; pendingPhotoPath = null; pendingPhotoOrder = null
            toast("Камера недоступна: ${error.message ?: "нет приложения камеры"}")
        }
    }

    private fun showPhoto(photo: RepairPhoto) {
        lifecycleScope.launch {
            val bitmap = withContext(Dispatchers.IO) {
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeFile(photo.path, bounds)
                val options = BitmapFactory.Options().apply {
                    var sample = 1
                    while (bounds.outWidth / sample > 1600 || bounds.outHeight / sample > 1600) sample *= 2
                    inSampleSize = sample
                }
                BitmapFactory.decodeFile(photo.path, options)
            }
            if (bitmap == null) toast("Файл фото отсутствует или повреждён")
            else {
                val view = ImageView(this@RepairActivity).apply {
                    setImageBitmap(bitmap); adjustViewBounds = true
                    contentDescription = if (photo.kind == PhotoKind.BEFORE) "Фото дефекта до ремонта" else "Фото результата ремонта"
                }
                val scroll = ScrollView(this@RepairActivity).apply { addView(view) }
                AlertDialog.Builder(this@RepairActivity).setTitle(view.contentDescription).setView(scroll)
                    .setPositiveButton("Закрыть", null).show()
            }
        }
    }

    private fun showMaterial(material: EquipmentMaterial) {
        val body = TextView(this).apply { text = material.body; textSize = 18f; setPadding(dp(20), dp(16), dp(20), dp(16)); setTextIsSelectable(true) }
        val dialog = AlertDialog.Builder(this).setTitle(material.title)
            .setView(ScrollView(this).apply { addView(body) }).setPositiveButton("Закрыть", null)
        material.url?.takeIf { it.isNotBlank() }?.let { location ->
            dialog.setNeutralButton("Открыть документ") { _, _ ->
                try {
                    val uri = java.net.URI(AppSession.current?.serverUrl ?: AppSession.baseUrl).resolve(location)
                    require(uri.scheme in setOf("http", "https") && !uri.host.isNullOrBlank())
                    startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(uri.toString())))
                } catch (_: Exception) { toast("Не удалось открыть документ") }
            }
        }
        dialog.show()
    }

    private fun captureOwner(): String = AppSession.current?.let { AppSession.baseUrl + "|" + it.userId }.orEmpty()
    private fun serverNotifications() {
        val user = session ?: return
        lifecycleScope.launch {
            try {
                val items = withContext(Dispatchers.IO) { ApiClient.request("GET", "/notifications", session=user) as org.json.JSONArray }
                if (items.length() == 0) { toast("Новых уведомлений нет"); return@launch }
                val labels = Array(items.length()) { i ->
                    val item=items.getJSONObject(i)
                    item.optString("title") + "\n" + item.optString("body")
                }
                AlertDialog.Builder(this@RepairActivity).setTitle("Уведомления")
                    .setItems(labels) { _, index ->
                        val item=items.getJSONObject(index)
                        val link=item.optString("link")
                        if (link.startsWith("/work-orders/")) {
                            selectedId=link.substringAfterLast('/'); queueVisible=false; render()
                        }
                        lifecycleScope.launch(Dispatchers.IO) {
                            try { ApiClient.request("POST", "/notifications/" + item.getString("id") + "/read", session=user) } catch (_: Exception) { }
                        }
                    }.setNegativeButton("Закрыть", null).show()
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) { if (!expiredSession(error)) toast(error.message ?: "Не удалось загрузить уведомления") }
        }
    }

    /** Capture delivery can race screen loading and must survive Activity recreation. */
    private fun persistPhoto(path: String, orderId: String, kind: PhotoKind) {
        val user = session ?: return
        savingPhoto = true
        lifecycleScope.launch {
            try {
                withContext(NonCancellable + Dispatchers.IO) {
                    synchronized(captureLock) {
                        ApiRepairRepository(applicationContext).use { it.addPhoto(user, orderId, path, kind) }
                        clearCapture(path)
                    }
                }
                toast("Фото сохранено на устройстве")
            } catch (cancelled: CancellationException) {
                // A committed transaction must never lose its file when this Activity is destroyed.
                throw cancelled
            } catch (error: Exception) {
                pendingPhotoPath = path; pendingPhotoOrder = orderId; pendingPhotoKind = kind
                if (expiredSession(error)) return@launch
                toast("${error.message ?: "Не удалось сохранить фото"}. Снимок оставлен для восстановления после повторного входа.")
            } finally {
                savingPhoto = false
                if (!isFinishing && !isDestroyed) render()
            }
        }
    }

    private fun clearCapture(path: String?) {
        val capture = getSharedPreferences("pending_capture", MODE_PRIVATE)
        if (path != null && capture.getString("path", null) == path) capture.edit().clear().commit()
    }

    private fun photoAttached(user: CrewSession, orderId: String, path: String): Boolean =
        ApiRepairRepository(applicationContext).use { repo ->
            repo.photos(user, orderId).any { File(it.path).canonicalPath == File(path).canonicalPath }
        }

    private fun mutate(action: (RepairRepository, CrewSession) -> Unit) {
        if (busy) return
        val user = session ?: run { login(); return }
        busy = true
        lifecycleScope.launch {
            try {
                withContext(NonCancellable + Dispatchers.IO) { ApiRepairRepository(applicationContext).use { action(it, user) } }
                toast("Изменения сохранены")
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (expiredSession(error)) return@launch
                toast(error.message ?: "Не удалось сохранить. Повторите действие.")
            } finally {
                busy = false
                if (!isFinishing && !isDestroyed) render()
            }
        }
    }

    private fun expiredSession(error: Exception): Boolean {
        if (error !is ApiException || error.status != 401) return false
        AppSession.logout(applicationContext)
        login()
        return true
    }

    private fun heading(label: String) = text(label, 24).apply {
        typeface = Typeface.create("serif", Typeface.BOLD)
        setTextColor(Color.parseColor("#191813"))
    }
    private fun text(label: String, size: Int = 18): TextView = TextView(this).apply {
        text = label; textSize = size.toFloat()
        setTextColor(Color.parseColor("#575146"))
        setPadding(0, dp(6), 0, dp(6))
        content.addView(this, LinearLayout.LayoutParams(-1, -2))
    }
    private fun button(label: String, click: () -> Unit) = MaterialButton(this).apply {
        text = label; isAllCaps = false; minHeight = dp(52); maxLines = 5
        cornerRadius = dp(5)
        backgroundTintList = ColorStateList.valueOf(Color.parseColor("#1B4A72"))
        setTextColor(Color.parseColor("#FFFDF7"))
        if (label == "Выйти" || label == "К списку заявок") {
            backgroundTintList = ColorStateList.valueOf(Color.parseColor("#E5ECF2"))
            setTextColor(Color.parseColor("#1B4A72"))
        }
        content.addView(this, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(4) })
        setOnClickListener { if (!busy) click() }
    }
    private fun card(body: () -> Unit) {
        val parent = content
        val inner = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(16), dp(12), dp(16), dp(12)) }
        val card = MaterialCardView(this).apply {
            radius = dp(5).toFloat(); cardElevation = 0f
            setCardBackgroundColor(Color.parseColor("#FFFDF7"))
            strokeColor = Color.parseColor("#D9D3C4"); strokeWidth = dp(1)
            addView(inner)
        }
        parent.addView(card, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(12) })
        content = inner
        try { body() } finally { content = parent }
    }
    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    private fun date(value: Long) = DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date(value))
    private fun status(value: OrderStatus) = when (value) {
        OrderStatus.CREATED -> "Создана"
        OrderStatus.ASSIGNED -> "Назначена"
        OrderStatus.IN_PROGRESS -> "В работе"
        OrderStatus.COMPLETED -> "Выполнена"
        OrderStatus.AWAITING_PARTS -> "Ожидает материалов"
        OrderStatus.CLOSED -> "Закрыта"
        OrderStatus.CANCELED -> "Отменена"
    }
    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_LONG).show()
    private data class ScreenData(val orders: List<RepairOrder>, val order: RepairOrder?, val photos: List<RepairPhoto>,
        val materials: List<EquipmentMaterial>, val operations: List<RepairOperation>)
}
