import type { HealthConnectSyncPayload, HealthConnectStatus } from '@dht/types';

interface NativeHealthConnectModule {
  requestPermissions?: (permissions: string[]) => Promise<string[]>;
  syncLatestRecords?: () => Promise<Omit<HealthConnectSyncPayload, 'userId' | 'syncedAt'>>;
}

declare const NativeModules: { HealthConnectBridge?: NativeHealthConnectModule } | undefined;

export const HEALTH_CONNECT_PERMISSIONS = [
  'android.permission.health.READ_BLOOD_PRESSURE',
  'android.permission.health.READ_BLOOD_GLUCOSE',
  'android.permission.health.READ_HEART_RATE',
  'android.permission.health.READ_RESTING_HEART_RATE',
  'android.permission.health.READ_STEPS',
  'android.permission.health.READ_DISTANCE',
  'android.permission.health.READ_ACTIVE_CALORIES_BURNED',
  'android.permission.health.READ_TOTAL_CALORIES_BURNED',
  'android.permission.health.READ_EXERCISE',
  'android.permission.health.READ_SLEEP',
  'android.permission.health.READ_NUTRITION',
  'android.permission.health.READ_OXYGEN_SATURATION',
];

export interface HealthConnectSyncResult {
  status: HealthConnectStatus;
  payload: HealthConnectSyncPayload;
  simulated: boolean;
}

/**
 * Connects to Android Google Health Connect via Lynx native bridge when available,
 * and falls back to clearly marked simulated sync records in Lynx Explorer preview.
 */
export async function syncWithHealthConnect(
  userId: string
): Promise<HealthConnectSyncResult> {
  const nativeBridge =
    typeof NativeModules !== 'undefined' ? NativeModules?.HealthConnectBridge : undefined;

  if (nativeBridge?.requestPermissions && nativeBridge?.syncLatestRecords) {
    const granted = await nativeBridge.requestPermissions(HEALTH_CONNECT_PERMISSIONS);
    const data = await nativeBridge.syncLatestRecords();
    const payload: HealthConnectSyncPayload = {
      userId,
      syncedAt: new Date().toISOString(),
      ...data,
    };
    return {
      status: {
        connected: true,
        lastSyncedAt: payload.syncedAt,
        grantedPermissions: granted,
        hasExternalNutritionApp: Boolean(data.detectedNutritionApp),
        externalNutritionAppName: data.detectedNutritionApp,
      },
      payload,
      simulated: false,
    };
  }

  // Simulated Android Health Connect preview with fresh today timestamps
  const nowDate = new Date();
  const now = nowDate.toISOString();
  const sleepDurationMin = 440;
  const sleepEndDate = new Date(nowDate);
  sleepEndDate.setHours(6, 35, 0, 0);
  if (sleepEndDate.getTime() > nowDate.getTime()) {
    sleepEndDate.setDate(sleepEndDate.getDate() - 1);
  }
  const sleepEndMs = sleepEndDate.getTime();
  const sleepStartMs = sleepEndMs - sleepDurationMin * 60_000;

  const isoAtOffset = (minutesFromStart: number) =>
    new Date(sleepStartMs + minutesFromStart * 60_000).toISOString();

  const eveningWalkStart = new Date(nowDate.getTime() - 95 * 60_000).toISOString();
  const morningWalkStart = new Date(nowDate.getTime() - 6 * 3600_000).toISOString();

  const payload: HealthConnectSyncPayload = {
    userId,
    syncedAt: now,
    detectedNutritionApp: 'MyFitnessPal (Health Connect Preview)',
    readings: [
      {
        timestamp: now,
        bpSystolic: 128,
        bpDiastolic: 82,
        bpm: 76,
        restingBpm: 69,
        glucoseMgDl: 108,
        spo2: 98,
        steps: 7840,
        activeMinutes: 46,
        activeCaloriesKcal: 342,
        totalCaloriesKcal: 2140,
        distanceKm: 5.5,
        exerciseSessions: [
          {
            id: `hc-walk-eve-${nowDate.getTime()}`,
            type: 'walking',
            title: 'Brisk Evening Walk',
            startTime: eveningWalkStart,
            durationMinutes: 30,
            caloriesBurned: 155,
            distanceKm: 2.4,
            steps: 3240,
            avgBpm: 112,
            source: 'health_connect',
          },
          {
            id: `hc-walk-morn-${nowDate.getTime()}`,
            type: 'walking',
            title: 'Morning Walk',
            startTime: morningWalkStart,
            durationMinutes: 16,
            caloriesBurned: 82,
            distanceKm: 1.2,
            steps: 1620,
            avgBpm: 103,
            source: 'health_connect',
          },
        ],
        source: 'health_connect',
        fastingStatus: 'fasting',
      },
    ],
    sleepSessions: [
      {
        startTime: isoAtOffset(0),
        endTime: new Date(sleepEndMs).toISOString(),
        durationMinutes: sleepDurationMin,
        efficiencyPercent: 89,
        score: 84,
        source: 'health_connect',
        stages: [
          { stage: 'light', startTime: isoAtOffset(0), durationMinutes: 220 },
          { stage: 'deep', startTime: isoAtOffset(220), durationMinutes: 110 },
          { stage: 'rem', startTime: isoAtOffset(330), durationMinutes: 90 },
          { stage: 'awake', startTime: isoAtOffset(420), durationMinutes: 20 },
        ],
      },
    ],
    foodLogs: [
      {
        timestamp: now,
        mealType: 'breakfast',
        items: [
          {
            name: 'Oatmeal with almonds & berries',
            servingSize: 220,
            calories: 320,
            carbs: 44,
            sodium: 140,
            sugar: 7,
            saturatedFat: 2.5,
          },
        ],
        totalCalories: 320,
        totalCarbs: 44,
        totalSodium: 140,
        totalSugar: 7,
        totalSaturatedFat: 2.5,
        source: 'health_connect',
        sourceApp: 'MyFitnessPal',
      },
    ],
  };

  return {
    status: {
      connected: true,
      lastSyncedAt: now,
      grantedPermissions: HEALTH_CONNECT_PERMISSIONS,
      hasExternalNutritionApp: true,
      externalNutritionAppName: payload.detectedNutritionApp,
    },
    payload,
    simulated: true,
  };
}
