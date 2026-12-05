package com.dht.mobile

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.react.bridge.Callback
import com.lynx.tasm.behavior.LynxContext
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicInteger

class LocationBridge(context: Context) : LynxModule(context) {
    @LynxMethod
    fun getCurrentLocation(callback: Callback) {
        val activity = (mContext as? LynxContext)?.getContext() as? MainActivity
        if (activity == null) {
            callback.invoke(responseError("Location requires an active Android screen"))
            return
        }

        synchronized(LocationBridge::class.java) {
            if (pendingCallback != null) {
                callback.invoke(responseError("A location request is already in progress"))
                return
            }
            pendingCallback = callback
        }

        if (hasLocationPermission(activity)) {
            startLocationRequest(activity)
        } else {
            try {
                activity.requestLocationPermissions()
            } catch (error: Exception) {
                finish(responseError(error.message ?: "Could not request location permission"))
            }
        }
    }

    companion object {
        private const val LOCATION_TIMEOUT_MS = 8_000L
        private const val TAG = "LocationBridge"
        private val handler = Handler(Looper.getMainLooper())
        private var pendingCallback: Callback? = null
        private var pendingManager: LocationManager? = null
        private var pendingListener: LocationListener? = null
        private var pendingCancellations: List<CancellationSignal> = emptyList()
        private var timeoutRunnable: Runnable? = null

        private data class PendingRequest(
            val callback: Callback,
            val manager: LocationManager?,
            val listener: LocationListener?,
            val cancellations: List<CancellationSignal>,
            val timeout: Runnable?
        )

        fun onLocationPermissionResult(activity: MainActivity) {
            if (!hasLocationPermission(activity)) {
                finish(responseError("Location permission was not granted"))
                return
            }
            startLocationRequest(activity)
        }

        private fun hasLocationPermission(context: Context): Boolean =
            context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) ==
                PackageManager.PERMISSION_GRANTED ||
                context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) ==
                PackageManager.PERMISSION_GRANTED

        private fun startLocationRequest(activity: MainActivity) {
            synchronized(LocationBridge::class.java) {
                if (pendingCallback == null) return
            }

            val manager = activity.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
            if (manager == null) {
                finish(responseError("Location services are unavailable"))
                return
            }

            val finePermission =
                activity.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) ==
                    PackageManager.PERMISSION_GRANTED
            val providers = if (finePermission) {
                listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
            } else {
                listOf(LocationManager.NETWORK_PROVIDER)
            }
            val enabledProviders = providers.filter { provider ->
                try {
                    manager.isProviderEnabled(provider)
                } catch (error: Exception) {
                    Log.w(TAG, "Could not check location provider $provider", error)
                    false
                }
            }
            if (enabledProviders.isEmpty()) {
                finish(responseError("Turn on device location and try SOS again"))
                return
            }

            val timeout = Runnable {
                finish(responseError("Could not get a current location"))
            }
            synchronized(LocationBridge::class.java) {
                pendingManager = manager
                timeoutRunnable = timeout
            }
            handler.postDelayed(timeout, LOCATION_TIMEOUT_MS)

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val cancellations = enabledProviders.map { CancellationSignal() }
                synchronized(LocationBridge::class.java) {
                    pendingCancellations = cancellations
                }
                val remainingProviders = AtomicInteger(enabledProviders.size)
                fun providerReturnedNoLocation() {
                    if (remainingProviders.decrementAndGet() == 0) {
                        finish(responseError("Could not get a current location"))
                    }
                }
                enabledProviders.forEachIndexed { index, provider ->
                    try {
                        manager.getCurrentLocation(
                            provider,
                            cancellations[index],
                            activity.mainExecutor
                        ) { location ->
                            if (location != null) {
                                finish(responseLocation(location))
                            } else {
                                providerReturnedNoLocation()
                            }
                        }
                    } catch (error: Exception) {
                        Log.w(TAG, "Could not request location from provider $provider", error)
                        providerReturnedNoLocation()
                    }
                }
                return
            }

            val listener = object : LocationListener {
                override fun onLocationChanged(location: Location) {
                    finish(responseLocation(location))
                }

                override fun onProviderEnabled(provider: String) = Unit

                override fun onProviderDisabled(provider: String) = Unit

                @Suppress("DEPRECATION")
                override fun onStatusChanged(
                    provider: String?,
                    status: Int,
                    extras: Bundle?
                ) = Unit
            }
            synchronized(LocationBridge::class.java) {
                pendingListener = listener
            }
            var registeredProviders = 0
            enabledProviders.forEach { provider ->
                try {
                    manager.requestLocationUpdates(
                        provider,
                        0L,
                        0f,
                        listener,
                        Looper.getMainLooper()
                    )
                    registeredProviders++
                } catch (error: Exception) {
                    Log.w(TAG, "Could not request location from provider $provider", error)
                }
            }
            if (registeredProviders == 0) {
                finish(responseError("Could not get a current location"))
            }
        }

        private fun finish(response: String) {
            val state = synchronized(LocationBridge::class.java) {
                val callback = pendingCallback ?: return
                pendingCallback = null
                val result = PendingRequest(
                    callback,
                    pendingManager,
                    pendingListener,
                    pendingCancellations,
                    timeoutRunnable
                )
                pendingManager = null
                pendingListener = null
                pendingCancellations = emptyList()
                timeoutRunnable = null
                result
            }

            try {
                val manager = state.manager
                val listener = state.listener
                if (manager != null && listener != null) {
                    manager.removeUpdates(listener)
                }
            } catch (error: SecurityException) {
                Log.w(TAG, "Location permission changed before the request was cleaned up", error)
            }
            state.cancellations.forEach(CancellationSignal::cancel)
            state.timeout?.let(handler::removeCallbacks)
            state.callback.invoke(response)
        }

        private fun responseLocation(location: Location): String {
            val data = JSONObject()
                .put("latitude", location.latitude)
                .put("longitude", location.longitude)
            if (location.hasAccuracy()) {
                data.put("accuracyMeters", location.accuracy.toDouble())
            }
            return JSONObject().put("ok", true).put("data", data).toString()
        }

        private fun responseError(message: String): String =
            JSONObject().put("ok", false).put("error", message).toString()
    }
}
