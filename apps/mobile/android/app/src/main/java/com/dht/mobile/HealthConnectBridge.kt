package com.dht.mobile

import android.content.Context
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.*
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

class HealthConnectBridge(context: Context) : LynxModule(context) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    @LynxMethod
    fun requestPermissions(callback: Callback) {
        val activity = (mContext as? LynxContext)?.getContext() as? MainActivity
        if (activity == null) {
            callback.invoke(responseError("Health Connect permissions require an active screen"))
            return
        }

        scope.launch {
            try {
                val client = HealthConnectRepository.client(activity)
                val requested = HealthConnectRepository.permissions().toMutableSet()
                if (
                    client.features.getFeatureStatus(
                        HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_IN_BACKGROUND
                    ) == HealthConnectFeatures.FEATURE_STATUS_AVAILABLE
                ) {
                    requested.add(HealthConnectRepository.BACKGROUND_PERMISSION)
                }
                val granted = client.permissionController.getGrantedPermissions()
                if (granted.containsAll(requested)) {
                    callback.invoke(responsePermissions(granted))
                } else {
                    synchronized(HealthConnectBridge::class.java) {
                        if (pendingPermissionCallback != null) {
                            callback.invoke(responseError("A Health Connect permission request is already open"))
                            return@launch
                        }
                        pendingPermissionCallback = callback
                    }
                    activity.requestHealthConnectPermissions(requested)
                }
            } catch (error: Exception) {
                callback.invoke(responseError(error.message ?: "Health Connect is unavailable"))
            }
        }
    }

    @LynxMethod
    fun syncLatestRecords(callback: Callback) {
        val context = (mContext as? LynxContext)?.getContext()?.applicationContext
        if (context == null) {
            callback.invoke(responseError("Health Connect is unavailable"))
            return
        }
        scope.launch {
            try {
                val data = withContext(Dispatchers.IO) {
                    HealthConnectRepository.readLastSevenDays(context)
                }
                callback.invoke(JSONObject().put("ok", true).put("data", data).toString())
            } catch (error: Exception) {
                callback.invoke(responseError(error.message ?: "Health Connect sync failed"))
            }
        }
    }

    @LynxMethod
    fun enableBackgroundSync(apiUrl: String, userId: String, token: String, callback: Callback) {
        val context = (mContext as? LynxContext)?.getContext()?.applicationContext
        if (context == null) {
            callback.invoke(responseError("Health Connect background sync is unavailable"))
            return
        }
        scope.launch {
            try {
                val client = HealthConnectRepository.client(context)
                val granted = client.permissionController.getGrantedPermissions()
                if (!granted.contains(HealthConnectRepository.BACKGROUND_PERMISSION)) {
                    callback.invoke(responseError("Grant Health Connect background read access to enable automatic sync"))
                    return@launch
                }
                HealthConnectCredentialStore.save(context, apiUrl, userId, token)
                HealthConnectSyncWorker.schedule(context)
                callback.invoke(JSONObject().put("ok", true).put("data", true).toString())
            } catch (error: Exception) {
                callback.invoke(responseError(error.message ?: "Unable to enable background sync"))
            }
        }
    }

    @LynxMethod
    fun disableBackgroundSync(callback: Callback) {
        val context = (mContext as? LynxContext)?.getContext()?.applicationContext
        if (context != null) {
            HealthConnectSyncWorker.cancel(context)
            HealthConnectCredentialStore.clear(context)
        }
        callback.invoke(JSONObject().put("ok", true).put("data", true).toString())
    }

    @LynxMethod
    fun getBackgroundSyncSession(callback: Callback) {
        val context = (mContext as? LynxContext)?.getContext()?.applicationContext
        val credentials = context?.let(HealthConnectCredentialStore::read)
        val data = if (credentials == null) {
            org.json.JSONObject.NULL
        } else {
            JSONObject()
                .put("userId", credentials.userId)
                .put("token", credentials.token)
        }
        callback.invoke(JSONObject().put("ok", true).put("data", data).toString())
    }

    companion object {
        private var pendingPermissionCallback: Callback? = null

        fun onPermissionsResult(grantedPermissions: Set<String>) {
            val callback = synchronized(HealthConnectBridge::class.java) {
                pendingPermissionCallback.also { pendingPermissionCallback = null }
            } ?: return
            callback.invoke(responsePermissions(grantedPermissions))
        }

        internal fun responseError(message: String): String =
            JSONObject().put("ok", false).put("error", message).toString()

        private fun responsePermissions(permissions: Set<String>): String =
            JSONObject()
                .put("ok", true)
                .put("data", JSONObject().put("grantedPermissions", permissions))
                .toString()
    }
}

