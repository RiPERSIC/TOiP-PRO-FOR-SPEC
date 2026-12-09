package com.example.toipapp

import android.content.Intent
import android.os.Bundle
import android.text.InputType
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Toast
import android.view.View
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isVisible
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : AppCompatActivity() {
    private lateinit var endpointField: EditText
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(); setContentView(R.layout.activity_main)
        if (AppSession.current != null) { openRepairs(); return }
        val login=findViewById<EditText>(R.id.user_login)
        val password=findViewById<EditText>(R.id.user_passwords)
        val remember=findViewById<CheckBox>(R.id.user_remember)
        val submit=findViewById<Button>(R.id.button_login)
        findViewById<View>(R.id.user_email).isVisible=false
        findViewById<View>(R.id.button_switch_mode).isVisible=false
        login.hint="Электронная почта"
        login.inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
        val preferences=getSharedPreferences("login_preferences",MODE_PRIVATE)
        login.setText(preferences.getString("remembered_login",null))
        remember.isChecked=login.text.isNotBlank()
        val endpoint=EditText(this).apply {
            id=View.generateViewId(); hint="Адрес сервера API"
            inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            textSize=16f; minHeight=(56*resources.displayMetrics.density).toInt()
            setText(savedInstanceState?.getString("api_url") ?: getSharedPreferences("api_settings",MODE_PRIVATE).getString("base_url","http://10.0.2.2:5188/api/v1"))
            contentDescription="Адрес сервера API"
        }
        endpointField=endpoint
        val panel=(findViewById<ScrollView>(R.id.main).getChildAt(0) as LinearLayout)
        panel.addView(endpoint,panel.indexOfChild(login),LinearLayout.LayoutParams(-1,-2))
        if (BackgroundAuth.exists(this)) {
            val offline = Button(this).apply { text = "Войти без API (сохранённые данные)" }
            panel.addView(offline, panel.indexOfChild(submit) + 1, LinearLayout.LayoutParams(-1,-2))
            offline.setOnClickListener {
                val saved = BackgroundAuth.load(applicationContext)
                if (saved == null || saved.session.serverUrl != endpoint.text.toString().trim().trimEnd('/')) {
                    Toast.makeText(this, "Выберите адрес сервера сохранённой учётной записи", Toast.LENGTH_LONG).show()
                    return@setOnClickListener
                }
                AppSession.loginOffline(applicationContext)
                openRepairs()
            }
        }
        submit.setOnClickListener {
            val email=login.text.toString().trim()
            val pass=password.text.toString()
            if(email.isBlank()) { login.error="Введите электронную почту"; return@setOnClickListener }
            if(pass.isBlank()) { password.error="Введите пароль"; return@setOnClickListener }
            submit.isEnabled=false; endpoint.isEnabled=false
            lifecycleScope.launch {
                try {
                    val address=endpoint.text.toString()
                    withContext(Dispatchers.IO) { AppSession.login(applicationContext,address,email,pass) }
                    CrewSync.schedule(applicationContext)
                    preferences.edit().putString("remembered_login",email.takeIf { remember.isChecked }).apply()
                    password.text.clear(); openRepairs()
                } catch(cancelled: CancellationException) { throw cancelled }
                catch(error: Exception) { Toast.makeText(this@MainActivity,error.message ?: "Не удалось соединиться с сервером",Toast.LENGTH_LONG).show() }
                finally { submit.isEnabled=true; endpoint.isEnabled=true }
            }
        }
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.main)) { view,insets ->
            val bars=insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            view.setPadding(bars.left,bars.top,bars.right,bars.bottom); insets
        }
    }
    override fun onSaveInstanceState(outState: Bundle) {
        if(::endpointField.isInitialized) outState.putString("api_url",endpointField.text.toString())
        super.onSaveInstanceState(outState)
    }
    private fun openRepairs() {
        startActivity(Intent(this,RepairActivity::class.java).putExtra("order_id",intent.getStringExtra("order_id")))
        finish()
    }
}
