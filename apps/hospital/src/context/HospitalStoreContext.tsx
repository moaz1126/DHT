'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { io } from 'socket.io-client';
import type {
  ActivityLevel,
  Alert,
  AlertLevel,
  AlertTriggerSource,
  CareThreadSummary,
  Condition,
  DiabetesType,
  EmergencyContact,
  FastingStatus,
  HealthReading,
  HospitalAiChatHistoryResponse,
  HospitalAiChatMessageInput,
  HospitalAiChatResponse,
  HospitalAiCommandProposal,
  HospitalStaffSession,
  Medication,
  NationalIdType,
  NotificationDeliveryResult,
  PatientRiskSummary,
  StaffPermission,
  UserProfile,
} from '@dht/types';
import {
  API_URL,
  ApiError,
  apiFetch,
  clearAuthSession,
  extractApiErrorMessage,
  getStoredSession,
  getStoredToken,
  saveAuthSession,
} from '@/lib/apiClient';
import { normalizePatientSummary, type ExtendedPatient } from '@/lib/demoData';
import { useI18n } from '@/i18n/I18nContext';

export type HospitalAlert = Alert & { patientName: string; phone?: string };

export const TAB_SELECTED_PATIENT_KEY = 'dht_hospital_tab_selected_patient';

export interface PatientUpdatedSocketPayload {
  userId: string;
  kind: string;
  updatedAt: string;
}

function getStoredSelectedPatientId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.sessionStorage.getItem(TAB_SELECTED_PATIENT_KEY);
    return value && value.trim() ? value.trim() : null;
  } catch {
    return null;
  }
}

function saveStoredSelectedPatientId(patientId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (patientId && patientId.trim()) {
      window.sessionStorage.setItem(TAB_SELECTED_PATIENT_KEY, patientId.trim());
    } else {
      window.sessionStorage.removeItem(TAB_SELECTED_PATIENT_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function cleanupStaleLocalStorageKeys(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('dht_hospital_patients_v2');
    localStorage.removeItem('dht_hospital_session');
    localStorage.removeItem(TAB_SELECTED_PATIENT_KEY);
    localStorage.removeItem('dht_hospital_selected_patient');
  } catch {
    // ignore storage errors
  }
}

export interface SosTriggerPayload {
  sosId: string;
  userId: string;
  alert: Alert;
  location?: {
    latitude: number;
    longitude: number;
    accuracyMeters?: number;
  };
  createdAt: string;
}

export interface ActiveSosBanner {
  sosId: string;
  alertId: string;
  alertLevel: AlertLevel;
  alertType: Alert['type'];
  triggerSource?: AlertTriggerSource;
  familyNotified: boolean;
  familyNotifiedAt?: string;
  familyNotifiedBy?: string;
  userId: string;
  patientName: string;
  patientNameAr?: string;
  phone?: string;
  message: string;
  messageAr?: string;
  location?: {
    latitude: number;
    longitude: number;
    accuracyMeters?: number;
  };
  mapsLink?: string;
  createdAt: string;
}

export interface PingFamilyOptions {
  contactId?: string;
  alertId?: string;
  message?: string;
  level?: AlertLevel;
  markManualDispatched?: boolean;
}

export interface PingFamilyResponse {
  patientId: string;
  deliveries: NotificationDeliveryResult[];
  anySent: boolean;
  sentCount: number;
  pendingCount: number;
  simulatedCount: number;
  failedCount: number;
  updatedAlert?: Alert;
}

export interface CreatePatientPayload {
  id?: string;
  email: string;
  password?: string;
  name: string;
  nameAr?: string;
  phone?: string;
  whatsapp?: string;
  mrn?: string;
  nationalId?: string;
  idType?: NationalIdType;
  gender?: 'male' | 'female';
  dateOfBirth?: string;
  bloodType?: string;
  city?: string;
  timezone?: string;
  timezoneOffsetMinutes?: number;
  age: number;
  weight: number;
  height: number;
  activityLevel?: ActivityLevel;
  conditions: Condition[];
  diabetesType?: DiabetesType;
  allergies?: string[];
  insuranceProvider?: string;
  language?: 'en' | 'ar';
  medications?: (Omit<Medication, 'id'> & { id?: string })[];
  emergencyContacts?: (Omit<EmergencyContact, 'id'> & { id?: string })[];
  initialReading?: {
    bpSystolic?: number;
    bpDiastolic?: number;
    bpm?: number;
    restingBpm?: number;
    glucoseMgDl?: number;
    spo2?: number;
    steps?: number;
    activityLevel?: ActivityLevel;
    fastingStatus?: FastingStatus;
    notes?: string;
  };
  initialSleep?: {
    startTime: string;
    endTime: string;
    durationMinutes: number;
    efficiencyPercent?: number;
    score?: number;
  };
  ramadan?: {
    enabled: boolean;
    suhoorTime?: string;
    iftarTime?: string;
    recommended?: boolean;
    reasoning?: string;
  };
}

export interface StaffProfilePatch {
  name?: string;
  title?: string;
  department?: string;
  email?: string;
}

export interface UpdatePatientProfilePayload {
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
  insuranceProvider?: string | null;
  diabetesType?: DiabetesType | null;
  conditions?: Condition[];
  allergies?: string[];
  medications?: (Omit<Medication, 'id'> & { id?: string })[];
  ramadanMode?: boolean;
}

export interface CreateStaffMemberPayload {
  email: string;
  password: string;
  name: string;
  title: string;
  department: string;
  role: HospitalStaffSession['role'];
  permissions?: StaffPermission[];
}

export interface UpdateStaffMemberPayload {
  email?: string;
  password?: string;
  name?: string;
  title?: string;
  department?: string;
  role?: HospitalStaffSession['role'];
  permissions?: StaffPermission[];
  active?: boolean;
}

interface HospitalStoreValue {
  staffSession: HospitalStaffSession | null;
  token: string | null;
  sessionHydrated: boolean;
  initialDataLoaded: boolean;
  patients: ExtendedPatient[];
  alerts: HospitalAlert[];
  selectedPatientId: string | null;
  selectPatient: (patientId: string | null) => void;
  loading: boolean;
  apiError: string | null;
  wsConnected: boolean;
  lastSyncedAt: string | null;
  patientDataTick: number;
  lastPatientUpdate: PatientUpdatedSocketPayload | null;
  addModalOpen: boolean;
  activeSosAlert: ActiveSosBanner | null;
  alertPingResults: Record<string, PingFamilyResponse>;
  careUnreadCount: number;
  refreshCareUnread: () => Promise<void>;
  clearAlertPingResult: (alertId: string) => void;
  setAddModalOpen: (open: boolean) => void;
  dismissSosAlert: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  demoSignIn: (email: string) => Promise<void>;
  signOut: () => void;
  refreshData: (options?: { silent?: boolean }) => Promise<void>;
  refreshStaffProfile: () => Promise<HospitalStaffSession | null>;
  updateStaffProfile: (patch: StaffProfilePatch) => Promise<HospitalStaffSession>;
  changeStaffPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  acknowledgeAlert: (alertId: string) => Promise<void>;
  addPhysicianNote: (patientId: string, noteText: string) => Promise<void>;
  addEmergencyContact: (
    patientId: string,
    contact: Omit<EmergencyContact, 'id'> & { id?: string }
  ) => Promise<void>;
  pingFamily: (
    patientId: string,
    options?: string | PingFamilyOptions
  ) => Promise<PingFamilyResponse>;
  createCustomer: (payload: CreatePatientPayload) => Promise<ExtendedPatient>;
  updatePatientProfile: (
    patientId: string,
    patch: UpdatePatientProfilePayload
  ) => Promise<ExtendedPatient>;
  fetchPatientDetail: (
    patientId: string
  ) => Promise<{ patient: ExtendedPatient; readings: HealthReading[] } | null>;
  getHospitalWhatsAppNumber: () => Promise<string>;
  updateHospitalWhatsAppNumber: (contactWhatsapp: string) => Promise<string>;
  listStaff: () => Promise<HospitalStaffSession[]>;
  createStaffMember: (payload: CreateStaffMemberPayload) => Promise<HospitalStaffSession>;
  updateStaffMember: (
    staffId: string,
    payload: UpdateStaffMemberPayload
  ) => Promise<HospitalStaffSession>;
  deactivateStaffMember: (staffId: string) => Promise<HospitalStaffSession | null>;
  removePatientFromPanel: (patientId: string) => Promise<void>;
  loadGlobalHospitalAiHistory: () => Promise<HospitalAiChatHistoryResponse>;
  clearGlobalHospitalAiHistory: () => Promise<void>;
  loadPatientHospitalAiHistory: (patientId: string) => Promise<HospitalAiChatHistoryResponse>;
  clearPatientHospitalAiHistory: (patientId: string) => Promise<void>;
  askGlobalHospitalAi: (
    message: string,
    history: HospitalAiChatMessageInput[],
    locale: 'en' | 'ar'
  ) => Promise<HospitalAiChatResponse>;
  askPatientHospitalAi: (
    patientId: string,
    message: string,
    history: HospitalAiChatMessageInput[],
    locale: 'en' | 'ar'
  ) => Promise<HospitalAiChatResponse>;
  executeHospitalAiCommand: (params: {
    command: HospitalAiCommandProposal;
    mode: 'global' | 'patient';
    patientId?: string;
    messageId?: string;
  }) => Promise<Record<string, unknown>>;
  getPatientById: (patientId: string) => ExtendedPatient | undefined;
}

const HospitalStoreContext = createContext<HospitalStoreValue | null>(null);

function playEmergencyAudioChime(): void {
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const tones = [880, 1046.5, 880];

    tones.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.18);
      gain.gain.setValueAtTime(0.001, now + idx * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.18 + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.18);
      osc.stop(now + idx * 0.18 + 0.16);
    });

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1000);
  } catch {
    // Ignore Web Audio autoplay/platform restrictions
  }
}

