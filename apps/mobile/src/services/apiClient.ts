import type {
  ActivityLevel,
  AiCapturedNote,
  AiProposedLog,
  Alert,
  AlertLevel,
  CareMessage,
  CareThreadSummary,
  ChatMessage,
  CheckInConfig,
  CheckInEvent,
  Condition,
  DailyPrediction,
  DiabetesType,
  EmergencyContact,
  FeatureToggles,
  FoodLog,
  HealthConnectSyncPayload,
  HealthReading,
  Medication,
  NationalIdType,
  RamadanSettings,
  SleepSession,
  SosDispatchResponse,
  SosRequestPayload,
  UserProfile,
} from '@dht/types';
import { saveNativeAppApiUrl } from './nativeSessionBridge.js';

export const DEFAULT_LAN_API_URL = 'http://192.168.1.4:3000';
const REQUEST_TIMEOUT_MS = 18_000;
const HEALTH_PROBE_TIMEOUT_MS = 1_800;
const API_URL_STORAGE_KEY = 'dht_api_base_url';
const AUTH_TOKEN_STORAGE_KEY = 'dht_auth_token';

export type ApiResult<T> =
  | { ok: true; data: T; status: number }
  | { ok: false; error: string; status: number };

export interface PatientRegisterPayload {
  email: string;
  password: string;
  name: string;
  nameAr?: string;
  phone?: string;
  whatsapp?: string;
  nationalId?: string | null;
  idType?: NationalIdType | null;
  age?: number;
  weight?: number;
  height?: number;
  activityLevel?: ActivityLevel;
  gender?: 'male' | 'female';
  bloodType?: string;
  city?: string;
  conditions?: Condition[];
  diabetesType?: DiabetesType;
  allergies?: string[];
  insuranceProvider?: string;
  language?: 'en' | 'ar';
  timezone?: string;
  timezoneOffsetMinutes?: number;
  pairCode?: string;
  hospitalId?: string;
}

export interface PatientProfilePatchPayload {
  name?: string;
  nameAr?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  nationalId?: string | null;
  idType?: NationalIdType | null;
  age?: number;
  weight?: number;
  height?: number;
  activityLevel?: ActivityLevel | null;
  gender?: 'male' | 'female' | null;
  dateOfBirth?: string | null;
  bloodType?: string | null;
  city?: string | null;
  conditions?: Condition[];
  diabetesType?: DiabetesType | null;
  allergies?: string[];
  insuranceProvider?: string | null;
  medications?: Medication[];
  language?: 'en' | 'ar';
  timezone?: string;
  timezoneOffsetMinutes?: number;
}

export interface PatientAuthResponse {
  profile: UserProfile;
  token: string;
  linkedHospitalId?: string;
}

export interface HealthOverviewResponse {
  readings: HealthReading[];
  sleepSessions: SleepSession[];
  foodLogs: FoodLog[];
  predictions: DailyPrediction[];
  alerts: Alert[];
  externalNutritionApp: string | null;
}

export interface HealthConnectSyncApiResponse {
  synced: {
    readings: number;
    sleepSessions: number;
    foodLogs: number;
  };
  hasExternalNutritionApp: boolean;
  externalNutritionAppName?: string;
  prediction: DailyPrediction | null;
}

export interface RamadanUpdatePayload {
  enabled: boolean;
  suhoorTime?: string;
  iftarTime?: string;
  hydrationReminderEnabled?: boolean;
  medicationRemindersAdjusted?: boolean;
  hba1c?: number;
}

export interface AiChatApiResponse {
  id: string;
  role: 'assistant';
  content: string;
  reply: string;
  liveAi: boolean;
  suggestedActions?: string[];
  capturedNote?: AiCapturedNote;
  proposedLogs?: AiProposedLog[];
  imagePreviewLabel?: string;
  sessionKey?: string;
  createdAt: string;
}

