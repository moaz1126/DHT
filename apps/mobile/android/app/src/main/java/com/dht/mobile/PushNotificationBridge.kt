package com.dht.mobile

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.react.bridge.Callback
import com.lynx.tasm.behavior.LynxContext

class PushNotificationBridge(context: Context) : LynxModule(context) {
    @LynxMethod
    fun requestPermissionAndGetToken(callback: Callback) {
        val activity = (mContext as? LynxContext)?.getContext() as? Activity
        if (activity == null) {
            callback.invoke(null, "Notification permission requires an active Android screen")
            return
        }

        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            synchronized(PushNotificationBridge::class.java) {
                if (pendingCallback != null) {
                    callback.invoke(null, "A notification permission request is already in progress")
                    return
                }
                pendingCallback = callback
                pendingContext = activity.applicationContext
            }
            activity.runOnUiThread {
                activity.requestPermissions(
                    arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                    PERMISSION_REQUEST_CODE
                )
            }
            return
        }

        requestFcmToken(activity, callback)
    }

    @LynxMethod
    fun getInitialNotificationData(callback: Callback) {
        val context = (mContext as? LynxContext)?.getContext()
        if (context == null) {
            callback.invoke(null)
            return
        }
        val prefs = context.getSharedPreferences(MainActivity.PUSH_PREFS, Context.MODE_PRIVATE)
        val payload = prefs.getString(MainActivity.PUSH_INTENT_KEY, null)
        prefs.edit().remove(MainActivity.PUSH_INTENT_KEY).apply()
        callback.invoke(payload)
    }

    companion object {
        private const val PERMISSION_REQUEST_CODE = 3041
        private var pendingCallback: Callback? = null
        private var pendingContext: Context? = null

        fun onPermissionResult(requestCode: Int, grantResults: IntArray, context: Context) {
            if (requestCode != PERMISSION_REQUEST_CODE) return
            val pending = synchronized(PushNotificationBridge::class.java) {
                val result = pendingCallback to (pendingContext ?: context)
                pendingCallback = null
                pendingContext = null
                result
            }
            val callback = pending.first ?: return
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
                requestFcmToken(pending.second, callback)
            } else {
                callback.invoke(null)
            }
        }

        private fun requestFcmToken(context: Context, callback: Callback) {
            if (FirebaseApp.getApps(context).isEmpty()) {
                callback.invoke(null, "Firebase Android configuration is missing")
                return
            }
            FirebaseMessaging.getInstance().token
                .addOnSuccessListener { token -> callback.invoke(token, null) }
                .addOnFailureListener { error ->
                    callback.invoke(null, error.message ?: "Unable to obtain Firebase device token")
                }
        }
    }
}