export function HospitalStoreProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || '/';
  const { localePath } = useI18n();

  const [staffSession, setStaffSession] = useState<HospitalStaffSession | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [sessionHydrated, setSessionHydrated] = useState(false);
  const [initialDataLoaded, setInitialDataLoaded] = useState(false);
  const [patients, setPatients] = useState<ExtendedPatient[]>([]);
  const [alerts, setAlerts] = useState<HospitalAlert[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [patientDataTick, setPatientDataTick] = useState(0);
  const [lastPatientUpdate, setLastPatientUpdate] = useState<PatientUpdatedSocketPayload | null>(
    null
  );
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [activeSosAlert, setActiveSosAlert] = useState<ActiveSosBanner | null>(null);
  const [alertPingResults, setAlertPingResults] = useState<Record<string, PingFamilyResponse>>({});
  const [careUnreadCount, setCareUnreadCount] = useState(0);

  const patientsRef = useRef<ExtendedPatient[]>([]);
  useEffect(() => {
    patientsRef.current = patients;
  }, [patients]);

  const selectedPatientIdRef = useRef<string | null>(null);
  const activeAuthRef = useRef<{ hospitalId: string | null; token: string | null }>({
    hospitalId: null,
    token: null,
  });
  useEffect(() => {
    activeAuthRef.current = {
      hospitalId: staffSession?.hospitalId ?? null,
      token,
    };
  }, [staffSession?.hospitalId, token]);

  const inFlightRefreshPromiseRef = useRef<Promise<void> | null>(null);
  const queuedSilentRefreshRef = useRef(false);
  const lastVisibilitySyncMsRef = useRef(0);

  const selectPatient = useCallback((patientId: string | null) => {
    const normalized = patientId?.trim() || null;
    if (selectedPatientIdRef.current === normalized) {
      saveStoredSelectedPatientId(normalized);
      return;
    }
    selectedPatientIdRef.current = normalized;
    setSelectedPatientId(normalized);
    saveStoredSelectedPatientId(normalized);
  }, []);

  // Hydrate auth token, staff session, and tab-scoped selected patient strictly from sessionStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      cleanupStaleLocalStorageKeys();
      const storedToken = getStoredToken();
      const storedStaff = getStoredSession();
      if (storedToken && storedStaff) {
        activeAuthRef.current = {
          hospitalId: storedStaff.hospitalId,
          token: storedToken,
        };
        setToken(storedToken);
        setStaffSession(storedStaff);
        const storedSelected = getStoredSelectedPatientId();
        selectedPatientIdRef.current = storedSelected;
        setSelectedPatientId(storedSelected);
      } else {
        clearAuthSession();
        saveStoredSelectedPatientId(null);
      }
      setSessionHydrated(true);
    }
  }, []);

  const signOut = useCallback(() => {
    clearAuthSession();
    cleanupStaleLocalStorageKeys();
    saveStoredSelectedPatientId(null);
    activeAuthRef.current = { hospitalId: null, token: null };
    selectedPatientIdRef.current = null;
    queuedSilentRefreshRef.current = false;
    setToken(null);
    setStaffSession(null);
    setInitialDataLoaded(false);
    setPatients([]);
    setAlerts([]);
    setSelectedPatientId(null);
    setLoading(false);
    setApiError(null);
    setActiveSosAlert(null);
    setAlertPingResults({});
    setWsConnected(false);
    setLastSyncedAt(null);
    setPatientDataTick(0);
    setLastPatientUpdate(null);
    router.replace(localePath('/login'));
  }, [router, localePath]);

  const signOutRef = useRef(signOut);
  useEffect(() => {
    signOutRef.current = signOut;
  }, [signOut]);

  const refreshCareUnread = useCallback(async () => {
    if (!staffSession?.hospitalId || !token) {
      setCareUnreadCount(0);
      return;
    }
    try {
      const res = await apiFetch<{ threads: CareThreadSummary[] }>(
        `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/care-threads`,
        { token, onUnauthorized: () => signOutRef.current() }
      );
      setCareUnreadCount(
        (res.threads ?? []).reduce((sum, thread) => sum + thread.unreadCount, 0)
      );
    } catch {
      // Keep the previous badge count on transient failures.
    }
  }, [staffSession?.hospitalId, token]);

  const refreshCareUnreadRef = useRef(refreshCareUnread);
  useEffect(() => {
    refreshCareUnreadRef.current = refreshCareUnread;
  }, [refreshCareUnread]);

  useEffect(() => {
    if (!sessionHydrated || !staffSession?.hospitalId || !token) {
      setCareUnreadCount(0);
      return;
    }
    void refreshCareUnreadRef.current();
  }, [sessionHydrated, staffSession?.hospitalId, token]);

  const refreshData = useCallback(
    async (options?: { silent?: boolean }) => {
      const reqHospitalId = staffSession?.hospitalId;
      const reqToken = token;
      if (!reqHospitalId || !reqToken) return;

      if (inFlightRefreshPromiseRef.current) {
        queuedSilentRefreshRef.current = true;
        return inFlightRefreshPromiseRef.current;
      }

      const silent = Boolean(options?.silent);
      if (!silent) {
        setLoading(true);
        setApiError(null);
      }

      const run = (async () => {
        try {
          const hospitalId = encodeURIComponent(reqHospitalId);
          const [patientsRes, alertsRes] = await Promise.all([
            apiFetch<{ patients: PatientRiskSummary[] }>(`/api/hospitals/${hospitalId}/patients`, {
              token: reqToken,
              onUnauthorized: () => signOutRef.current(),
            }),
            apiFetch<{ alerts: (Alert & { patientName: string })[] }>(
              `/api/hospitals/${hospitalId}/alerts`,
              {
                token: reqToken,
                onUnauthorized: () => signOutRef.current(),
              }
            ),
          ]);

          if (
            activeAuthRef.current.token !== reqToken ||
            activeAuthRef.current.hospitalId !== reqHospitalId
          ) {
            return;
          }

          const normalizedPatients = (patientsRes.patients ?? []).map(normalizePatientSummary);
          const byId = new Map(normalizedPatients.map((p) => [p.userId, p]));
          const mappedAlerts: HospitalAlert[] = (alertsRes.alerts ?? []).map((a) => ({
            ...a,
            familyNotified: Boolean(a.familyNotified),
            phone: byId.get(a.userId)?.phone,
          }));

          setPatients(normalizedPatients);
          setAlerts(mappedAlerts);
          setActiveSosAlert((prev) => {
            if (!prev) return prev;
            const liveAlert = mappedAlerts.find((a) => a.id === prev.alertId);
            if (!liveAlert) return prev;
            return {
              ...prev,
              familyNotified: Boolean(liveAlert.familyNotified),
              familyNotifiedAt: liveAlert.familyNotifiedAt,
              familyNotifiedBy: liveAlert.familyNotifiedBy,
              triggerSource: liveAlert.triggerSource ?? prev.triggerSource,
            };
          });
          setApiError(null);
          setLastSyncedAt(new Date().toISOString());
          setPatientDataTick((tick) => tick + 1);

          // Silently prune stale tab-cached patientId if no longer in hospital cohort
          const activeSelected = selectedPatientIdRef.current;
          if (activeSelected && !normalizedPatients.some((p) => p.userId === activeSelected)) {
            selectedPatientIdRef.current = null;
            setSelectedPatientId(null);
            saveStoredSelectedPatientId(null);
          }
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            return;
          }
          if (
            !silent &&
            activeAuthRef.current.token === reqToken &&
            activeAuthRef.current.hospitalId === reqHospitalId
          ) {
            setApiError(err instanceof Error ? err.message : 'Unable to fetch hospital telemetry');
          }
        } finally {
          inFlightRefreshPromiseRef.current = null;
          const stillSameSession =
            activeAuthRef.current.token === reqToken &&
            activeAuthRef.current.hospitalId === reqHospitalId;
          if (stillSameSession) {
            setInitialDataLoaded(true);
          }
          if (!silent) {
            setLoading(false);
          }
          if (queuedSilentRefreshRef.current) {
            queuedSilentRefreshRef.current = false;
            if (stillSameSession) {
              void refreshDataRef.current({ silent: true });
            }
          }
        }
      })();

      inFlightRefreshPromiseRef.current = run;
      return run;
    },
    [staffSession?.hospitalId, token]
  );

  const refreshDataRef = useRef(refreshData);
  useEffect(() => {
    refreshDataRef.current = refreshData;
  }, [refreshData]);

  // Fetch live hospital data as soon as authenticated session is ready
  useEffect(() => {
    if (!sessionHydrated || !staffSession?.hospitalId || !token) return;
    void refreshData({ silent: false });
  }, [sessionHydrated, staffSession?.hospitalId, token, refreshData]);

  // Automatic silent background live sync (8s polling while visible + focus/visibility re-sync)
  useEffect(() => {
    if (!sessionHydrated || !staffSession?.hospitalId || !token) return;

    const triggerVisibilitySync = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastVisibilitySyncMsRef.current < 1500) return;
      lastVisibilitySyncMsRef.current = now;
      void refreshDataRef.current({ silent: true });
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshDataRef.current({ silent: true });
      }
    }, 8_000);

    window.addEventListener('focus', triggerVisibilitySync);
    document.addEventListener('visibilitychange', triggerVisibilitySync);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', triggerVisibilitySync);
      document.removeEventListener('visibilitychange', triggerVisibilitySync);
    };
  }, [sessionHydrated, staffSession?.hospitalId, token]);

  // App Router auth guard
  useEffect(() => {
    if (!sessionHydrated) return;
    const isLoginRoute = pathname.endsWith('/login');
    const isAuthenticated = Boolean(staffSession && token);
    if (!isAuthenticated && !isLoginRoute) {
      router.replace(localePath('/login'));
    } else if (isAuthenticated && isLoginRoute) {
      router.replace(localePath('/'));
    }
  }, [sessionHydrated, staffSession, token, pathname, router, localePath]);

  // Live Socket.IO subscription while signed in (do NOT include patients in deps)
  useEffect(() => {
    if (!staffSession?.hospitalId || !token) return;

    let patientUpdateTimer: number | null = null;

    const socket = io(API_URL, {
      auth: { token },
      autoConnect: true,
      reconnectionAttempts: 10,
    });

    socket.on('connect', () => {
      setWsConnected(true);
      socket.emit('join:hospital', staffSession.hospitalId);
    });

    socket.on('disconnect', () => {
      setWsConnected(false);
    });

    socket.on('connect_error', () => {
      setWsConnected(false);
    });

    socket.on('auth:error', () => {
      setWsConnected(false);
    });

    socket.on('alert:new', (incoming: Alert) => {
      const owner = patientsRef.current.find((p) => p.userId === incoming.userId);
      setAlerts((prev) => {
        if (prev.some((a) => a.id === incoming.id)) return prev;
        return [
          {
            ...incoming,
            patientName: owner?.name || 'Monitored Patient',
            phone: owner?.phone,
          },
          ...prev,
        ];
      });
      setPatients((prev) =>
        prev.map((p) => {
          if (p.userId !== incoming.userId) return p;
          if (p.activeAlerts.some((a) => a.id === incoming.id)) return p;
          return {
            ...p,
            activeAlerts: [incoming, ...p.activeAlerts],
          };
        })
      );
      setLastSyncedAt(new Date().toISOString());
      setPatientDataTick((tick) => tick + 1);
    });

    socket.on('sos:triggered', (payload: SosTriggerPayload) => {
      playEmergencyAudioChime();
      const owner = patientsRef.current.find((p) => p.userId === payload.userId);
      const mapsLink = payload.location
        ? `https://maps.google.com/?q=${payload.location.latitude},${payload.location.longitude}`
        : undefined;

      setActiveSosAlert({
        sosId: payload.sosId,
        alertId: payload.alert.id,
        alertLevel: payload.alert.level,
        alertType: payload.alert.type,
        triggerSource: payload.alert.triggerSource ?? 'manual_sos_button',
        familyNotified: Boolean(payload.alert.familyNotified),
        familyNotifiedAt: payload.alert.familyNotifiedAt,
        familyNotifiedBy: payload.alert.familyNotifiedBy,
        userId: payload.userId,
        patientName: owner?.name || '',
        patientNameAr: owner?.nameAr,
        phone: owner?.phone,
        message: payload.alert.message,
        messageAr: payload.alert.messageAr,
        location: payload.location,
        mapsLink,
        createdAt: payload.createdAt,
      });

      setAlerts((prev) => {
        if (prev.some((a) => a.id === payload.alert.id)) return prev;
        return [
          {
            ...payload.alert,
            patientName: owner?.name || 'Monitored Patient',
            phone: owner?.phone,
          },
          ...prev,
        ];
      });
      setPatients((prev) =>
        prev.map((p) => {
          if (p.userId !== payload.userId) return p;
          if (p.activeAlerts.some((a) => a.id === payload.alert.id)) return p;
          return {
            ...p,
            activeAlerts: [payload.alert, ...p.activeAlerts],
          };
        })
      );

      setLastSyncedAt(payload.createdAt || new Date().toISOString());
      setPatientDataTick((tick) => tick + 1);
      void refreshDataRef.current({ silent: true });
    });

    socket.on('patient:updated', (payload: PatientUpdatedSocketPayload) => {
      if (!payload?.userId) return;
      setLastPatientUpdate(payload);
      setLastSyncedAt(payload.updatedAt || new Date().toISOString());
      setPatientDataTick((tick) => tick + 1);
      if (patientUpdateTimer !== null) {
        window.clearTimeout(patientUpdateTimer);
      }
      patientUpdateTimer = window.setTimeout(() => {
        patientUpdateTimer = null;
        void refreshDataRef.current({ silent: true });
      }, 250);
    });

    socket.on('care:message', () => {
      void refreshCareUnreadRef.current();
    });

    return () => {
      if (patientUpdateTimer !== null) {
        window.clearTimeout(patientUpdateTimer);
      }
      socket.disconnect();
      setWsConnected(false);
    };
  }, [staffSession?.hospitalId, token]);

  async function signIn(email: string, password: string): Promise<void> {
    const res = await fetch(`${API_URL}/api/auth/staff/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
    });
    const payload = await res.json().catch(() => null);

    if (!res.ok) {
      throw new ApiError(
        res.status,
        extractApiErrorMessage(payload, 'Invalid hospital credentials'),
        payload
      );
    }

    const data = payload as { staff?: HospitalStaffSession; token?: string };
    if (!data?.staff || !data?.token) {
      throw new Error('Server response missing staff session or auth token');
    }

    saveAuthSession(data.token, data.staff);
    selectPatient(null);
    activeAuthRef.current = { hospitalId: data.staff.hospitalId, token: data.token };
    setInitialDataLoaded(false);
    setLastSyncedAt(null);
    setPatientDataTick(0);
    setLastPatientUpdate(null);
    setToken(data.token);
    setStaffSession(data.staff);
    setApiError(null);
    router.replace(localePath('/'));
  }

  async function demoSignIn(email: string): Promise<void> {
    const res = await fetch(`${API_URL}/api/auth/staff/demo-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    });
    const payload = await res.json().catch(() => null);

    if (!res.ok) {
      throw new ApiError(
        res.status,
        extractApiErrorMessage(payload, 'Unable to sign in with dev staff account'),
        payload
      );
    }

    const data = payload as { staff?: HospitalStaffSession; token?: string };
    if (!data?.staff || !data?.token) {
      throw new Error('Server response missing staff session or auth token');
    }

    saveAuthSession(data.token, data.staff);
    selectPatient(null);
    activeAuthRef.current = { hospitalId: data.staff.hospitalId, token: data.token };
    setInitialDataLoaded(false);
    setLastSyncedAt(null);
    setPatientDataTick(0);
    setLastPatientUpdate(null);
    setToken(data.token);
    setStaffSession(data.staff);
    setApiError(null);
    router.replace(localePath('/'));
  }

  const refreshStaffProfile = useCallback(async (): Promise<HospitalStaffSession | null> => {
    const activeToken = token ?? getStoredToken();
    if (!activeToken) return null;

    const res = await apiFetch<{ staff: HospitalStaffSession }>('/api/auth/staff/me', {
      token: activeToken,
      onUnauthorized: () => signOutRef.current(),
    });

    if (res?.staff) {
      saveAuthSession(getStoredToken() ?? activeToken, res.staff);
      setStaffSession(res.staff);
      return res.staff;
    }
    return null;
  }, [token]);

  async function updateStaffProfile(patch: StaffProfilePatch): Promise<HospitalStaffSession> {
    if (!token) {
      throw new Error('Hospital staff session required');
    }

    const res = await apiFetch<{ staff: HospitalStaffSession; token: string }>(
      '/api/auth/staff/me',
      {
        method: 'PATCH',
        token,
        onUnauthorized: signOut,
        body: JSON.stringify(patch),
      }
    );

    if (!res?.staff || !res?.token) {
      throw new Error('Server response missing staff session or auth token');
    }

    saveAuthSession(res.token, res.staff);
    setToken(res.token);
    setStaffSession(res.staff);
    return res.staff;
  }

  async function changeStaffPassword(currentPassword: string, newPassword: string): Promise<void> {
    if (!token) {
      throw new Error('Hospital staff session required');
    }

    try {
      await apiFetch<{ updated: boolean }>('/api/auth/staff/change-password', {
        method: 'POST',
        token,
        body: JSON.stringify({ currentPassword, newPassword }),
      });
    } catch (err) {
      // Only sign out if the auth token itself is invalid/expired, not when currentPassword is wrong (401)
      if (
        err instanceof ApiError &&
        err.status === 401 &&
        /authentication required|invalid or expired authentication token/i.test(err.message)
      ) {
        signOut();
      }
      throw err;
    }
  }

  async function listStaff(): Promise<HospitalStaffSession[]> {
    if (!staffSession?.hospitalId || !token) {
      throw new Error('Hospital staff session required');
    }
    const res = await apiFetch<{ staff: HospitalStaffSession[] }>(
      `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/staff`,
      { token, onUnauthorized: signOut }
    );
    return res.staff ?? [];
  }

  async function getHospitalWhatsAppNumber(): Promise<string> {
    if (!staffSession?.hospitalId || !token) {
      throw new Error('Hospital staff session required');
    }
    const res = await apiFetch<{ contactWhatsapp: string }>(
      `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/settings/whatsapp`,
      { token, onUnauthorized: signOut }
    );
    return res.contactWhatsapp;
  }

  async function updateHospitalWhatsAppNumber(contactWhatsapp: string): Promise<string> {
    if (!staffSession?.hospitalId || !token) {
      throw new Error('Hospital staff session required');
    }
    const res = await apiFetch<{ contactWhatsapp: string }>(
      `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/settings/whatsapp`,
      {
        method: 'PATCH',
        token,
        onUnauthorized: signOut,
        body: JSON.stringify({ contactWhatsapp }),
      }
    );
    return res.contactWhatsapp;
  }

  async function createStaffMember(
    payload: CreateStaffMemberPayload
  ): Promise<HospitalStaffSession> {
    if (!staffSession?.hospitalId || !token) {
      throw new Error('Hospital staff session required');
    }
    const res = await apiFetch<{ staff: HospitalStaffSession }>(
      `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/staff`,
      {
        method: 'POST',
        token,
        onUnauthorized: signOut,
        body: JSON.stringify(payload),
      }
    );
    return res.staff;
  }

  async function updateStaffMember(
    staffId: string,
    payload: UpdateStaffMemberPayload
  ): Promise<HospitalStaffSession> {
    if (!staffSession?.hospitalId || !token) {
      throw new Error('Hospital staff session required');
    }
    const res = await apiFetch<{ staff: HospitalStaffSession }>(
      `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/staff/${encodeURIComponent(staffId)}`,
      {
        method: 'PATCH',
        token,
        onUnauthorized: signOut,
        body: JSON.stringify(payload),
      }
    );
    return res.staff;
  }

  async function deactivateStaffMember(
    staffId: string
  ): Promise<HospitalStaffSession | null> {
    if (!staffSession?.hospitalId || !token) {
      throw new Error('Hospital staff session required');
    }
    const res = await apiFetch<{ staff: HospitalStaffSession | null }>(
      `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/staff/${encodeURIComponent(staffId)}`,
      { method: 'DELETE', token, onUnauthorized: signOut }
    );
    return res.staff ?? null;
  }

  async function removePatientFromPanel(patientId: string): Promise<void> {
    if (!staffSession?.hospitalId || !token) {
      throw new Error('Hospital staff session required');
    }
    await apiFetch<{ ok: boolean }>(
      `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/patients/${encodeURIComponent(patientId)}/link`,
      { method: 'DELETE', token, onUnauthorized: signOut }
    );
    setPatients((prev) => prev.filter((p) => p.userId !== patientId));
    setAlerts((prev) => prev.filter((a) => a.userId !== patientId));
    if (selectedPatientIdRef.current === patientId) {
      selectPatient(null);
    }
  }

  async function acknowledgeAlert(alertId: string): Promise<void> {
    if (!token) return;
    const res = await apiFetch<{ alert: Alert }>(
      `/api/hospitals/alerts/${encodeURIComponent(alertId)}/acknowledge`,
      {
        method: 'POST',
        token,
        onUnauthorized: signOut,
      }
    );

    const updated = res.alert;
    setAlerts((prev) =>
      prev.map((a) =>
        a.id === alertId
          ? {
              ...a,
              ...updated,
            }
          : a
      )
    );
    setPatients((prev) =>
      prev.map((p) =>
        p.userId === updated.userId
          ? {
              ...p,
              activeAlerts: p.activeAlerts.filter((a) => a.id !== alertId),
            }
          : p
      )
    );
  }

  async function addPhysicianNote(patientId: string, noteText: string): Promise<void> {
    if (!staffSession?.hospitalId || !token) {
      throw new Error('Hospital staff session required');
    }

    const res = await apiFetch<{
      id: string;
      author: string;
      text: string;
      createdAt: string;
      note?: { id: string; author: string; text: string; createdAt: string };
    }>(
      `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/patients/${encodeURIComponent(patientId)}/notes`,
      {
        method: 'POST',
        token,
        onUnauthorized: signOut,
        body: JSON.stringify({ text: noteText, note: noteText }),
      }
    );

    const newNote = res.note ?? {
      id: res.id,
      author: res.author,
      text: res.text,
      createdAt: res.createdAt,
    };

    setPatients((prev) =>
      prev.map((p) =>
        p.userId === patientId
          ? {
              ...p,
              notes: [newNote, ...p.notes],
            }
          : p
      )
    );
  }

  async function addEmergencyContact(
    patientId: string,
    contact: Omit<EmergencyContact, 'id'> & { id?: string }
  ): Promise<void> {
    if (!staffSession?.hospitalId || !token) {
      throw new Error('Hospital staff session required');
    }

    const res = await apiFetch<{
      contact: EmergencyContact;
      emergencyContacts: EmergencyContact[];
    }>(
      `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/patients/${encodeURIComponent(patientId)}/contacts`,
      {
        method: 'POST',
        token,
        onUnauthorized: signOut,
        body: JSON.stringify(contact),
      }
    );

    setPatients((prev) =>
      prev.map((p) =>
        p.userId === patientId
          ? {
              ...p,
              emergencyContacts: res.emergencyContacts,
            }
          : p
      )
    );
  }

  function applySyncedAlertUpdate(updatedAlert: Alert): void {
    const owner = patientsRef.current.find((p) => p.userId === updatedAlert.userId);
    setAlerts((prev) => {
      const exists = prev.some((a) => a.id === updatedAlert.id);
      if (exists) {
        return prev.map((a) => (a.id === updatedAlert.id ? { ...a, ...updatedAlert } : a));
      }
      return [
        {
          ...updatedAlert,
          patientName: owner?.name || 'Monitored Patient',
          phone: owner?.phone,
        },
        ...prev,
      ];
    });
    setPatients((prev) =>
      prev.map((p) => {
        if (p.userId !== updatedAlert.userId) return p;
        const exists = p.activeAlerts.some((a) => a.id === updatedAlert.id);
        if (exists) {
          return {
            ...p,
            activeAlerts: updatedAlert.acknowledgedAt
              ? p.activeAlerts.filter((a) => a.id !== updatedAlert.id)
              : p.activeAlerts.map((a) =>
                  a.id === updatedAlert.id ? { ...a, ...updatedAlert } : a
                ),
          };
        }
        return updatedAlert.acknowledgedAt
          ? p
          : { ...p, activeAlerts: [updatedAlert, ...p.activeAlerts] };
      })
    );
    setActiveSosAlert((prev) => {
      if (!prev || prev.alertId !== updatedAlert.id) return prev;
      return {
        ...prev,
        familyNotified: Boolean(updatedAlert.familyNotified),
        familyNotifiedAt: updatedAlert.familyNotifiedAt,
        familyNotifiedBy: updatedAlert.familyNotifiedBy,
        triggerSource: updatedAlert.triggerSource ?? prev.triggerSource,
      };
    });
  }

  async function pingFamily(
    patientId: string,
    options?: string | PingFamilyOptions
  ): Promise<PingFamilyResponse> {
    if (!staffSession?.hospitalId || !token) {
      throw new Error('Hospital staff session required');
    }

    const opts: PingFamilyOptions =
      typeof options === 'string' ? { contactId: options } : options ?? {};

    const bodyPayload: Record<string, unknown> = {};
    if (opts.contactId) bodyPayload.contactId = opts.contactId;
    if (opts.alertId) bodyPayload.alertId = opts.alertId;
    if (opts.message) bodyPayload.message = opts.message;
    if (opts.level) bodyPayload.level = opts.level;
    if (opts.markManualDispatched !== undefined) {
      bodyPayload.markManualDispatched = opts.markManualDispatched;
    }

    const res = await apiFetch<PingFamilyResponse>(
      `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/patients/${encodeURIComponent(patientId)}/ping-family`,
      {
        method: 'POST',
        token,
        onUnauthorized: signOut,
        body: JSON.stringify(bodyPayload),
      }
    );

    if (opts.alertId) {
      const targetAlertId = opts.alertId;
      setAlertPingResults((prev) => {
        const previous = prev[targetAlertId];
        const mergedDeliveries =
          opts.markManualDispatched && (!res.deliveries || res.deliveries.length === 0) && previous?.deliveries?.length
            ? previous.deliveries
            : res.deliveries ?? [];
        return {
          ...prev,
          [targetAlertId]: {
            ...res,
            deliveries: mergedDeliveries,
          },
        };
      });
    }

    if (res.updatedAlert) {
      applySyncedAlertUpdate(res.updatedAlert);
    } else if (opts.alertId && (res.anySent || opts.markManualDispatched)) {
      const targetAlertId = opts.alertId;
      const nowIso = new Date().toISOString();
      const actor = staffSession.name || staffSession.email || 'Hospital Care Team';
      const patchFields = {
        familyNotified: true,
        familyNotifiedAt: nowIso,
        familyNotifiedBy: actor,
      };

      setAlerts((prev) =>
        prev.map((a) =>
          a.id === targetAlertId
            ? {
                ...a,
                ...patchFields,
                familyNotifiedAt: a.familyNotifiedAt || nowIso,
                familyNotifiedBy: a.familyNotifiedBy || actor,
              }
            : a
        )
      );
      setPatients((prev) =>
        prev.map((p) =>
          p.userId === patientId
            ? {
                ...p,
                activeAlerts: p.activeAlerts.map((a) =>
                  a.id === targetAlertId
                    ? {
                        ...a,
                        ...patchFields,
                        familyNotifiedAt: a.familyNotifiedAt || nowIso,
                        familyNotifiedBy: a.familyNotifiedBy || actor,
                      }
                    : a
                ),
              }
            : p
        )
      );
      setActiveSosAlert((prev) =>
        prev && prev.alertId === targetAlertId
          ? {
              ...prev,
              familyNotified: true,
              familyNotifiedAt: prev.familyNotifiedAt || nowIso,
              familyNotifiedBy: prev.familyNotifiedBy || actor,
            }
          : prev
      );
    }

    return res;
  }

  function clearAlertPingResult(alertId: string): void {
    setAlertPingResults((prev) => {
      if (!prev[alertId]) return prev;
      const next = { ...prev };
      delete next[alertId];
      return next;
    });
  }

  async function createCustomer(payload: CreatePatientPayload): Promise<ExtendedPatient> {
    if (!staffSession?.hospitalId || !token) {
      throw new Error('Hospital staff session required');
    }

    const res = await apiFetch<{ patient: PatientRiskSummary }>(
      `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/patients`,
      {
        method: 'POST',
        token,
        onUnauthorized: signOut,
        body: JSON.stringify(payload),
      }
    );

    const created = normalizePatientSummary(res.patient);
    setPatients((prev) => [created, ...prev.filter((p) => p.userId !== created.userId)]);

    if (created.activeAlerts.length > 0) {
      setAlerts((prev) => {
        const existingIds = new Set(prev.map((a) => a.id));
        const newAlerts = created.activeAlerts
          .filter((a) => !existingIds.has(a.id))
          .map((a) => ({
            ...a,
            patientName: created.name,
            phone: created.phone,
          }));
        return [...newAlerts, ...prev];
      });
    }

    selectPatient(created.userId);
    router.push(localePath(`/patients/${created.userId}`));
    return created;
  }

  async function updatePatientProfile(
    patientId: string,
    patch: UpdatePatientProfilePayload
  ): Promise<ExtendedPatient> {
    if (!staffSession?.hospitalId || !token) {
      throw new Error('Hospital staff session required');
    }

    const res = await apiFetch<{ patient: PatientRiskSummary; profile: UserProfile }>(
      `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/patients/${encodeURIComponent(patientId)}`,
      {
        method: 'PATCH',
        token,
        onUnauthorized: signOut,
        body: JSON.stringify(patch),
      }
    );

    const updated = normalizePatientSummary(res.patient);
    setPatients((prev) => prev.map((p) => (p.userId === patientId ? updated : p)));
    setAlerts((prev) =>
      prev.map((a) =>
        a.userId === patientId
          ? {
              ...a,
              patientName: updated.name,
              phone: updated.phone,
            }
          : a
      )
    );
    return updated;
  }

  const fetchPatientDetail = useCallback(
    async (
      patientId: string
    ): Promise<{ patient: ExtendedPatient; readings: HealthReading[] } | null> => {
      if (!staffSession?.hospitalId || !token) return null;
      const res = await apiFetch<{
        patient: PatientRiskSummary;
        readings: HealthReading[];
      }>(
        `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/patients/${encodeURIComponent(patientId)}`,
        {
          token,
          onUnauthorized: () => signOutRef.current(),
        }
      );
      return {
        patient: normalizePatientSummary(res.patient),
        readings: res.readings ?? [],
      };
    },
    [staffSession?.hospitalId, token]
  );

  const loadGlobalHospitalAiHistory = useCallback(async (): Promise<HospitalAiChatHistoryResponse> => {
    if (!staffSession?.hospitalId || !token) {
      throw new Error('Hospital staff session required');
    }
    return apiFetch<HospitalAiChatHistoryResponse>(
      `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/ai/chat`,
      {
        token,
        onUnauthorized: () => signOutRef.current(),
      }
    );
  }, [staffSession?.hospitalId, token]);

  const clearGlobalHospitalAiHistory = useCallback(async (): Promise<void> => {
    if (!staffSession?.hospitalId || !token) {
      throw new Error('Hospital staff session required');
    }
    await apiFetch<{ cleared: boolean }>(
      `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/ai/chat`,
      {
        method: 'DELETE',
        token,
        onUnauthorized: () => signOutRef.current(),
      }
    );
  }, [staffSession?.hospitalId, token]);

  const loadPatientHospitalAiHistory = useCallback(
    async (patientId: string): Promise<HospitalAiChatHistoryResponse> => {
      if (!staffSession?.hospitalId || !token) {
        throw new Error('Hospital staff session required');
      }
      return apiFetch<HospitalAiChatHistoryResponse>(
        `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/patients/${encodeURIComponent(patientId)}/ai/chat`,
        {
          token,
          onUnauthorized: () => signOutRef.current(),
        }
      );
    },
    [staffSession?.hospitalId, token]
  );

  const clearPatientHospitalAiHistory = useCallback(
    async (patientId: string): Promise<void> => {
      if (!staffSession?.hospitalId || !token) {
        throw new Error('Hospital staff session required');
      }
      await apiFetch<{ cleared: boolean }>(
        `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/patients/${encodeURIComponent(patientId)}/ai/chat`,
        {
          method: 'DELETE',
          token,
          onUnauthorized: () => signOutRef.current(),
        }
      );
    },
    [staffSession?.hospitalId, token]
  );

  const askGlobalHospitalAi = useCallback(
    async (
      message: string,
      history: HospitalAiChatMessageInput[],
      locale: 'en' | 'ar'
    ): Promise<HospitalAiChatResponse> => {
      if (!staffSession?.hospitalId || !token) {
        throw new Error('Hospital staff session required');
      }
      return apiFetch<HospitalAiChatResponse>(
        `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/ai/chat`,
        {
          method: 'POST',
          token,
          onUnauthorized: () => signOutRef.current(),
          body: JSON.stringify({ message, history, locale }),
        }
      );
    },
    [staffSession?.hospitalId, token]
  );

  const askPatientHospitalAi = useCallback(
    async (
      patientId: string,
      message: string,
      history: HospitalAiChatMessageInput[],
      locale: 'en' | 'ar'
    ): Promise<HospitalAiChatResponse> => {
      if (!staffSession?.hospitalId || !token) {
        throw new Error('Hospital staff session required');
      }
      return apiFetch<HospitalAiChatResponse>(
        `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/patients/${encodeURIComponent(patientId)}/ai/chat`,
        {
          method: 'POST',
          token,
          onUnauthorized: () => signOutRef.current(),
          body: JSON.stringify({ message, history, locale }),
        }
      );
    },
    [staffSession?.hospitalId, token]
  );

  const executeHospitalAiCommand = useCallback(
    async (params: {
      command: HospitalAiCommandProposal;
      mode: 'global' | 'patient';
      patientId?: string;
      messageId?: string;
    }): Promise<Record<string, unknown>> => {
      if (!staffSession?.hospitalId || !token) {
        throw new Error('Hospital staff session required');
      }

      const result = await apiFetch<Record<string, unknown>>(
        `/api/hospitals/${encodeURIComponent(staffSession.hospitalId)}/ai/commands/execute`,
        {
          method: 'POST',
          token,
          onUnauthorized: () => signOutRef.current(),
          body: JSON.stringify({
            type: params.command.type,
            params: params.command.params,
            commandId: params.command.id,
            messageId: params.messageId,
            mode: params.mode,
            patientId: params.patientId,
          }),
        }
      );

      const updatedAlert =
        (result.alert as Alert | undefined) ?? (result.updatedAlert as Alert | undefined);
      if (updatedAlert) {
        setAlerts((prev) =>
          prev.map((a) => (a.id === updatedAlert.id ? { ...a, ...updatedAlert } : a))
        );
        setPatients((prev) =>
          prev.map((p) =>
            p.userId === updatedAlert.userId
              ? {
                  ...p,
                  activeAlerts: p.activeAlerts.filter((a) => a.id !== updatedAlert.id),
                }
              : p
          )
        );
      }

      void refreshDataRef.current({ silent: true });
      return result;
    },
    [staffSession?.hospitalId, token]
  );

  function getPatientById(patientId: string): ExtendedPatient | undefined {
    return patients.find((p) => p.userId === patientId);
  }

  function dismissSosAlert(): void {
    setActiveSosAlert(null);
  }

  return (
    <HospitalStoreContext.Provider
      value={{
        staffSession,
        token,
        sessionHydrated,
        initialDataLoaded,
        patients,
        alerts,
        selectedPatientId,
        selectPatient,
        loading,
        apiError,
        wsConnected,
        lastSyncedAt,
        patientDataTick,
        lastPatientUpdate,
        addModalOpen,
        activeSosAlert,
        alertPingResults,
        careUnreadCount,
        refreshCareUnread,
        clearAlertPingResult,
        setAddModalOpen,
        dismissSosAlert,
        signIn,
        demoSignIn,
        signOut,
        refreshData,
        refreshStaffProfile,
        updateStaffProfile,
        changeStaffPassword,
        acknowledgeAlert,
        addPhysicianNote,
        addEmergencyContact,
        pingFamily,
        createCustomer,
        updatePatientProfile,
        fetchPatientDetail,
        getHospitalWhatsAppNumber,
        updateHospitalWhatsAppNumber,
        listStaff,
        createStaffMember,
        updateStaffMember,
        deactivateStaffMember,
        removePatientFromPanel,
        loadGlobalHospitalAiHistory,
        clearGlobalHospitalAiHistory,
        loadPatientHospitalAiHistory,
        clearPatientHospitalAiHistory,
        askGlobalHospitalAi,
        askPatientHospitalAi,
        executeHospitalAiCommand,
        getPatientById,
      }}
    >
      {children}
    </HospitalStoreContext.Provider>
  );
}

export function useHospitalStore(): HospitalStoreValue {
  const ctx = useContext(HospitalStoreContext);
  if (!ctx) {
    throw new Error('useHospitalStore must be used inside HospitalStoreProvider');
  }
  return ctx;
}