export interface ConfirmProposedLogApiResponse {
  messageId: string;
  log: HealthReading | FoodLog;
  prediction?: DailyPrediction | null;
  proposedLogs: AiProposedLog[];
}

export interface PhotoUploadTicketResponse {
  ticket: string;
  code: string;
  uploadUrl: string;
  expiresAt: string;
}

export interface PhotoUploadTicketStatusResponse {
  ticket: string;
  code: string;
  status: 'pending' | 'ready' | 'expired' | 'consumed';
  expiresAt: string;
  imagePreviewLabel?: string;
}

export interface ConsumePhotoUploadResponse {
  imageBase64: string;
  imageMimeType: string;
  fileName?: string;
  imagePreviewLabel?: string;
}

export interface AiChatHistoryResponse {
  sessionKey: string;
  messages: ChatMessage[];
}

export interface AnalyzeMealApiResponse {
  log: FoodLog;
  foodLog: FoodLog;
  liveAi: boolean;
}

function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_LAN_API_URL;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

function readStorage(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(key);
    }
  } catch {
    // Ignore when localStorage is unavailable in Lynx native runtime
  }
  return null;
}

function writeStorage(key: string, value: string | null): void {
  try {
    if (typeof localStorage !== 'undefined') {
      if (value === null) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, value);
      }
    }
  } catch {
    // Ignore when localStorage is unavailable in Lynx native runtime
  }
}

function getInjectedLanUrls(): string[] {
  try {
    if (typeof __DHT_LAN_API_URLS__ !== 'undefined' && Array.isArray(__DHT_LAN_API_URLS__)) {
      return __DHT_LAN_API_URLS__
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map(normalizeBaseUrl);
    }
  } catch {
    // Ignore when DefinePlugin constant is absent in hot-reloaded runtimes
  }
  return [];
}

