export interface NativeAppSession {
  apiUrl: string;
  userId: string;
  token: string;
}

interface NativeResponse<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

interface NativeSessionModule {
  loadSession?: (callback: (response: string) => void) => void;
  saveSession?: (
    apiUrl: string,
    userId: string,
    token: string,
    callback: (response: string) => void
  ) => void;
  saveApiUrl?: (apiUrl: string, callback: (response: string) => void) => void;
  clearSession?: (callback: (response: string) => void) => void;
}

declare const NativeModules: {
  AppSessionBridge?: NativeSessionModule;
} | undefined;

function getNativeModule(): NativeSessionModule | undefined {
  return typeof NativeModules !== 'undefined' ? NativeModules?.AppSessionBridge : undefined;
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
          reject(new Error('Android session storage returned an invalid response'));
          return;
        }
        if (!result.ok || result.data === undefined) {
          reject(new Error(result.error || 'Android session storage request failed'));
          return;
        }
        resolve(result.data);
      });
    } catch (error) {
      reject(error);
    }
  });
}

export async function loadNativeAppSession(): Promise<NativeAppSession | null> {
  const module = getNativeModule();
  if (!module?.loadSession) return null;
  return callNative<NativeAppSession | null>(
    module.loadSession.bind(module),
    'Android session storage is unavailable'
  );
}

export async function saveNativeAppSession(session: NativeAppSession): Promise<void> {
  const module = getNativeModule();
  if (!module?.saveSession) return;
  await callNative<boolean>(
    module.saveSession.bind(
      module,
      session.apiUrl,
      session.userId,
      session.token
    ),
    'Android session storage is unavailable'
  );
}

export async function saveNativeAppApiUrl(apiUrl: string): Promise<void> {
  const module = getNativeModule();
  if (!module?.saveApiUrl) return;
  await callNative<boolean>(
    module.saveApiUrl.bind(module, apiUrl),
    'Android session storage is unavailable'
  );
}

export async function clearNativeAppSession(): Promise<void> {
  const module = getNativeModule();
  if (!module?.clearSession) return;
  await callNative<boolean>(
    module.clearSession.bind(module),
    'Android session storage is unavailable'
  );
}
