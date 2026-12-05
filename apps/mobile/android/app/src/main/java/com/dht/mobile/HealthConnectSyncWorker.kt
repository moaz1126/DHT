package com.dht.mobile

import android.content.Context
import android.util.Log
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

class HealthConnectSyncWorker(
    context: Context,
    params: WorkerParameters
) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val credentials = try {
            HealthConnectCredentialStore.read(applicationContext)
        } catch (error: Exception) {
            Log.e(TAG, "Unable to read encrypted Health Connect credentials", error)
            return@withContext Result.failure()
        } ?: return@withContext Result.failure()

        try {
            val client = HealthConnectRepository.client(applicationContext)
            val granted = client.permissionController.getGrantedPermissions()
            if (!granted.contains(HealthConnectRepository.BACKGROUND_PERMISSION)) {
                Log.w(TAG, "Background Health Connect permission is no longer granted")
                return@withContext Result.failure()
            }
            val refreshedToken = refreshToken(credentials)
            HealthConnectCredentialStore.updateToken(applicationContext, refreshedToken)
            val payload = HealthConnectRepository.readLastSevenDays(applicationContext)
            postPayload(credentials.copy(token = refreshedToken), payload.toString())
        } catch (error: IOException) {
            Log.w(TAG, "Health Connect background sync will retry after network error", error)
            Result.retry()
        } catch (error: IllegalStateException) {
            Log.w(TAG, "Health Connect background sync needs the patient to reconnect", error)
            Result.failure()
        } catch (error: Exception) {
            Log.e(TAG, "Health Connect background sync failed", error)
            Result.failure()
        }
    }

    private fun refreshToken(credentials: HealthConnectCredentials): String {
        val endpoint = URL("${credentials.apiUrl}/api/auth/refresh")
        val connection = endpoint.openConnection() as HttpURLConnection
        try {
            connection.requestMethod = "POST"
            connection.connectTimeout = 15_000
            connection.readTimeout = 15_000
            connection.setRequestProperty("Authorization", "Bearer ${credentials.token}")
            val status = connection.responseCode
            if (status >= 500) throw IOException("Auth refresh returned HTTP $status")
            if (status !in 200..299) {
                throw IllegalStateException("Patient session expired; open the app and sign in again")
            }
            val response = connection.inputStream.bufferedReader().use { it.readText() }
            return JSONObject(response).getString("token")
        } finally {
            connection.disconnect()
        }
    }

    private fun postPayload(credentials: HealthConnectCredentials, payload: String): Result {
        val endpoint = URL(
            "${credentials.apiUrl}/api/health-data/${java.net.URLEncoder.encode(credentials.userId, Charsets.UTF_8.name())}/sync-health-connect"
        )
        val connection = endpoint.openConnection() as HttpURLConnection
        try {
            connection.requestMethod = "POST"
            connection.connectTimeout = 15_000
            connection.readTimeout = 30_000
            connection.doOutput = true
            connection.setRequestProperty("Authorization", "Bearer ${credentials.token}")
            connection.setRequestProperty("Content-Type", "application/json")
            connection.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
            val status = connection.responseCode
            if (status in 200..299) return Result.success()
            if (status >= 500) return Result.retry()
            Log.w(TAG, "Health Connect background sync rejected with HTTP $status")
            return Result.failure()
        } finally {
            connection.disconnect()
        }
    }

    companion object {
        private const val TAG = "DhtHealthConnect"
        private const val WORK_NAME = "dht-health-connect-sync"

        fun schedule(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = PeriodicWorkRequestBuilder<HealthConnectSyncWorker>(
                6,
                TimeUnit.HOURS
            )
                .setConstraints(constraints)
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                WORK_NAME,
                ExistingPeriodicWorkPolicy.UPDATE,
                request
            )
        }

        fun cancel(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME)
        }
    }
}