internal object HealthConnectRepository {
    const val BACKGROUND_PERMISSION = "android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND"

    fun permissions(): Set<String> = setOf(
        HealthPermission.getReadPermission(BloodPressureRecord::class),
        HealthPermission.getReadPermission(BloodGlucoseRecord::class),
        HealthPermission.getReadPermission(HeartRateRecord::class),
        HealthPermission.getReadPermission(RestingHeartRateRecord::class),
        HealthPermission.getReadPermission(StepsRecord::class),
        HealthPermission.getReadPermission(DistanceRecord::class),
        HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
        HealthPermission.getReadPermission(TotalCaloriesBurnedRecord::class),
        HealthPermission.getReadPermission(ExerciseSessionRecord::class),
        HealthPermission.getReadPermission(SleepSessionRecord::class),
        HealthPermission.getReadPermission(NutritionRecord::class),
        HealthPermission.getReadPermission(OxygenSaturationRecord::class)
    )

    fun client(context: Context): HealthConnectClient {
        val status = HealthConnectClient.getSdkStatus(
            context,
            HEALTH_CONNECT_PROVIDER_PACKAGE
        )
        if (status != HealthConnectClient.SDK_AVAILABLE) {
            throw IllegalStateException(
                if (status == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) {
                    "Install or update Google Health Connect, then try again"
                } else {
                    "Google Health Connect is not available on this Android device"
                }
            )
        }
        return HealthConnectClient.getOrCreate(context)
    }

    private const val HEALTH_CONNECT_PROVIDER_PACKAGE = "com.google.android.apps.healthdata"

