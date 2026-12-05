package com.dht.mobile

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKeys

internal data class HealthConnectCredentials(
    val apiUrl: String,
    val userId: String,
    val token: String
)

internal object HealthConnectCredentialStore {
    private const val PREFERENCES = "health_connect_background"

    fun save(context: Context, apiUrl: String, userId: String, token: String) {
        require(apiUrl.startsWith("https://") || apiUrl.startsWith("http://")) {
            "Health API URL must use HTTP or HTTPS"
        }
        require(userId.isNotBlank() && token.isNotBlank()) {
            "Health Connect background sync requires an active patient session"
        }
        preferences(context).edit()
            .putString("api_url", apiUrl.trimEnd('/'))
            .putString("user_id", userId)
            .putString("token", token)
            .apply()
    }

    fun read(context: Context): HealthConnectCredentials? {
        val prefs = preferences(context)
        val apiUrl = prefs.getString("api_url", null) ?: return null
        val userId = prefs.getString("user_id", null) ?: return null
        val token = prefs.getString("token", null) ?: return null
        return HealthConnectCredentials(apiUrl, userId, token)
    }

    fun updateToken(context: Context, token: String) {
        preferences(context).edit().putString("token", token).apply()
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
