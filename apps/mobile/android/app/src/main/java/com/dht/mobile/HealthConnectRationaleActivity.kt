package com.dht.mobile

import android.app.Activity
import android.os.Bundle
import android.view.Gravity
import android.widget.TextView

class HealthConnectRationaleActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val message = """
            DHT reads the health data types you approve from Google Health Connect to update your
            health dashboard and support care features. Automatic sync reads the last 7 days about
            every 6 hours. You can review or revoke access in Android Settings > Health Connect.
            Health data is uploaded to your DHT account and shared with a linked hospital only
            according to your hospital-sharing settings.
        """.trimIndent()
        setContentView(
            TextView(this).apply {
                text = message
                textSize = 18f
                gravity = Gravity.CENTER_VERTICAL
                setPadding(32, 32, 32, 32)
            }
        )
    }
}
