package com.example.toipapp

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.drawable.GradientDrawable
import android.graphics.Typeface
import android.content.res.ColorStateList
import android.media.ExifInterface
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.text.InputFilter
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.PopupMenu
import android.widget.Spinner
import android.widget.ArrayAdapter
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.widget.doAfterTextChanged
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.lifecycleScope
import com.google.android.material.button.MaterialButton
import com.google.android.material.card.MaterialCardView
import com.google.android.material.floatingactionbutton.FloatingActionButton
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.text.DateFormat
import java.util.Date
import java.util.UUID
import org.json.JSONObject
import org.json.JSONArray


class RepairActivity : AppCompatActivity() {
    companion object { private val captureLock = Any() }
    private val chatLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        if (it.resultCode == RESULT_OK) render()
    }
    private lateinit var content: LinearLayout
    private lateinit var root: FrameLayout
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

    private val notificationPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (!granted) toast("Уведомления отключены. Включите их в настройках приложения.")
    }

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
        root = FrameLayout(this).apply { setBackgroundColor(Color.parseColor("#F4F7FB")) }
        val scroll = ScrollView(this).apply { isFillViewport = true }
        content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(72), dp(16), dp(104))
        }
        val centered = LinearLayout(this).apply { gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL }
        centered.addView(content, LinearLayout.LayoutParams(
            minOf(resources.displayMetrics.widthPixels, dp(880)), ViewGroup.LayoutParams.WRAP_CONTENT))
        scroll.addView(centered)
        root.addView(scroll, FrameLayout.LayoutParams(-1, -1))
        val menuButton = ImageButton(this).apply {
            contentDescription = "Открыть меню"
            setImageResource(R.drawable.ic_menu)
            imageTintList = ColorStateList.valueOf(Color.WHITE)
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#2563EB")); cornerRadius = dp(16).toFloat()
            }
            elevation = dp(3).toFloat()
        }
        root.addView(menuButton, FrameLayout.LayoutParams(dp(56), dp(56), Gravity.TOP or Gravity.END).apply {
            topMargin = dp(12); rightMargin = dp(16)
        })
        menuButton.setOnClickListener { showMenu(menuButton) }
        val chatButton = FloatingActionButton(this).apply {
            contentDescription = "Открыть чат с ИИ помощником"
            backgroundTintList = ColorStateList.valueOf(Color.parseColor("#D62465"))
            imageTintList = ColorStateList.valueOf(Color.WHITE)
            setImageResource(R.drawable.ic_chat_bot)
            setOnClickListener {
                chatLauncher.launch(Intent(this@RepairActivity, ChatActivity::class.java).apply {
                    selectedId?.let { putExtra("order_id", it) }
                })
            }
        }
        root.addView(chatButton, FrameLayout.LayoutParams(dp(56), dp(56), Gravity.BOTTOM or Gravity.END).apply {
            bottomMargin = dp(20); rightMargin = dp(20)
        })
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
        maybeRequestNotifications()
        render()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val orderId = intent.getStringExtra("order_id") ?: return
        selectedId = orderId
        queueVisible = false
        render()
    }

    /** Android 13+ requires an explicit permission; ask once and keep a manual entry point. */
    private fun maybeRequestNotifications() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || NotificationCenter.enabled(this)) return
        val prefs = getSharedPreferences("notification_prefs", MODE_PRIVATE)
        if (prefs.getBoolean("asked", false)) return
        prefs.edit().putBoolean("asked", true).apply()
        notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    private fun requestNotifications() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            if (shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)) {
                notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
            } else {
                openNotificationSettings()
            }
        } else {
            openNotificationSettings()
        }
    }

    private fun openNotificationSettings() {
        try {
            startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
        } catch (_: Exception) {
            toast("Откройте настройки приложения и включите уведомления")
        }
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

    private fun showMenu(anchor: View) {
        val menu = PopupMenu(this, anchor)
        if (selectedId != null || queueVisible) menu.menu.add(0, 1, 0, "К списку заявок")
        menu.menu.add(0, 2, 1, "Уведомления")
        menu.menu.add(0, 3, 2, "Очередь изменений")
        menu.menu.add(0, 4, 3, "Синхронизировать")
        if (!NotificationCenter.enabled(this)) menu.menu.add(0, 5, 4, "Разрешить уведомления")
        menu.menu.add(0, 6, 5, "Выйти")
        menu.setOnMenuItemClickListener { item ->
            when (item.itemId) {
                1 -> { selectedId = null; queueVisible = false; render() }
                2 -> serverNotifications()
                3 -> { selectedId = null; queueVisible = true; render() }
                4 -> mutate { repo, current -> repo.sync(current) }
                5 -> requestNotifications()
                6 -> {
                    AppSession.logout(applicationContext)
                    CrewSync.cancel(applicationContext)
                    getSharedPreferences("report_drafts", MODE_PRIVATE).edit().clear().apply()
                    NotificationManagerCompat.from(this).cancelAll()
                    selectedId = null; queueVisible = false
                    login()
                }
            }
            true
        }
        menu.show()
    }

    private fun render() {
        val user = session ?: run { login(); return }
        if (busy) { refreshRequested = true; return }
        refreshRequested = false
        busy = true
        content.removeAllViews()
        heading("ТОиР-Проф")
        val loading = text("Чтение локальных данных…")
        val orderId = selectedId
        val showQueue = queueVisible
        lifecycleScope.launch {
            try {
                val data = withContext(Dispatchers.IO) {
                    ApiRepairRepository(applicationContext).use { repo ->
                        val accessible = orderId?.let { repo.order(user, it) }
                        val loaded = ScreenData(repo.orders(user), accessible,
                            accessible?.let { repo.photos(user, it.id) }.orEmpty(),
                            accessible?.let { repo.materials(user, it.id) }.orEmpty(), repo.operations(user))
                        NotificationCenter.observe(applicationContext, user, loaded.orders)
                        loaded
                    }
                }
                content.removeView(loading)
                when {
                    showQueue -> queue(data.operations, user, data.orders)
                    orderId != null -> detail(data, user)
                    else -> orders(data.orders, data.operations, user)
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

    private fun orders(orders: List<RepairOrder>, operations: List<RepairOperation>, user: CrewSession) {
        heading(if (user.apiRole == "brigade_member") "Заявки моей бригады" else "Заявки")
        if (canAssign(user)) button("+ Создать заявку") { createOrderDialog(user) }
        val waiting = operations.count { it.state != QueueState.SYNCED }
        if (waiting > 0) text("Ожидают синхронизации: $waiting")
        if (orders.isEmpty()) {
            text("Вашей бригаде пока не назначены заявки.")
        }
        orders.forEach { order ->
            card {
                text("${order.number} · ${order.equipment}", 20)
                text("${status(order.status)} · ${order.priority}")
                text("Срок: ${date(order.deadline)}")
                text(order.description)
                if (order.status == OrderStatus.CREATED && canAssign(user))
                    button("Отправить бригаде") { assignDialog(user, order) }
                if (order.status == OrderStatus.ASSIGNED && canStart(user))
                    button("Взять в работу") { startOrder(order) }
                if (order.status == OrderStatus.IN_PROGRESS)
                    button("Завершить с отчётом") { selectedId = order.id; openReport(order) }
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
        text("Начало, завершение, списание материалов и фото доступны всем участникам назначенной бригады.")
        if (order.status == OrderStatus.CREATED && canAssign(user))
            button("Отправить бригаде") { assignDialog(user, order) }
        if (order.status == OrderStatus.ASSIGNED && canStart(user))
            button("Взять в работу") { startOrder(order) }
        if (order.status == OrderStatus.IN_PROGRESS) {
            button("Завершить с отчётом") { openReport(order) }
            button("Ожидает материалов") { awaitPartsDialog(order) }
        }
        if (order.status == OrderStatus.AWAITING_PARTS) button("Возобновить работу") {
            mutate { repo, current -> repo.resume(current, order.id) }
        }
        if (order.status == OrderStatus.COMPLETED) text("Работа выполнена. Проверка и закрытие заявки — у мастера цеха.")
        val pending = data.operations.filter { it.orderId == order.id && it.state != QueueState.SYNCED }
        if (pending.isNotEmpty()) {
            text("Не отправлено на сервер: ${pending.size}. Пока синхронизация не завершена, мастер не увидит результат и фото.")
            pending.forEach { op -> text("${op.label}: ${op.message ?: if (op.state == QueueState.CONFLICT) "Требуется сверка" else "ожидает отправки"}", 15) }
            button("Повторить отправку на сервер") { mutate { repo, current -> repo.sync(current) } }
        }

        heading("Фото до и после ремонта")
        button("Добавить фото до ремонта") { takePhoto(order, PhotoKind.BEFORE) }
        button("Добавить фото после ремонта") { takePhoto(order, PhotoKind.AFTER) }
        if (data.photos.isEmpty()) text("Прикреплённых фотографий пока нет.")
        data.photos.forEach { photo ->
            val operation = data.operations.firstOrNull { it.id == photo.id }
            val sent = operation == null || operation.state == QueueState.SYNCED
            button("${if (photo.kind == PhotoKind.BEFORE) "До ремонта" else "После ремонта"} · ${if (sent) "на сервере" else "ожидает отправки"} · ${date(photo.createdAt)}") { showPhoto(photo) }
        }

        heading("Материалы оборудования")
        text("Сохранённые материалы доступны без сети. Остатки склада списываются при завершении работ.")
        data.materials.forEach { material -> button(material.title) { showMaterial(material) } }
        if (data.materials.isEmpty()) text("Сохранённых материалов в кеше нет.")

        if (restoreReport && order.status == OrderStatus.IN_PROGRESS) {
            restoreReport = false
            openReport(order)
        }
    }

    private fun queue(operations: List<RepairOperation>, user: CrewSession, orders: List<RepairOrder>) {
        heading("Локальная очередь")
        text("Изменения и вложения сохраняются на устройстве и отправляются при синхронизации.")
        button("Синхронизировать изменения") { mutate { repo, current -> repo.sync(current) } }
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
                if (op.state == QueueState.CONFLICT) {
                    op.message?.let { text(it) }
                    text("Операция сохранена. Автоматическая отправка приостановлена до устранения причины.")
                }
            }
        }
    }

    private fun canAssign(user: CrewSession) = user.apiRole in setOf("admin", "engineer", "master")
    private fun canStart(user: CrewSession) = user.apiRole in setOf("admin", "master", "brigade_member")

    private fun startOrder(order: RepairOrder) {
        AlertDialog.Builder(this).setTitle("Взять заявку в работу?")
            .setMessage("${order.number} · ${order.equipment}\nНачало работ будет сохранено и отправлено на сервер при синхронизации.")
            .setNegativeButton("Отмена", null)
            .setPositiveButton("Взять в работу") { _, _ -> mutate { repo, current -> repo.start(current, order.id) } }
            .show()
    }

    private fun assignDialog(user: CrewSession, order: RepairOrder) {
        lifecycleScope.launch {
            try {
                val brigades = withContext(Dispatchers.IO) {
                    ApiClient.request("GET", "/brigades", session = user) as JSONArray
                }
                val choices = (0 until brigades.length()).map { brigades.getJSONObject(it) }
                    .filter { it.optBoolean("isActive", true) }
                if (choices.isEmpty()) { toast("Доступных бригад нет"); return@launch }
                val labels = choices.map { "${it.optString("name", it.optString("code"))} · ${it.optString("code")}" }
                AlertDialog.Builder(this@RepairActivity).setTitle("Отправить ${order.number} бригаде")
                    .setItems(labels.toTypedArray()) { _, index ->
                        val brigadeId = choices[index].getString("id")
                        mutate { repo, current ->
                            ApiClient.request("POST", "/work-orders/${order.id}/assign",
                                JSONObject().put("brigadeId", brigadeId), session = current)
                            repo.order(current, order.id)
                        }
                    }.setNegativeButton("Отмена", null).show()
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) { if (!expiredSession(error)) toast(error.message ?: "Не удалось загрузить бригады") }
        }
    }

    private fun createOrderDialog(user: CrewSession) {
        lifecycleScope.launch {
            try {
                val page = withContext(Dispatchers.IO) {
                    ApiClient.request("GET", "/equipment?status=active&pageSize=200", session = user) as JSONObject
                }
                val equipment = page.getJSONArray("items")
                val choices = (0 until equipment.length()).map { equipment.getJSONObject(it) }
                if (choices.isEmpty()) { toast("Нет доступного оборудования для новой заявки"); return@launch }
                var chosen = choices.first()
                val wrapper = LinearLayout(this@RepairActivity).apply {
                    orientation = LinearLayout.VERTICAL
                    setPadding(dp(20), dp(8), dp(20), dp(4))
                }
                val equipmentButton = dialogButton("Оборудование: ${chosen.optString("name")}") { }
                equipmentButton.setOnClickListener {
                    AlertDialog.Builder(this@RepairActivity).setTitle("Выберите оборудование")
                        .setItems(choices.map { it.optString("name", it.optString("id")) }.toTypedArray()) { _, index ->
                            chosen = choices[index]
                            equipmentButton.text = "Оборудование: ${chosen.optString("name")}"
                        }.show()
                }
                wrapper.addView(equipmentButton)
                wrapper.addView(dialogLabel("Описание работ"))
                val description = EditText(this@RepairActivity).apply {
                    hint = "Что требуется сделать"
                    minLines = 3; maxLines = 6
                    inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
                    filters = arrayOf(InputFilter.LengthFilter(500))
                }
                wrapper.addView(description)
                wrapper.addView(dialogLabel("Приоритет"))
                val priorities = listOf("Низкий", "Средний", "Высокий", "Критический")
                val priority = Spinner(this@RepairActivity).apply {
                    adapter = ArrayAdapter(this@RepairActivity, android.R.layout.simple_spinner_dropdown_item, priorities)
                    setSelection(1)
                }
                wrapper.addView(priority)
                val operationId = UUID.randomUUID().toString()
                val dialog = AlertDialog.Builder(this@RepairActivity).setTitle("Новая заявка")
                    .setView(wrapper).setNegativeButton("Отмена", null)
                    .setPositiveButton("Создать", null).create()
                dialog.setOnShowListener {
                    val submit = dialog.getButton(AlertDialog.BUTTON_POSITIVE)
                    submit.setOnClickListener {
                        val value = description.text.toString().trim()
                        if (value.isEmpty()) { description.error = "Опишите заявку"; return@setOnClickListener }
                        submit.isEnabled = false
                        lifecycleScope.launch {
                            try {
                                val body = JSONObject().put("equipmentId", chosen.getString("id"))
                                    .put("type", "current")
                                    .put("priority", listOf("low", "medium", "high", "critical")[priority.selectedItemPosition])
                                    .put("description", value)
                                val created = withContext(Dispatchers.IO) {
                                    ApiClient.request("POST", "/work-orders", body, key = operationId, session = user) as JSONObject
                                }
                                dialog.dismiss()
                                selectedId = created.getString("id")
                                toast("Заявка создана. Отправьте её бригаде.")
                                render()
                            } catch (cancelled: CancellationException) { throw cancelled }
                            catch (error: Exception) { if (!expiredSession(error)) toast(error.message ?: "Не удалось создать заявку") }
                            finally { submit.isEnabled = true }
                        }
                    }
                }
                dialog.show()
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) { if (!expiredSession(error)) toast(error.message ?: "Не удалось загрузить оборудование") }
        }
    }

    private fun awaitPartsDialog(order: RepairOrder) {
        val reason = EditText(this).apply {
            hint = "Что требуется со склада"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            minLines = 2; maxLines = 4
        }
        val wrapper = LinearLayout(this).apply { setPadding(dp(20), dp(4), dp(20), 0); addView(reason, LinearLayout.LayoutParams(-1, -2)) }
        val dialog = AlertDialog.Builder(this).setTitle("Ожидание материалов")
            .setView(wrapper).setNegativeButton("Отмена", null).setPositiveButton("Приостановить", null).create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val value = reason.text.toString().trim()
                if (value.isEmpty() || value.length > 1000) {
                    reason.error = "Укажите причину от 1 до 1000 символов"
                } else {
                    dialog.dismiss()
                    mutate { repo, current -> repo.awaitParts(current, order.id, value) }
                }
            }
        }
        dialog.show()
    }

    /** Loads current warehouse balances before opening the completion form; cached data works offline. */
    private fun openReport(order: RepairOrder) {
        if (busy) return
        val user = session ?: run { login(); return }
        busy = true
        restoreReport = true
        lifecycleScope.launch {
            var stock: List<StockMaterial> = emptyList()
            var stockError: String? = null
            try {
                stock = withContext(Dispatchers.IO) {
                    ApiRepairRepository(applicationContext).use { it.stock(user) }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (expiredSession(error)) return@launch
                stockError = error.message ?: "Складские остатки недоступны"
            } finally {
                busy = false
            }
            if (!isFinishing && !isDestroyed) reportDialog(order, stock, stockError)
        }
    }

    private fun reportDialog(order: RepairOrder, stock: List<StockMaterial>, stockError: String?) {
        val prefs = getSharedPreferences("report_drafts", MODE_PRIVATE)
        val report = EditText(this).apply {
            hint = "Что выполнено и каков результат"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            minLines = 3; maxLines = 8
            setText(prefs.getString(order.id, ""))
            doAfterTextChanged { prefs.edit().putString(order.id, it.toString()).apply() }
        }
        val wrapper = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(4), dp(20), 0)
        }
        wrapper.addView(dialogLabel("Отчёт о работах"))
        wrapper.addView(report, LinearLayout.LayoutParams(-1, -2))
        wrapper.addView(dialogButton("ИИ: переоформить черновик") {
            val draft = report.text.toString().trim()
            if (draft.isBlank()) { report.error = "Сначала введите черновик"; return@dialogButton }
            askAssistant("rewrite_report", order.id, draft, null) { answer ->
                AlertDialog.Builder(this).setTitle("Предложение ИИ")
                    .setMessage(answer)
                    .setNegativeButton("Оставить мой текст", null)
                    .setPositiveButton("Вставить в черновик") { _, _ -> report.setText(answer) }
                    .show()
            }
        })

        val picks = mutableListOf<MaterialPick>()
        if (stock.isEmpty()) {
            wrapper.addView(dialogLabel(stockError ?: "Складские остатки недоступны. Завершите работу без списания материалов."))
        } else {
            wrapper.addView(dialogLabel("Списание материалов"))
            wrapper.addView(dialogLabel("Можно добавить несколько строк. Количество проверяется по остатку, сервер проверяет повторно."))
            val pickedLabel = dialogLabel("Материал не выбран")
            val quantity = EditText(this).apply {
                hint = "Количество"
                inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
                isEnabled = false
            }
            val picksBox = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
            var selected: StockMaterial? = null

            fun renderPicks() {
                picksBox.removeAllViews()
                picks.forEachIndexed { index, pick ->
                    val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
                    row.addView(TextView(this).apply {
                        text = "${pick.name}: ${MaterialRules.display(pick.quantity)} ${pick.unit}"
                        textSize = 16f
                    }, LinearLayout.LayoutParams(0, -2, 1f))
                    row.addView(dialogButton("Убрать") {
                        picks.removeAt(index)
                        renderPicks()
                    }, LinearLayout.LayoutParams(-2, -2))
                    picksBox.addView(row)
                }
            }

            wrapper.addView(pickedLabel)
            wrapper.addView(dialogButton("Выбрать материал") {
                val labels = stock.map { "${it.name} · остаток ${MaterialRules.display(it.quantity)} ${it.unit}" }
                AlertDialog.Builder(this).setTitle("Материал со склада")
                    .setItems(labels.toTypedArray()) { _, index ->
                        selected = stock[index]
                        pickedLabel.text = "Выбрано: ${stock[index].name} (${stock[index].unit})"
                        quantity.isEnabled = true
                    }
                    .setNegativeButton("Отмена", null).show()
            })
            wrapper.addView(quantity, LinearLayout.LayoutParams(-1, -2))
            wrapper.addView(dialogButton("Добавить материал") {
                val material = selected
                if (material == null) {
                    toast("Сначала выберите материал")
                } else {
                    val value = MaterialRules.parseQuantity(quantity.text.toString())
                    if (value == null) {
                        quantity.error = "Введите количество больше нуля (до 3 знаков после запятой)"
                    } else {
                        try {
                            val updated = MaterialRules.add(picks, material, value)
                            picks.clear(); picks.addAll(updated)
                            quantity.text.clear(); quantity.error = null
                            renderPicks()
                        } catch (error: IllegalArgumentException) {
                            quantity.error = error.message
                        }
                    }
                }
            })
            wrapper.addView(picksBox)
        }

        val scroll = ScrollView(this).apply { addView(wrapper) }
        val dialog = AlertDialog.Builder(this).setTitle("Завершение работ")
            .setView(scroll).setNegativeButton("Отмена", null).setPositiveButton("Завершить", null).create()
        activeReportDialog = dialog
        dialog.setOnDismissListener {
            activeReportDialog = null
            restoreReport = false
        }
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val text = report.text.toString().trim()
                val validated = if (picks.isEmpty() || stock.isEmpty()) picks.toList() else try {
                    MaterialRules.validate(picks, stock)
                } catch (error: IllegalArgumentException) {
                    toast(error.message ?: "Проверьте количество материалов")
                    return@setOnClickListener
                }
                if (text.isEmpty() || text.length > 5000) {
                    report.error = "Введите отчёт от 1 до 5000 символов"
                } else {
                    prefs.edit().remove(order.id).apply()
                    dialog.dismiss()
                    mutate { repo, current -> repo.complete(current, order.id, text, validated) }
                }
            }
        }
        dialog.show()
    }

    private fun askAssistant(mode: String, orderId: String?, draft: String?, question: String?, onAnswer: (String) -> Unit) {
        val user = session ?: run { login(); return }
        lifecycleScope.launch {
            try {
                val body = JSONObject().put("mode", mode)
                if (orderId != null) body.put("orderId", orderId)
                if (draft != null) body.put("draft", draft)
                if (question != null) body.put("question", question)
                val answer = withContext(Dispatchers.IO) {
                    (ApiClient.request("POST", "/assistant", body, session = user) as JSONObject).getString("answer")
                }
                if (!isFinishing && !isDestroyed && session === user) onAnswer(answer)
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) { toast(error.message ?: "Помощник недоступен") }
        }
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
                        val webp = prepareWebp(path)
                        ApiRepairRepository(applicationContext).use { it.addPhoto(user, orderId, webp, kind) }
                        clearCapture(webp)
                        if (webp != path) File(path).delete()
                    }
                }
                toast("Фото сохранено на устройстве")
            } catch (cancelled: CancellationException) {
                // A committed transaction must never lose its file when this Activity is destroyed.
                throw cancelled
            } catch (error: Exception) {
                pendingPhotoPath = getSharedPreferences("pending_capture", MODE_PRIVATE).getString("path", path)
                pendingPhotoOrder = orderId; pendingPhotoKind = kind
                if (expiredSession(error)) return@launch
                toast("${error.message ?: "Не удалось сохранить фото"}. Снимок оставлен для восстановления после повторного входа.")
            } finally {
                savingPhoto = false
                if (!isFinishing && !isDestroyed) render()
            }
        }
    }

    private fun prepareWebp(path: String): String {
        val source = File(path)
        if (source.extension.equals("webp", ignoreCase = true)) return path
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(path, bounds)
        require(bounds.outWidth > 0 && bounds.outHeight > 0) { "Фото повреждено" }
        val options = BitmapFactory.Options().apply {
            var sample = 1
            while (bounds.outWidth / sample > 1600 || bounds.outHeight / sample > 1600) sample *= 2
            inSampleSize = sample
        }
        val decoded = BitmapFactory.decodeFile(path, options) ?: error("Не удалось прочитать фото")
        val angle = when (ExifInterface(path).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
            else -> 0f
        }
        val bitmap = if (angle == 0f) decoded else Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height,
            Matrix().apply { postRotate(angle) }, true).also { decoded.recycle() }
        val target = File(source.parentFile, "${source.nameWithoutExtension}.webp")
        val temp = File(source.parentFile, "${source.nameWithoutExtension}.webp.part")
        try {
            val format = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) Bitmap.CompressFormat.WEBP_LOSSY else Bitmap.CompressFormat.WEBP
            for (quality in listOf(82, 70, 55)) {
                temp.outputStream().use { require(bitmap.compress(format, quality, it)) { "Не удалось сжать фото" } }
                if (temp.length() <= 5L * 1024 * 1024) break
            }
            require(temp.length() > 0 && temp.length() <= 5L * 1024 * 1024) { "Не удалось сжать фото до 5 МБ" }
            if (target.exists()) target.delete()
            check(temp.renameTo(target)) { "Не удалось сохранить сжатое фото" }
            val capture = getSharedPreferences("pending_capture", MODE_PRIVATE)
            check(capture.edit().putString("path", target.absolutePath).commit()) { "Не удалось сохранить снимок" }
            return target.absolutePath
        } finally { bitmap.recycle(); temp.delete() }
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
        typeface = Typeface.create("sans-serif", Typeface.BOLD)
        setTextColor(Color.parseColor("#172B4D"))
    }
    private fun text(label: String, size: Int = 18): TextView = TextView(this).apply {
        text = label; textSize = size.toFloat()
        setTextColor(Color.parseColor("#53657A"))
        setPadding(0, dp(6), 0, dp(6))
        content.addView(this, LinearLayout.LayoutParams(-1, -2))
    }
    private fun button(label: String, click: () -> Unit) = MaterialButton(this).apply {
        text = label; isAllCaps = false; minHeight = dp(52); maxLines = 5
        cornerRadius = dp(12)
        backgroundTintList = ColorStateList.valueOf(Color.parseColor("#2563EB"))
        setTextColor(Color.WHITE)
        if (label == "Выйти" || label == "К списку заявок") {
            backgroundTintList = ColorStateList.valueOf(Color.parseColor("#E7EFFA"))
            setTextColor(Color.parseColor("#1E3A5F"))
        }
        content.addView(this, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(4) })
        setOnClickListener { if (!busy) click() }
    }
    private fun dialogButton(label: String, click: () -> Unit) = MaterialButton(this).apply {
        text = label; isAllCaps = false; minHeight = dp(44); maxLines = 2
        cornerRadius = dp(12)
        backgroundTintList = ColorStateList.valueOf(Color.parseColor("#E7EFFA"))
        setTextColor(Color.parseColor("#1E3A5F"))
        setOnClickListener { click() }
    }
    private fun dialogLabel(label: String) = TextView(this).apply {
        text = label; textSize = 15f
        setTextColor(Color.parseColor("#575146"))
        setPadding(0, dp(10), 0, dp(2))
    }
    private fun card(body: () -> Unit) {
        val parent = content
        val inner = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(16), dp(12), dp(16), dp(12)) }
        val card = MaterialCardView(this).apply {
            radius = dp(18).toFloat(); cardElevation = dp(2).toFloat()
            setCardBackgroundColor(Color.WHITE)
            strokeColor = Color.parseColor("#E1E9F3"); strokeWidth = dp(1)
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
