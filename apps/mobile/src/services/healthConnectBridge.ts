import type { HealthConnectSyncPayload, HealthConnectStatus } from '@dht/types';

interface NativeHealthConnectModule {
  requestPermissions?: (callback: (response: string) => void) => void;
  syncLatestRecords?: (callback: (response: string) => void) => void;
  enableBackgroundSync?: (
    apiUrl: string,
    userId: string,
    token: string,
    callback: (response: string) => void
  ) => void;
  disableBackgroundSync?: (callback: (response: string) => void) => void;
  getBackgroundSyncSession?: (callback: (response: string) => void) => void;
}

declare const NativeModules: { HealthConnectBridge?: NativeHealthConnectModule } | undefined;

export const HEALTH_CONNECT_BACKGROUND_PERMISSION =
  'android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND';

interface NativeResponse<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

function getNativeBridge(): NativeHealthConnectModule | undefined {
  return typeof NativeModules !== 'undefined' ? NativeModules?.HealthConnectBridge : undefined;
}

function callNative<T>(
  method: ((callback: (response: string) => void) => void) | undefined,
  unavailableMessage: string
): Promise<T> {
  if (!method) return Promise.reject(new Error(unavailableMessage));
  return new Promise((resolve, reject) => {
    try {
      method((response) => {
        let result: NativeResponse<T>;
        try {
          result = JSON.parse(response) as NativeResponse<T>;
        } catch {
          reject(new Error('Health Connect returned an invalid response'));
          return;
        }
        if (!result.ok || result.data === undefined) {
          reject(new Error(result.error || 'Health Connect request failed'));
          return;
        }
        resolve(result.data);
      });
    } catch (error) {
      reject(error);
    }
  });
}

export interface HealthConnectSyncResult {
  status: HealthConnectStatus;
  payload: HealthConnectSyncPayload;
}

export async function syncWithHealthConnect(userId: string): Promise<HealthConnectSyncResult> {
  const bridge = getNativeBridge();
  if (!bridge?.requestPermissions || !bridge.syncLatestRecords) {
    throw new Error('Install the Android app to connect Google Health Connect.');
  }

  const permissionResult = await callNative<{ grantedPermissions: string[] }>(
    bridge.requestPermissions.bind(bridge),
    'Health Connect permission bridge is unavailable'
  );
  const records = await callNative<Omit<HealthConnectSyncPayload, 'userId' | 'syncedAt'>>(
    bridge.syncLatestRecords.bind(bridge),
    'Health Connect sync bridge is unavailable'
  );
  const syncedAt = new Date().toISOString();
  const payload: HealthConnectSyncPayload = { userId, syncedAt, ...records };
  return {
    status: {
      connected: true,
      lastSyncedAt: syncedAt,
      grantedPermissions: permissionResult.grantedPermissions,
      hasExternalNutritionApp: Boolean(records.detectedNutritionApp),
      externalNutritionAppName: records.detectedNutritionApp,
    },
    payload,
  };
}

export async function enableHealthConnectBackgroundSync(
  apiUrl: string,
  userId: string,
  token: string
): Promise<void> {
  const bridge = getNativeBridge();
  if (!bridge?.enableBackgroundSync) {
    throw new Error('Health Connect background sync is unavailable in this Android host');
  }
  await callNative<boolean>(
    bridge.enableBackgroundSync.bind(bridge, apiUrl, userId, token),
    'Health Connect background sync is unavailable'
  );
}

export async function disableHealthConnectBackgroundSync(): Promise<void> {
  const bridge = getNativeBridge();
  if (!bridge?.disableBackgroundSync) return;
  await callNative<boolean>(
    bridge.disableBackgroundSync.bind(bridge),
    'Health Connect background sync is unavailable'
  );
}

export async function getHealthConnectBackgroundSession(): Promise<{
  userId: string;
  token: string;
} | null> {
  const bridge = getNativeBridge();
  if (!bridge?.getBackgroundSyncSession) return null;
  return callNative<{ userId: string; token: string } | null>(
    bridge.getBackgroundSyncSession.bind(bridge),
    'Health Connect background session is unavailable'
  );
}
