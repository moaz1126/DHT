import type { HospitalStaffSession } from '@dht/types';

export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

export const TOKEN_STORAGE_KEY = 'dht_hospital_token';
export const SESSION_STORAGE_KEY = 'dht_hospital_session';

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export function extractApiErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== 'object') return fallback;
  const record = payload as Record<string, unknown>;

  if (typeof record.error === 'string' && record.error.trim()) {
    return record.error.trim();
  }

  if (record.error && typeof record.error === 'object') {
    const flattened = record.error as {
      formErrors?: unknown;
      fieldErrors?: Record<string, unknown>;
    };
    const parts: string[] = [];
    if (Array.isArray(flattened.formErrors)) {
      parts.push(...flattened.formErrors.filter((v): v is string => typeof v === 'string'));
    }
    if (flattened.fieldErrors && typeof flattened.fieldErrors === 'object') {
      for (const [field, errs] of Object.entries(flattened.fieldErrors)) {
        if (Array.isArray(errs) && errs.length > 0) {
          const msg = errs.find((v): v is string => typeof v === 'string');
          if (msg) parts.push(`${field}: ${msg}`);
        }
      }
    }
    if (parts.length > 0) return parts.join('; ');
  }

  if (typeof record.message === 'string' && record.message.trim()) {
    return record.message.trim();
  }

  return fallback;
}

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const token = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    return token && token.trim() ? token.trim() : null;
  } catch {
    return null;
  }
}

export function getStoredSession(): HospitalStaffSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HospitalStaffSession;
    if (parsed?.id && parsed?.email && parsed?.hospitalId) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveAuthSession(token: string, staff: HospitalStaffSession): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(staff));
  } catch {
    // ignore storage quota errors
  }
}

export function clearAuthSession(): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
    // Clean up any legacy localStorage keys from previous demo builds
    localStorage.removeItem('dht_hospital_session');
    localStorage.removeItem('dht_hospital_patients_v2');
  } catch {
    // ignore storage errors
  }
}

export interface ApiFetchOptions extends RequestInit {
  token?: string | null;
  onUnauthorized?: () => void;
}

/**
 * Authenticated JSON fetch helper against NEXT_PUBLIC_API_URL.
 * Automatically attaches Authorization: Bearer <token> and handles HTTP 401 clean sign-out.
 */
export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { token, onUnauthorized, headers: initHeaders, body, ...rest } = options;
  const resolvedToken = token ?? getStoredToken();
  const headers = new Headers(initHeaders);

  if (body && !(body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (resolvedToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${resolvedToken}`);
  }

  const url = path.startsWith('http') ? path : `${API_URL}${path}`;
  const res = await fetch(url, {
    ...rest,
    headers,
    body,
  });

  const payload = await res.json().catch(() => null);

  if (res.status === 401) {
    onUnauthorized?.();
    throw new ApiError(401, extractApiErrorMessage(payload, 'Session expired or unauthorized'), payload);
  }

  if (!res.ok) {
    throw new ApiError(
      res.status,
      extractApiErrorMessage(payload, `API request failed (${res.status})`),
      payload
    );
  }

  return payload as T;
}
