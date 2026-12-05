export interface SosLocation {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
}

interface NativeResponse {
  ok: boolean;
  data?: SosLocation;
  error?: string;
}

interface NativeLocationModule {
  getCurrentLocation?: (callback: (response: string) => void) => void;
}

declare const NativeModules: { LocationBridge?: NativeLocationModule } | undefined;

export function requestNativeSosLocation(): Promise<SosLocation | null> {
  const bridge =
    typeof NativeModules !== 'undefined' ? NativeModules?.LocationBridge : undefined;
  if (!bridge?.getCurrentLocation) return Promise.resolve(null);

  return new Promise((resolve, reject) => {
    try {
      bridge.getCurrentLocation?.((response) => {
        let result: NativeResponse;
        try {
          result = JSON.parse(response) as NativeResponse;
        } catch {
          reject(new Error('Android location returned an invalid response'));
          return;
        }
        if (!result.ok || !result.data) {
          reject(new Error(result.error || 'Could not get a current location'));
          return;
        }
        if (
          !Number.isFinite(result.data.latitude) ||
          !Number.isFinite(result.data.longitude)
        ) {
          reject(new Error('Android location returned invalid coordinates'));
          return;
        }
        resolve(result.data);
      });
    } catch (error) {
      reject(error);
    }
  });
}
