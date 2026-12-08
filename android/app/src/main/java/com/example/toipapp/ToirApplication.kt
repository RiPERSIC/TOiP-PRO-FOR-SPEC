package com.example.toipapp

import android.app.Application

class ToirApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        AppSession.attach(this)
        NotificationCenter.createChannel(this)
        runCatching { CrewSync.schedule(this) }
    }
}