    suspend fun readLastSevenDays(context: Context): JSONObject {
        val client = client(context)
        val granted = client.permissionController.getGrantedPermissions()
        if (granted.none { it in permissions() }) {
            throw IllegalStateException("Grant at least one Health Connect data permission to sync")
        }
        val end = java.time.Instant.now()
        val start = end.minus(java.time.Duration.ofDays(7))
        val range = androidx.health.connect.client.time.TimeRangeFilter.between(start, end)
        val readings = org.json.JSONArray()
        val sleepSessions = org.json.JSONArray()
        val foodLogs = org.json.JSONArray()
        val zone = java.time.ZoneId.systemDefault()
        val exerciseMinutesByDay = mutableMapOf<String, Int>()
        val sourcePackages = linkedSetOf<String>()

        if (HealthPermission.getReadPermission(BloodPressureRecord::class) in granted) {
            readAll(client, BloodPressureRecord::class, range).forEach { record ->
                readings.put(
                    JSONObject()
                        .put("sourceRecordId", record.metadata.id)
                        .put("timestamp", record.time.toString())
                        .put("bpSystolic", record.systolic.inMillimetersOfMercury.toInt())
                        .put("bpDiastolic", record.diastolic.inMillimetersOfMercury.toInt())
                        .put("source", "health_connect")
                        .put("fastingStatus", "not_fasting")
                )
            }
        }
        if (HealthPermission.getReadPermission(BloodGlucoseRecord::class) in granted) {
            readAll(client, BloodGlucoseRecord::class, range).forEach { record ->
                readings.put(
                    JSONObject()
                        .put("sourceRecordId", record.metadata.id)
                        .put("timestamp", record.time.toString())
                        .put("glucoseMgDl", record.level.inMilligramsPerDeciliter)
                        .put("source", "health_connect")
                        .put("fastingStatus", "not_fasting")
                )
            }
        }
        if (HealthPermission.getReadPermission(HeartRateRecord::class) in granted) {
            readAll(client, HeartRateRecord::class, range).forEach { record ->
                val samples = record.samples
                if (samples.isNotEmpty()) {
                    readings.put(
                        JSONObject()
                            .put("sourceRecordId", record.metadata.id)
                            .put("timestamp", record.endTime.toString())
                            .put("bpm", samples.map { it.beatsPerMinute }.average())
                            .put("source", "health_connect")
                            .put("fastingStatus", "not_fasting")
                    )
                }
            }
        }
        if (HealthPermission.getReadPermission(RestingHeartRateRecord::class) in granted) {
            readAll(client, RestingHeartRateRecord::class, range).forEach { record ->
                readings.put(
                    JSONObject()
                        .put("sourceRecordId", record.metadata.id)
                        .put("timestamp", record.time.toString())
                        .put("restingBpm", record.beatsPerMinute)
                        .put("source", "health_connect")
                        .put("fastingStatus", "not_fasting")
                )
            }
        }
        if (HealthPermission.getReadPermission(OxygenSaturationRecord::class) in granted) {
            readAll(client, OxygenSaturationRecord::class, range).forEach { record ->
                readings.put(
                    JSONObject()
                        .put("sourceRecordId", record.metadata.id)
                        .put("timestamp", record.time.toString())
                        .put("spo2", record.percentage.value)
                        .put("source", "health_connect")
                        .put("fastingStatus", "not_fasting")
                )
            }
        }

        val aggregatePermissions = setOf(
            HealthPermission.getReadPermission(StepsRecord::class),
            HealthPermission.getReadPermission(DistanceRecord::class),
            HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
            HealthPermission.getReadPermission(TotalCaloriesBurnedRecord::class)
        )
        val aggregateMetrics = buildSet {
            if (HealthPermission.getReadPermission(StepsRecord::class) in granted) {
                add(StepsRecord.COUNT_TOTAL)
            }
            if (HealthPermission.getReadPermission(DistanceRecord::class) in granted) {
                add(DistanceRecord.DISTANCE_TOTAL)
            }
            if (HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class) in granted) {
                add(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL)
            }
            if (HealthPermission.getReadPermission(TotalCaloriesBurnedRecord::class) in granted) {
                add(TotalCaloriesBurnedRecord.ENERGY_TOTAL)
            }
        }
        if (granted.any { it in aggregatePermissions } && aggregateMetrics.isNotEmpty()) {
            val periodStart = java.time.LocalDate.now(zone).minusDays(6).atStartOfDay()
            val periodRange = androidx.health.connect.client.time.TimeRangeFilter.between(
                periodStart,
                java.time.LocalDateTime.ofInstant(end, zone)
            )
            val buckets = client.aggregateGroupByPeriod(
                androidx.health.connect.client.request.AggregateGroupByPeriodRequest(
                    metrics = aggregateMetrics,
                    timeRangeFilter = periodRange,
                    timeRangeSlicer = java.time.Period.ofDays(1)
                )
            )
            buckets.forEach { bucket ->
                val result = bucket.result
                val day = bucket.startTime.toLocalDate().toString()
                val row = JSONObject()
                    .put("sourceRecordId", "daily-aggregate:$day")
                    .put("timestamp", bucket.endTime.atZone(zone).toInstant().toString())
                    .put("source", "health_connect")
                    .put("fastingStatus", "not_fasting")
                result[StepsRecord.COUNT_TOTAL]?.let { row.put("steps", it) }
                result[DistanceRecord.DISTANCE_TOTAL]?.let {
                    row.put("distanceKm", it.inKilometers)
                }
                result[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.let {
                    row.put("activeCaloriesKcal", it.inKilocalories)
                }
                result[TotalCaloriesBurnedRecord.ENERGY_TOTAL]?.let {
                    row.put("totalCaloriesKcal", it.inKilocalories)
                }
                if (row.length() > 4) readings.put(row)
            }
        }

        if (HealthPermission.getReadPermission(ExerciseSessionRecord::class) in granted) {
            readAll(client, ExerciseSessionRecord::class, range).forEach { record ->
                val duration = java.time.Duration.between(record.startTime, record.endTime)
                    .toMinutes().toInt().coerceAtLeast(0)
                val day = record.startTime.atZone(zone).toLocalDate().toString()
                exerciseMinutesByDay[day] = (exerciseMinutesByDay[day] ?: 0) + duration
                val exercise = JSONObject()
                    .put("id", "health-connect:${record.metadata.id}")
                    .put("type", exerciseType(record.exerciseType))
                    .put("title", record.title?.takeIf { it.isNotBlank() } ?: "Exercise")
                    .put("startTime", record.startTime.toString())
                    .put("durationMinutes", duration)
                    .put("source", "health_connect")
                readings.put(
                    JSONObject()
                        .put("sourceRecordId", "exercise-summary:${record.metadata.id}")
                        .put("timestamp", record.endTime.toString())
                        .put("activeMinutes", duration)
                        .put("exerciseSessions", org.json.JSONArray().put(exercise))
                        .put("source", "health_connect")
                        .put("fastingStatus", "not_fasting")
                )
            }
        }

        if (HealthPermission.getReadPermission(SleepSessionRecord::class) in granted) {
            readAll(client, SleepSessionRecord::class, range).forEach { record ->
                val stages = org.json.JSONArray()
                record.stages.forEach { stage ->
                    val kind = sleepStage(stage.stage) ?: return@forEach
                    val minutes = java.time.Duration.between(stage.startTime, stage.endTime)
                        .toMinutes().toInt().coerceAtLeast(0)
                    if (minutes > 0) {
                        stages.put(
                            JSONObject()
                                .put("stage", kind)
                                .put("startTime", stage.startTime.toString())
                                .put("durationMinutes", minutes)
                        )
                    }
                }
                val duration = java.time.Duration.between(record.startTime, record.endTime)
                    .toMinutes().toInt().coerceAtLeast(0)
                sleepSessions.put(
                    JSONObject()
                        .put("sourceRecordId", record.metadata.id)
                        .put("startTime", record.startTime.toString())
                        .put("endTime", record.endTime.toString())
                        .put("durationMinutes", duration)
                        .put("stages", stages)
                        .put("source", "health_connect")
                )
            }
        }

        if (HealthPermission.getReadPermission(NutritionRecord::class) in granted) {
            readAll(client, NutritionRecord::class, range).forEach { record ->
                val appPackage = record.metadata.dataOrigin.packageName
                sourcePackages.add(appPackage)
                val calories = record.energy?.inKilocalories ?: return@forEach
                val carbs = record.totalCarbohydrate?.inGrams ?: return@forEach
                val sodium = record.sodium?.inMilligrams ?: return@forEach
                val sugar = record.sugar?.inGrams ?: return@forEach
                val saturatedFat = record.saturatedFat?.inGrams ?: return@forEach
                foodLogs.put(
                    JSONObject()
                        .put("sourceRecordId", record.metadata.id)
                        .put("timestamp", record.endTime.toString())
                        .put("mealType", mealType(record.mealType))
                        .put("items", org.json.JSONArray())
                        .put("totalCalories", calories)
                        .put("totalCarbs", carbs)
                        .put("totalSodium", sodium)
                        .put("totalSugar", sugar)
                        .put("totalSaturatedFat", saturatedFat)
                        .put("source", "health_connect")
                        .put("sourceApp", appPackage)
                )
            }
        }

        for (index in 0 until readings.length()) {
            val row = readings.optJSONObject(index) ?: continue
            val day = runCatching {
                java.time.Instant.parse(row.getString("timestamp")).atZone(zone).toLocalDate().toString()
            }.getOrNull()
            if (day != null && exerciseMinutesByDay.containsKey(day)) {
                row.put("activeMinutes", exerciseMinutesByDay[day])
            }
        }

        val output = JSONObject()
            .put("readings", readings)
            .put("sleepSessions", sleepSessions)
            .put("foodLogs", foodLogs)
        sourcePackages.firstOrNull()?.let { output.put("detectedNutritionApp", it) }
        return output
    }