function extractApiUrlFromBundleOrigin(rawUrl: string): string | null {
  const match = /^https?:\/\/([^/:?#]+)(?::\d+)?/i.exec(rawUrl.trim());
  if (!match) return null;
  const host = match[1].toLowerCase();
  if (!host || host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') {
    return null;
  }
  return `http://${match[1]}:3000`;
}

function detectBundleServerApiUrl(): string | null {
  try {
    const g = globalThis as { __webpack_public_path__?: unknown };
    if (typeof g.__webpack_public_path__ === 'string') {
      const fromPublicPath = extractApiUrlFromBundleOrigin(g.__webpack_public_path__);
      if (fromPublicPath) return fromPublicPath;
    }
  } catch {
    // Ignore missing global public path
  }

  try {
    const stack = new Error().stack;
    if (stack) {
      const match = /https?:\/\/([^/:?#\s]+):3002\b/i.exec(stack);
      if (match) {
        return extractApiUrlFromBundleOrigin(`http://${match[1]}:3002`);
      }
    }
  } catch {
    // Ignore stack inspection failures
  }

  return null;
}

function getCandidateApiUrls(excludeUrl?: string): string[] {
  const candidates: string[] = [];

  try {
    if (typeof lynx !== 'undefined' && lynx.__globalProps?.apiUrl) {
      const gpUrl = String(lynx.__globalProps.apiUrl).trim();
      if (gpUrl) candidates.push(normalizeBaseUrl(gpUrl));
    }
  } catch {
    // Ignore if lynx globalProps is not mounted
  }

  try {
    if (typeof globalThis.location !== 'undefined' && globalThis.location?.hostname) {
      candidates.push(`http://${globalThis.location.hostname}:3000`);
    }
  } catch {
    // Ignore when globalThis.location is absent
  }

  const fromBundle = detectBundleServerApiUrl();
  if (fromBundle) candidates.push(fromBundle);

  for (const injected of getInjectedLanUrls()) {
    candidates.push(injected);
  }

  candidates.push(DEFAULT_LAN_API_URL);

  const stored = readStorage(API_URL_STORAGE_KEY);
  if (stored && stored.trim()) {
    candidates.push(normalizeBaseUrl(stored));
  }

  candidates.push('http://10.0.2.2:3000', 'http://127.0.0.1:3000');

  return Array.from(new Set(candidates)).filter((url) => url !== excludeUrl);
}

function resolveInitialApiBaseUrl(): string {
  const candidates = getCandidateApiUrls();
  return candidates[0] || DEFAULT_LAN_API_URL;
}

let currentApiBaseUrl: string = resolveInitialApiBaseUrl();
let currentAuthToken: string | null = readStorage(AUTH_TOKEN_STORAGE_KEY);
let inflightDiscovery: Promise<string | null> | null = null;

export function getApiBaseUrl(): string {
  return currentApiBaseUrl;
}

export function setApiBaseUrl(url: string): string {
  currentApiBaseUrl = normalizeBaseUrl(url);
  writeStorage(API_URL_STORAGE_KEY, currentApiBaseUrl);
  void saveNativeAppApiUrl(currentApiBaseUrl).catch((error) => {
    console.error('[session] Could not persist API URL', error);
  });
  return currentApiBaseUrl;
}

export function getAuthToken(): string | null {
  return currentAuthToken;
}

export function setAuthToken(token: string | null, persist = true): void {
  currentAuthToken = token && token.trim() ? token.trim() : null;
  if (persist) writeStorage(AUTH_TOKEN_STORAGE_KEY, currentAuthToken);
}

function extractErrorMessage(
  payload: unknown,
  status: number,
  fallbackStatusText?: string
): string {
  if (payload && typeof payload === 'object') {
    const obj = payload as { error?: unknown; message?: unknown };
    const err = obj.error ?? obj.message;
    if (typeof err === 'string' && err.trim()) {
      return err.trim();
    }
    if (err && typeof err === 'object') {
      const flat = err as {
        formErrors?: unknown[];
        fieldErrors?: Record<string, unknown[]>;
      };
      const messages: string[] = [];
      if (Array.isArray(flat.formErrors)) {
        for (const item of flat.formErrors) {
          if (typeof item === 'string' && item.trim()) messages.push(item.trim());
        }
      }
      if (flat.fieldErrors && typeof flat.fieldErrors === 'object') {
        for (const [field, fieldMsgs] of Object.entries(flat.fieldErrors)) {
          if (Array.isArray(fieldMsgs)) {
            for (const msg of fieldMsgs) {
              if (typeof msg === 'string' && msg.trim()) {
                messages.push(`${field}: ${msg.trim()}`);
              }
            }
          }
        }
      }
      if (messages.length > 0) {
        return messages.join('; ');
      }
    }
  }
  return fallbackStatusText ? `HTTP ${status}: ${fallbackStatusText}` : `HTTP ${status}`;
}

async function runFetch(
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string }
): ReturnType<typeof globalThis.fetch> {
  if (typeof lynx !== 'undefined' && typeof lynx.fetch === 'function') {
    return lynx.fetch(url, init) as unknown as ReturnType<typeof globalThis.fetch>;
  }
  if (typeof globalThis.fetch === 'function') {
    return globalThis.fetch(url, init);
  }
  throw new Error('Fetch API is unavailable in this runtime');
}

async function probeApiHealth(candidateBaseUrl: string): Promise<boolean> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const res = await Promise.race([
      runFetch(`${candidateBaseUrl}/health`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      }),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('probe timeout')), HEALTH_PROBE_TIMEOUT_MS);
      }),
    ]);
    return res.ok;
  } catch {
    return false;
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
}

