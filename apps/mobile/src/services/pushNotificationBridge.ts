interface NativePushNotificationModule {
  requestPermissionAndGetToken?: (
    callback: (token: string | null, error?: string) => void
  ) => void;
  getInitialNotificationData?: (callback: (payload: string | null) => void) => void;
}

export interface PushNotificationIntent {
  kind: string;
  userId: string;
}

declare const NativeModules: {
  PushNotificationBridge?: NativePushNotificationModule;
} | undefined;

export async function requestNativePushToken(): Promise<string | null> {
  const bridge =
    typeof NativeModules !== 'undefined' ? NativeModules?.PushNotificationBridge : undefined;
  if (!bridge?.requestPermissionAndGetToken) return null;

  return new Promise((resolve, reject) => {
    try {
      bridge.requestPermissionAndGetToken?.((token, error) => {
        if (error) {
          reject(new Error(error));
          return;
        }
        resolve(token);
      });
    } catch (error) {
      reject(error);
    }
  });
}

export async function consumeNativePushIntent(): Promise<PushNotificationIntent | null> {
  const bridge =
    typeof NativeModules !== 'undefined' ? NativeModules?.PushNotificationBridge : undefined;
  if (!bridge?.getInitialNotificationData) return null;

  const raw = await new Promise<string | null>((resolve) => {
    bridge.getInitialNotificationData?.(resolve);
  });
  if (!raw) return null;

  const payload: unknown = JSON.parse(raw);
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('kind' in payload) ||
    typeof payload.kind !== 'string' ||
    !('userId' in payload) ||
    typeof payload.userId !== 'string'
  ) {
    throw new Error('Invalid notification launch payload');
  }
  return { kind: payload.kind, userId: payload.userId };
}
