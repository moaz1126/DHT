package com.dht.mobile

import android.Manifest
import android.content.Intent
import android.os.Bundle
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.ComponentActivity
import androidx.health.connect.client.PermissionController
import com.lynx.tasm.LynxView
import com.lynx.tasm.LynxViewBuilder
import org.json.JSONObject

class MainActivity : ComponentActivity() {
    private lateinit var lynxView: LynxView
    private val healthConnectPermissionLauncher = registerForActivityResult(
        PermissionController.createRequestPermissionResultContract()
    ) { grantedPermissions ->
        HealthConnectBridge.onPermissionsResult(grantedPermissions)
    }
    private val imagePickerLauncher = registerForActivityResult(
        ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        MediaBridge.onImagePicked(this, uri)
    }
    private val locationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) {
        LocationBridge.onLocationPermissionResult(this)
    }

    fun requestHealthConnectPermissions(permissions: Set<String>) {
        healthConnectPermissionLauncher.launch(permissions)
    }

    fun launchImagePicker() {
        imagePickerLauncher.launch(
            PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
        )
    }

    fun requestLocationPermissions() {
        locationPermissionLauncher.launch(
            arrayOf(
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            )
        )
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        saveNotificationIntent(intent)
        val builder = LynxViewBuilder()
        builder.setTemplateProvider(DhtTemplateProvider(this))
        lynxView = builder.build(this)
        setContentView(lynxView)
        lynxView.renderTemplateUrl("main.lynx.bundle", "")
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        saveNotificationIntent(intent)
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        PushNotificationBridge.onPermissionResult(requestCode, grantResults, this)
    }

    private fun saveNotificationIntent(intent: Intent?) {
        val allowedKeys = listOf("kind", "userId", "eventId", "alertId", "hospitalId", "messageId")
        val extras = intent?.extras ?: return
        val payload = JSONObject()
        allowedKeys.forEach { key ->
            extras.getString(key)?.let { payload.put(key, it) }
        }
        if (payload.length() == 0) return
        getSharedPreferences(PUSH_PREFS, MODE_PRIVATE)
            .edit()
            .putString(PUSH_INTENT_KEY, payload.toString())
            .apply()
    }

    companion object {
        const val PUSH_PREFS = "dht_push"
        const val PUSH_INTENT_KEY = "pending_notification"
    }
}