async function discoverWorkingApiBaseUrl(excludeUrl?: string): Promise<string | null> {
  if (inflightDiscovery) {
    return inflightDiscovery;
  }

  inflightDiscovery = (async () => {
    const candidates = getCandidateApiUrls(excludeUrl);
    if (candidates.length === 0) return null;

    const results = await Promise.all(
      candidates.map(async (candidate) => ({
        candidate,
        ok: await probeApiHealth(candidate),
      }))
    );

    const winner = results.find((entry) => entry.ok)?.candidate ?? null;
    if (winner) {
      currentApiBaseUrl = winner;
      writeStorage(API_URL_STORAGE_KEY, winner);
      void saveNativeAppApiUrl(winner).catch((error) => {
        console.error('[session] Could not persist discovered API URL', error);
      });
    }
    return winner;
  })();

  try {
    return await inflightDiscovery;
  } finally {
    inflightDiscovery = null;
  }
}

async function requestApi<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    auth?: boolean;
    allowFailoverRetry?: boolean;
  } = {}
): Promise<ApiResult<T>> {
  const { method = 'GET', body, auth = true, allowFailoverRetry = true } = options;
  const baseUrl = getApiBaseUrl();
  const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth && currentAuthToken) {
    headers.Authorization = `Bearer ${currentAuthToken}`;
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const fetchPromise = runFetch(url, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error(`Request timed out (${baseUrl})`));
      }, REQUEST_TIMEOUT_MS);
    });

    const res = await Promise.race([fetchPromise, timeoutPromise]);
    let parsed: unknown = null;
    if (typeof res.text === 'function') {
      const rawText = await res.text().catch(() => '');
      if (rawText) {
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = null;
        }
      }
    } else if (typeof res.json === 'function') {
      parsed = await res.json().catch(() => null);
    }

    // Lynx Android native fetch returns status 499 / 0 on socket or connection failures
    if (!res.ok && (res.status === 499 || res.status === 0 || res.status >= 599)) {
      if (allowFailoverRetry) {
        const discovered = await discoverWorkingApiBaseUrl(baseUrl);
        if (discovered) {
          return requestApi<T>(path, { ...options, allowFailoverRetry: false });
        }
      }
      return {
        ok: false,
        status: res.status,
        error: `HTTP ${res.status}: Cannot reach API at ${baseUrl}. Ensure backend port 3000 is running and phone + computer share the same Wi-Fi.`,
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: extractErrorMessage(parsed, res.status, res.statusText),
      };
    }

    return {
      ok: true,
      status: res.status,
      data: (parsed ?? {}) as T,
    };
  } catch (err) {
    if (allowFailoverRetry) {
      const discovered = await discoverWorkingApiBaseUrl(baseUrl);
      if (discovered) {
        return requestApi<T>(path, { ...options, allowFailoverRetry: false });
      }
    }
    const detail = err instanceof Error ? err.message : 'Network error';
    return {
      ok: false,
      status: 0,
      error: `${detail} — check API server at ${baseUrl} (port 3000) & Wi-Fi`,
    };
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
}

export async function registerPatient(
  payload: PatientRegisterPayload
): Promise<ApiResult<PatientAuthResponse>> {
  return requestApi('/api/auth/patient/register', {
    method: 'POST',
    body: payload,
    auth: false,
  });
}

export async function loginPatient(
  identifier: string,
  password: string
): Promise<ApiResult<PatientAuthResponse>> {
  return requestApi('/api/auth/patient/login', {
    method: 'POST',
    body: { identifier: identifier.trim(), password },
    auth: false,
  });
}

export type DemoPatientId = 'p-101' | 'p-102' | 'p-103' | 'p-104' | 'p-105' | 'p-106';

export async function loginDemoPatient(
  patientId: DemoPatientId = 'p-101'
): Promise<ApiResult<PatientAuthResponse>> {
  return requestApi('/api/auth/patient/demo-login', {
    method: 'POST',
    body: { patientId },
    auth: false,
  });
}

export async function fetchProfile(
  userId: string
): Promise<ApiResult<{ profile: UserProfile }>> {
  return requestApi(`/api/auth/profile/${encodeURIComponent(userId)}`, {
    method: 'GET',
  });
}

