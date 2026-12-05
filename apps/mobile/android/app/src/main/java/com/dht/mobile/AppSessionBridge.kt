package com.dht.mobile

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKeys
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.react.bridge.Callback
import com.lynx.tasm.behavior.LynxContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

internal data class AppSession(
    val apiUrl: String,
    val userId: String,
    val token: String
)

internal object AppSessionStore {
    private const val PREFERENCES = "dht_patient_session"

    fun save(context: Context, apiUrl: String, userId: String, token: String) {
        require(apiUrl.startsWith("https://") || apiUrl.startsWith("http://")) {
            "API URL must use HTTP or HTTPS"
        }
        require(userId.isNotBlank() && token.isNotBlank()) {
            "A patient ID and session token are required"
        }
        preferences(context).edit()
            .putString("api_url", apiUrl.trimEnd('/'))
            .putString("user_id", userId)
            .putString("token", token)
            .apply()
    }

    fun read(context: Context): AppSession? {
        val prefs = preferences(context)
        val apiUrl = prefs.getString("api_url", null) ?: return null
        val userId = prefs.getString("user_id", null) ?: return null
        val token = prefs.getString("token", null) ?: return null
        return AppSession(apiUrl, userId, token)
    }

    fun saveApiUrl(context: Context, apiUrl: String): Boolean {
        require(apiUrl.startsWith("https://") || apiUrl.startsWith("http://")) {
            "API URL must use HTTP or HTTPS"
        }
        val prefs = preferences(context)
        if (!prefs.contains("user_id") || !prefs.contains("token")) return false
        prefs.edit().putString("api_url", apiUrl.trimEnd('/')).apply()
        return true
    }

    fun clear(context: Context) {
        preferences(context).edit().clear().apply()
    }

    private fun preferences(context: Context) =
        EncryptedSharedPreferences.create(
            PREFERENCES,
            MasterKeys.getOrCreate(MasterKeys.AES256_GCM_SPEC),
            context,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
}

class AppSessionBridge(context: Context) : LynxModule(context) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    @LynxMethod
    fun loadSession(callback: Callback) {
        withStorage(callback) { context ->
            val session = AppSessionStore.read(context)
            val data = session?.let {
                JSONObject()
                    .put("apiUrl", it.apiUrl)
                    .put("userId", it.userId)
                    .put("token", it.token)
            } ?: JSONObject.NULL
            JSONObject().put("ok", true).put("data", data).toString()
        }
    }

    @LynxMethod
    fun saveSession(apiUrl: String, userId: String, token: String, callback: Callback) {
        withStorage(callback) { context ->
            AppSessionStore.save(context, apiUrl, userId, token)
            success(true)
        }
    }

    @LynxMethod
    fun saveApiUrl(apiUrl: String, callback: Callback) {
        withStorage(callback) { context ->
            success(AppSessionStore.saveApiUrl(context, apiUrl))
        }
    }

    @LynxMethod
    fun clearSession(callback: Callback) {
        withStorage(callback) { context ->
            AppSessionStore.clear(context)
            success(true)
        }
    }

    private fun withStorage(callback: Callback, block: (Context) -> String) {
        val context = (mContext as? LynxContext)?.getContext()?.applicationContext
        if (context == null) {
            callback.invoke(responseError("Android session storage is unavailable"))
            return
        }
        scope.launch {
            try {
                val response = withContext(Dispatchers.IO) { block(context) }
                callback.invoke(response)
            } catch (error: Exception) {
                callback.invoke(responseError(error.message ?: "Android session storage failed"))
            }
        }
    }

    private fun success(data: Any) =
        JSONObject().put("ok", true).put("data", data).toString()

    private fun responseError(message: String) =
        JSONObject().put("ok", false).put("error", message).toString()
}
