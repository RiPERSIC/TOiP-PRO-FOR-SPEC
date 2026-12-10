package com.example.toipapp

import android.content.res.ColorStateList
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.lifecycleScope
import com.google.android.material.button.MaterialButton
import com.google.android.material.card.MaterialCardView
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

class ChatActivity : AppCompatActivity() {
    private val history = mutableListOf<Pair<String, String>>()
    private var proposal: JSONObject? = null
    private var orderId: String? = null
    private lateinit var messages: LinearLayout
    private lateinit var scroll: ScrollView
    private lateinit var input: EditText
    private lateinit var send: MaterialButton
    private var sending = false
    private var saving = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        orderId = intent.getStringExtra("order_id")
        savedInstanceState?.getString("chat_history")?.let { saved ->
            try {
                val items = JSONArray(saved)
                for (i in 0 until items.length()) {
                    val item = items.getJSONObject(i)
                    history.add(item.getString("role") to item.getString("text"))
                }
            } catch (_: Exception) { history.clear() }
        }

        val background = Color.parseColor("#F4F7FB")
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(background) }
        val toolbar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(12), dp(8), dp(16), dp(8)); setBackgroundColor(Color.WHITE)
        }
        toolbar.addView(MaterialButton(this).apply {
            text = "‹"; textSize = 30f; contentDescription = "Назад к заявкам"
            minWidth = dp(48); minimumWidth = dp(48)
            backgroundTintList = ColorStateList.valueOf(Color.TRANSPARENT)
            setTextColor(Color.parseColor("#1E3A5F")); setOnClickListener { finish() }
        }, LinearLayout.LayoutParams(dp(54), dp(54)))
        val title = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        title.addView(TextView(this).apply {
            text = "ИИ помощник"; textSize = 21f; setTextColor(Color.parseColor("#172B4D"))
            typeface = android.graphics.Typeface.DEFAULT_BOLD
        })
        title.addView(TextView(this).apply {
            text = if (orderId == null) "Чат по вопросам ТОиР" else "Можно изменить открытую заявку"
            textSize = 13f; setTextColor(Color.parseColor("#62748A"))
        })
        toolbar.addView(title, LinearLayout.LayoutParams(0, -2, 1f))
        root.addView(toolbar, LinearLayout.LayoutParams(-1, dp(70)))

        messages = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; setPadding(dp(16), dp(18), dp(16), dp(18))
        }
        scroll = ScrollView(this).apply {
            addView(messages); clipToPadding = false; isFillViewport = true
        }
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))

        val composer = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.BOTTOM
            setPadding(dp(12), dp(10), dp(12), dp(10)); setBackgroundColor(Color.WHITE)
        }
        input = EditText(this).apply {
            hint = "Напишите сообщение…"; textSize = 16f; minLines = 1; maxLines = 4
            setPadding(dp(14), dp(10), dp(14), dp(10))
            backgroundTintList = ColorStateList.valueOf(Color.parseColor("#A9B8C9"))
        }
        composer.addView(input, LinearLayout.LayoutParams(0, -2, 1f))
        send = MaterialButton(this).apply {
            text = "➤"; textSize = 20f; contentDescription = "Отправить сообщение"
            cornerRadius = dp(18); backgroundTintList = ColorStateList.valueOf(Color.parseColor("#2563EB"))
            setTextColor(Color.WHITE); setOnClickListener { sendMessage() }
        }
        composer.addView(send, LinearLayout.LayoutParams(dp(62), dp(52)).apply { leftMargin = dp(8) })
        root.addView(composer, LinearLayout.LayoutParams(-1, -2))
        setContentView(root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime())
            view.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, keyboard.bottom))
            insets
        }
        drawMessages()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString("chat_history", JSONArray().apply {
            history.takeLast(40).forEach { (role, value) ->
                put(JSONObject().put("role", role).put("text", value))
            }
        }.toString())
        super.onSaveInstanceState(outState)
    }

    private fun sendMessage() {
        val session = AppSession.current ?: run { finish(); return }
        val question = input.text.toString().trim()
        if (question.isEmpty()) { input.error = "Введите сообщение"; return }
        if (sending) return
        val previous = JSONArray().apply {
            history.filter { it.first == "user" || it.first == "model" }.takeLast(12).forEach { (role, value) ->
                put(JSONObject().put("role", role).put("text", value))
            }
        }
        history.add("user" to question)
        proposal = null
        input.text.clear()
        sending = true; send.isEnabled = false
        drawMessages()
        lifecycleScope.launch {
            try {
                val body = JSONObject().put("mode", "chat").put("question", question).put("history", previous)
                orderId?.let { body.put("orderId", it) }
                val reply = withContext(Dispatchers.IO) {
                    ApiClient.request("POST", "/assistant", body, session = session) as JSONObject
                }
                if (AppSession.current !== session) return@launch
                history.add("model" to reply.getString("answer"))
                proposal = reply.optJSONObject("editProposal")
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) { history.add("error" to (error.message ?: "Помощник недоступен")) }
            finally { sending = false; send.isEnabled = true; drawMessages() }
        }
    }

    private fun drawMessages() {
        messages.removeAllViews()
        if (history.isEmpty()) {
            messages.addView(TextView(this).apply {
                text = "Здравствуйте! Спросите меня о работе системы или откройте заявку и попросите изменить её описание."
                textSize = 17f; setTextColor(Color.parseColor("#51647C"))
                setPadding(dp(8), dp(12), dp(8), dp(12))
            })
        }
        history.forEach { (role, message) ->
            val mine = role == "user"
            val card = MaterialCardView(this).apply {
                radius = dp(18).toFloat(); cardElevation = 0f
                setCardBackgroundColor(Color.parseColor(when (role) {
                    "user" -> "#2563EB"; "error" -> "#FDEBE9"; else -> "#FFFFFF"
                }))
                addView(TextView(this@ChatActivity).apply {
                    text = message; textSize = 16f
                    setTextColor(Color.parseColor(if (mine) "#FFFFFF" else if (role == "error") "#9C2B26" else "#172B4D"))
                    setPadding(dp(14), dp(11), dp(14), dp(11))
                })
            }
            messages.addView(card, LinearLayout.LayoutParams(-2, -2).apply {
                gravity = if (mine) Gravity.END else Gravity.START
                bottomMargin = dp(10)
                marginStart = if (mine) dp(48) else 0
                marginEnd = if (mine) 0 else dp(48)
            })
        }
        proposal?.let { edit ->
            val action = MaterialButton(this).apply {
                text = "Проверить и сохранить описание"
                contentDescription = "Проверить предложение ИИ и сохранить описание заявки"
                cornerRadius = dp(12)
                backgroundTintList = ColorStateList.valueOf(Color.parseColor("#D62465"))
                setTextColor(Color.WHITE)
                setOnClickListener { confirmEdit(edit) }
            }
            messages.addView(action, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(12) })
        }
        if (sending) messages.addView(TextView(this).apply {
            text = "Помощник печатает…"; textSize = 14f
            setTextColor(Color.parseColor("#62748A"))
        })
        scroll.post { scroll.fullScroll(View.FOCUS_DOWN) }
    }

    private fun confirmEdit(edit: JSONObject) {
        if (saving || orderId != edit.optString("orderId")) return
        AlertDialog.Builder(this).setTitle("Изменить описание заявки?")
            .setMessage(edit.optString("description"))
            .setNegativeButton("Отмена", null)
            .setPositiveButton("Сохранить") { _, _ -> saveEdit(edit) }.show()
    }

    private fun saveEdit(edit: JSONObject) {
        val session = AppSession.current ?: return
        saving = true
        lifecycleScope.launch {
            try {
                val id = edit.getString("orderId")
                val body = JSONObject().put("description", edit.getString("description"))
                    .put("expectedDescription", edit.getString("expectedDescription"))
                withContext(Dispatchers.IO) {
                    ApiClient.request("POST", "/work-orders/$id/description", body, session = session)
                    ApiRepairRepository(applicationContext).use { it.order(session, id) }
                }
                proposal = null
                history.add("model" to "Описание заявки сохранено.")
                setResult(RESULT_OK)
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) { history.add("error" to (error.message ?: "Не удалось сохранить заявку")) }
            finally { saving = false; drawMessages() }
        }
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
}
