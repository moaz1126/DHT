package com.dht.mobile

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import com.lynx.service.http.LynxHttpService
import com.lynx.xelement.XElementBehaviors
import com.lynx.tasm.LynxEnv
import com.lynx.tasm.service.LynxServiceCenter

class DhtApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        LynxServiceCenter.inst().registerService(LynxHttpService)
        LynxEnv.inst().init(this, null, null, XElementBehaviors())
        LynxEnv.inst().registerModule("PushNotificationBridge", PushNotificationBridge::class.java)
        LynxEnv.inst().registerModule("HealthConnectBridge", HealthConnectBridge::class.java)
        LynxEnv.inst().registerModule("AppSessionBridge", AppSessionBridge::class.java)
        LynxEnv.inst().registerModule("MediaBridge", MediaBridge::class.java)
        LynxEnv.inst().registerModule("LocationBridge", LocationBridge::class.java)
        createNotificationChannels()
    }

    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(
                "dht_safety",
                "Safety check-ins",
                NotificationManager.IMPORTANCE_HIGH
            )
        )
        manager.createNotificationChannel(
            NotificationChannel(
                "dht_care",
                "Care team messages",
                NotificationManager.IMPORTANCE_DEFAULT
            )
        )
    }
}