export async function updatePatientProfile(
  userId: string,
  patch: PatientProfilePatchPayload
): Promise<ApiResult<{ profile: UserProfile }>> {
  return requestApi(`/api/auth/profile/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    body: patch,
  });
}

export async function changePatientPassword(
  currentPassword: string,
  newPassword: string
): Promise<ApiResult<{ updated: boolean }>> {
  return requestApi('/api/auth/patient/change-password', {
    method: 'POST',
    body: { currentPassword, newPassword },
  });
}

export async function addEmergencyContactApi(
  userId: string,
  contact: {
    name: string;
    relation: string;
    phone?: string;
    whatsapp?: string;
    email?: string;
    notifyOn?: AlertLevel[];
  }
): Promise<ApiResult<{ contact: EmergencyContact; emergencyContacts: EmergencyContact[] }>> {
  return requestApi(`/api/auth/profile/${encodeURIComponent(userId)}/contacts`, {
    method: 'POST',
    body: contact,
  });
}

export async function removeEmergencyContactApi(
  userId: string,
  contactId: string
): Promise<ApiResult<{ removed: boolean; emergencyContacts: EmergencyContact[] }>> {
  return requestApi(
    `/api/auth/profile/${encodeURIComponent(userId)}/contacts/${encodeURIComponent(contactId)}`,
    { method: 'DELETE' }
  );
}

export async function saveReadingApi(
  userId: string,
  reading: Omit<HealthReading, 'id' | 'userId'>
): Promise<ApiResult<{ reading: HealthReading; prediction: DailyPrediction | null }>> {
  return requestApi(`/api/health-data/${encodeURIComponent(userId)}/readings`, {
    method: 'POST',
    body: reading,
  });
}

export async function getHealthOverviewApi(
  userId: string
): Promise<ApiResult<HealthOverviewResponse>> {
  return requestApi(`/api/health-data/${encodeURIComponent(userId)}/overview`, {
    method: 'GET',
  });
}

export async function listReadingsApi(
  userId: string
): Promise<ApiResult<{ readings: HealthReading[] }>> {
  const res = await getHealthOverviewApi(userId);
  if (!res.ok) return res;
  return { ok: true, status: res.status, data: { readings: res.data.readings } };
}

export async function listSleepApi(
  userId: string
): Promise<ApiResult<{ sleepSessions: SleepSession[] }>> {
  const res = await getHealthOverviewApi(userId);
  if (!res.ok) return res;
  return { ok: true, status: res.status, data: { sleepSessions: res.data.sleepSessions } };
}

export async function listFoodApi(
  userId: string
): Promise<ApiResult<{ foodLogs: FoodLog[] }>> {
  const res = await getHealthOverviewApi(userId);
  if (!res.ok) return res;
  return { ok: true, status: res.status, data: { foodLogs: res.data.foodLogs } };
}

export async function syncHealthConnectApi(
  userId: string,
  payload: HealthConnectSyncPayload
): Promise<ApiResult<HealthConnectSyncApiResponse>> {
  return requestApi(`/api/health-data/${encodeURIComponent(userId)}/sync-health-connect`, {
    method: 'POST',
    body: {
      detectedNutritionApp: payload.detectedNutritionApp,
      readings: payload.readings,
      sleepSessions: payload.sleepSessions,
      foodLogs: payload.foodLogs,
    },
  });
}

export async function getFeaturesApi(
  userId: string
): Promise<ApiResult<{ features: FeatureToggles }>> {
  return requestApi(`/api/users/${encodeURIComponent(userId)}/features`, {
    method: 'GET',
  });
}

export async function patchFeaturesApi(
  userId: string,
  patch: Partial<Omit<FeatureToggles, 'userId'>>
): Promise<ApiResult<{ features: FeatureToggles }>> {
  return requestApi(`/api/users/${encodeURIComponent(userId)}/features`, {
    method: 'PATCH',
    body: patch,
  });
}

export type SleepRoutinePreset = NonNullable<CheckInConfig['sleepRoutinePreset']>;

export interface CheckInConfigPatchPayload {
  enabled?: boolean;
  intervalHours?: 1 | 2 | 4 | 8 | 12;
  gracePeriodMinutes?: number;
  sleepAware?: boolean;
  sleepStart?: string;
  sleepEnd?: string;
  sleepRoutinePreset?: SleepRoutinePreset;
  targetSleepHours?: number;
  timezone?: string;
  timezoneOffsetMinutes?: number;
  wakeUpCheckInEnabled?: boolean;
  notifyFamilyOnMiss?: boolean;
  notifyHospitalOnMiss?: boolean;
  whatsappAlertEnabled?: boolean;
}

export async function registerPushDeviceApi(
  userId: string,
  token: string
): Promise<ApiResult<null>> {
  return requestApi(`/api/users/${encodeURIComponent(userId)}/push-devices`, {
    method: 'POST',
    body: { token, platform: 'android' },
  });
}

export async function unregisterPushDeviceApi(
  userId: string,
  token: string
): Promise<ApiResult<null>> {
  return requestApi(`/api/users/${encodeURIComponent(userId)}/push-devices`, {
    method: 'DELETE',
    body: { token },
  });
}

export async function fetchCheckInDetailsApi(
  userId: string
): Promise<
  ApiResult<{
    config: CheckInConfig;
    currentlySleeping: boolean;
    events: CheckInEvent[];
  }>
> {
  return requestApi(`/api/users/${encodeURIComponent(userId)}/checkin`, {
    method: 'GET',
  });
}

export async function getCheckInStateApi(
  userId: string
): Promise<
  ApiResult<{
    config: CheckInConfig;
    currentlySleeping: boolean;
    events: CheckInEvent[];
  }>
> {
  return fetchCheckInDetailsApi(userId);
}

export async function updateCheckInConfigApi(
  userId: string,
  patch: CheckInConfigPatchPayload
): Promise<ApiResult<{ config: CheckInConfig }>> {
  return requestApi(`/api/users/${encodeURIComponent(userId)}/checkin/config`, {
    method: 'PUT',
    body: patch,
  });
}

export async function getPendingCheckInsApi(
  userId: string
): Promise<
  ApiResult<{
    pending: CheckInEvent[];
    currentlySleeping: boolean;
    config: CheckInConfig;
  }>
> {
  return requestApi(`/api/users/${encodeURIComponent(userId)}/checkins/pending`, {
    method: 'GET',
  });
}

export async function respondCheckInApi(
  userId: string,
  eventId?: string
): Promise<ApiResult<{ event: CheckInEvent }>> {
  return requestApi(`/api/users/${encodeURIComponent(userId)}/checkin/respond`, {
    method: 'POST',
    body: eventId ? { eventId } : {},
  });
}

export async function getRamadanApi(
  userId: string
): Promise<ApiResult<{ ramadan: RamadanSettings }>> {
  return requestApi(`/api/users/${encodeURIComponent(userId)}/ramadan`, {
    method: 'GET',
  });
}

export async function updateRamadanApi(
  userId: string,
  body: RamadanUpdatePayload
): Promise<ApiResult<{ ramadan: RamadanSettings }>> {
  return requestApi(`/api/users/${encodeURIComponent(userId)}/ramadan`, {
    method: 'PUT',
    body,
  });
}

export async function assessRamadanApi(
  userId: string,
  body: Omit<RamadanUpdatePayload, 'enabled'> & { enabled?: boolean }
): Promise<ApiResult<{ ramadan: RamadanSettings }>> {
  return updateRamadanApi(userId, { ...body, enabled: true });
}

export async function triggerSosApi(
  userId: string,
  payload: SosRequestPayload = {}
): Promise<ApiResult<SosDispatchResponse>> {
  return requestApi(`/api/sos/${encodeURIComponent(userId)}`, {
    method: 'POST',
    body: payload,
  });
}

export async function fetchAiChatHistoryApi(
  userId: string
): Promise<ApiResult<AiChatHistoryResponse>> {
  return requestApi(`/api/ai/${encodeURIComponent(userId)}/chat`, {
    method: 'GET',
  });
}

export async function clearAiChatHistoryApi(
  userId: string
): Promise<ApiResult<{ cleared: boolean }>> {
  return requestApi(`/api/ai/${encodeURIComponent(userId)}/chat`, {
    method: 'DELETE',
  });
}

export async function sendAiChatApi(
  userId: string,
  body: {
    message: string;
    history?: { role: 'user' | 'assistant'; content: string }[];
    locale?: 'en' | 'ar';
    imageBase64?: string;
    imageMimeType?: string;
  }
): Promise<ApiResult<AiChatApiResponse>> {
  return requestApi(`/api/ai/${encodeURIComponent(userId)}/chat`, {
    method: 'POST',
    body,
  });
}

export async function confirmAiProposedLogApi(
  userId: string,
  messageId: string,
  logIndex = 0
): Promise<ApiResult<ConfirmProposedLogApiResponse>> {
  return requestApi(
    `/api/ai/${encodeURIComponent(userId)}/chat/messages/${encodeURIComponent(messageId)}/confirm-log`,
    { method: 'POST', body: { logIndex } }
  );
}

export async function createPhotoUploadTicketApi(
  userId: string
): Promise<ApiResult<PhotoUploadTicketResponse>> {
  return requestApi(`/api/ai/${encodeURIComponent(userId)}/chat/upload-ticket`, {
    method: 'POST',
  });
}

export async function getPhotoUploadTicketApi(
  userId: string,
  ticketOrCode: string
): Promise<ApiResult<PhotoUploadTicketStatusResponse>> {
  return requestApi(
    `/api/ai/${encodeURIComponent(userId)}/chat/upload-ticket/${encodeURIComponent(ticketOrCode)}`,
    { method: 'GET' }
  );
}

export async function consumePhotoUploadTicketApi(
  userId: string,
  ticketOrCode: string
): Promise<ApiResult<ConsumePhotoUploadResponse>> {
  return requestApi(
    `/api/ai/${encodeURIComponent(userId)}/chat/upload-ticket/${encodeURIComponent(ticketOrCode)}/consume`,
    { method: 'POST' }
  );
}

export async function getCareThreadsApi(
  userId: string
): Promise<ApiResult<{ threads: CareThreadSummary[] }>> {
  return requestApi(`/api/care-chat/${encodeURIComponent(userId)}/threads`, { method: 'GET' });
}

export async function getCareMessagesApi(
  userId: string,
  hospitalId: string
): Promise<ApiResult<{ hospitalId: string; patientId: string; messages: CareMessage[]; unreadCount: number }>> {
  return requestApi(
    `/api/care-chat/${encodeURIComponent(userId)}/threads/${encodeURIComponent(hospitalId)}/messages`,
    { method: 'GET' }
  );
}

export async function sendCareMessageApi(
  userId: string,
  hospitalId: string,
  content: string
): Promise<ApiResult<{ message: CareMessage }>> {
  return requestApi(
    `/api/care-chat/${encodeURIComponent(userId)}/threads/${encodeURIComponent(hospitalId)}/messages`,
    { method: 'POST', body: { content } }
  );
}

export async function analyzeMealApi(
  userId: string,
  body: {
    description?: string;
    imageBase64?: string;
    mealType?: FoodLog['mealType'];
    customMealLabel?: string;
    locale?: 'en' | 'ar';
  }
): Promise<ApiResult<AnalyzeMealApiResponse>> {
  return requestApi(`/api/ai/${encodeURIComponent(userId)}/analyze-meal`, {
    method: 'POST',
    body,
  });
}