    private suspend fun <T : Record> readAll(
        client: HealthConnectClient,
        recordType: kotlin.reflect.KClass<T>,
        range: androidx.health.connect.client.time.TimeRangeFilter
    ): List<T> {
        val records = mutableListOf<T>()
        var pageToken: String? = null
        do {
            val page = client.readRecords(
                androidx.health.connect.client.request.ReadRecordsRequest(
                    recordType = recordType,
                    timeRangeFilter = range,
                    pageSize = 500,
                    pageToken = pageToken
                )
            )
            records.addAll(page.records)
            pageToken = page.pageToken
        } while (pageToken != null)
        return records
    }

    private fun exerciseType(value: Int): String = when (value) {
        ExerciseSessionRecord.EXERCISE_TYPE_WALKING -> "walking"
        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING -> "running"
        ExerciseSessionRecord.EXERCISE_TYPE_BIKING,
        ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY -> "cycling"
        ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING -> "strength"
        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_OPEN_WATER,
        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL -> "swimming"
        ExerciseSessionRecord.EXERCISE_TYPE_YOGA -> "yoga"
        else -> "other"
    }

    private fun sleepStage(value: Int): String? = when (value) {
        SleepSessionRecord.STAGE_TYPE_AWAKE,
        SleepSessionRecord.STAGE_TYPE_AWAKE_IN_BED,
        SleepSessionRecord.STAGE_TYPE_OUT_OF_BED -> "awake"
        SleepSessionRecord.STAGE_TYPE_LIGHT -> "light"
        SleepSessionRecord.STAGE_TYPE_DEEP -> "deep"
        SleepSessionRecord.STAGE_TYPE_REM -> "rem"
        else -> null
    }

    private fun mealType(value: Int): String = when (value) {
        MealType.MEAL_TYPE_BREAKFAST -> "breakfast"
        MealType.MEAL_TYPE_LUNCH -> "lunch"
        MealType.MEAL_TYPE_DINNER -> "dinner"
        MealType.MEAL_TYPE_SNACK -> "snack"
        else -> "snack"
    }
}
