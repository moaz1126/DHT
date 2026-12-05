import { useEffect, useRef, useState } from '@lynx-js/react';
import type {
  ActivityLevel,
  Alert,
  ChatMessage,
  CheckInConfig,
  CheckInEvent,
  DailyPrediction,
  ExerciseSession,
  FeatureToggles,
  FoodLog,
  HealthConnectStatus,
  HealthReading,
  RamadanSettings,
  SleepSession,
  UserProfile,
} from '@dht/types';
import { BottomNavBar, TopAppBar, type Tab } from './components/AndroidUi.js';
import { useCompanionChat } from './hooks/useCompanionChat.js';
import { strings, type Lang } from './i18n/translations.js';
import {
  addEmergencyContactApi,
  analyzeMealApi,
  assessRamadanApi,
  changePatientPassword,
  fetchAiChatHistoryApi,
  fetchCheckInDetailsApi,
  getFeaturesApi,
  getCareThreadsApi,
  getHealthOverviewApi,
  getPendingCheckInsApi,
  getRamadanApi,
  getApiBaseUrl,
  getAuthToken,
  fetchProfile,
  patchFeaturesApi,
  registerPushDeviceApi,
  removeEmergencyContactApi,
  respondCheckInApi,
  saveReadingApi,
  setApiBaseUrl,
  setAuthToken,
  syncHealthConnectApi,
  triggerSosApi,
  unregisterPushDeviceApi,
  updateCheckInConfigApi,
  updatePatientProfile,
  updateRamadanApi,
  type CheckInConfigPatchPayload,
  type PatientAuthResponse,
  type PatientProfilePatchPayload,
} from './services/apiClient.js';
import {
  clearNativeAppSession,
  loadNativeAppSession,
  saveNativeAppSession,
} from './services/nativeSessionBridge.js';
import {
  disableHealthConnectBackgroundSync,
  enableHealthConnectBackgroundSync,
  getHealthConnectBackgroundSession,
  HEALTH_CONNECT_BACKGROUND_PERMISSION,
  syncWithHealthConnect,
} from './services/healthConnectBridge.js';
import {
  consumeNativePushIntent,
  requestNativePushToken,
} from './services/pushNotificationBridge.js';
import { requestNativeSosLocation, type SosLocation } from './services/locationBridge.js';
import { LoginOnboardingScreen } from './screens/LoginOnboardingScreen.js';
import { HomeScreen } from './screens/HomeScreen.js';
import {
  LogVitalsScreen,
  type LogMetricKey,
  type SaveReadingOutcome,
} from './screens/LogVitalsScreen.js';
import {
  SleepNutritionRamadanScreen,
  type ActionOutcome,
  type LogWorkoutPayload,
} from './screens/SleepNutritionRamadanScreen.js';
import { CompanionChatScreen } from './screens/CompanionChatScreen.js';
import { CareTeamChatScreen } from './screens/CareTeamChatScreen.js';
import {
  SettingsScreen,
  type ContactActionOutcome,
} from './screens/SettingsScreen.js';
import './App.css';

function defaultFeaturesFor(userId: string): FeatureToggles {
  return {
    userId,
    healthConnectSync: true,
    aiPredictions: true,
    hospitalSharing: true,
    emergencyCheckin: true,
    familyAlertsWhatsapp: true,
    familyAlertsEmail: true,
    hospitalAlertsWhatsapp: false,
    dailyReminders: true,
    sleepTracking: true,
    nutritionTracking: true,
    ramadanMode: false,
    geminiChat: true,
  };
}

function defaultCheckInFor(userId: string): CheckInConfig {
  return {
    userId,
    enabled: true,
    intervalHours: 4,
    gracePeriodMinutes: 15,
    sleepAware: true,
    sleepStart: '23:00',
    sleepEnd: '07:00',
    sleepRoutinePreset: 'standard',
    targetSleepHours: 8,
    timezone: 'Asia/Riyadh',
    timezoneOffsetMinutes: 180,
    wakeUpCheckInEnabled: true,
    notifyFamilyOnMiss: true,
    notifyHospitalOnMiss: true,
    whatsappAlertEnabled: true,
  };
}

function defaultRamadanFor(userId: string): RamadanSettings {
  return {
    userId,
    enabled: false,
    suhoorTime: '04:30',
    iftarTime: '18:30',
    hydrationReminderEnabled: true,
    medicationRemindersAdjusted: true,
  };
}

function buildMergedLatestReading(readingsAsc: HealthReading[]): HealthReading | null {
  if (readingsAsc.length === 0) return null;
  const newest = readingsAsc[readingsAsc.length - 1];
  const merged: HealthReading = { ...newest };

  for (let i = readingsAsc.length - 1; i >= 0; i--) {
    const r = readingsAsc[i];
    if (merged.bpSystolic === undefined && r.bpSystolic !== undefined) merged.bpSystolic = r.bpSystolic;
    if (merged.bpDiastolic === undefined && r.bpDiastolic !== undefined) merged.bpDiastolic = r.bpDiastolic;
    if (merged.glucoseMgDl === undefined && r.glucoseMgDl !== undefined) merged.glucoseMgDl = r.glucoseMgDl;
    if (merged.restingBpm === undefined && r.restingBpm !== undefined) merged.restingBpm = r.restingBpm;
    if (merged.bpm === undefined && r.bpm !== undefined) merged.bpm = r.bpm;
    if (merged.spo2 === undefined && r.spo2 !== undefined) merged.spo2 = r.spo2;
    if (merged.steps === undefined && r.steps !== undefined) merged.steps = r.steps;
    if (merged.activeMinutes === undefined && r.activeMinutes !== undefined) {
      merged.activeMinutes = r.activeMinutes;
    }
    if (merged.activityLevel === undefined && r.activityLevel !== undefined) {
      merged.activityLevel = r.activityLevel;
    }
    if (merged.activeCaloriesKcal === undefined && r.activeCaloriesKcal !== undefined) {
      merged.activeCaloriesKcal = r.activeCaloriesKcal;
    }
    if (merged.totalCaloriesKcal === undefined && r.totalCaloriesKcal !== undefined) {
      merged.totalCaloriesKcal = r.totalCaloriesKcal;
    }
    if (merged.distanceKm === undefined && r.distanceKm !== undefined) {
      merged.distanceKm = r.distanceKm;
    }
    if (
      (!merged.exerciseSessions || merged.exerciseSessions.length === 0) &&
      r.exerciseSessions &&
      r.exerciseSessions.length > 0
    ) {
      merged.exerciseSessions = r.exerciseSessions;
    }
  }

  return merged;
}

function collectRecentExerciseSessions(readingsDesc: HealthReading[]): ExerciseSession[] {
  const seen = new Set<string>();
  const list: ExerciseSession[] = [];
  for (const r of readingsDesc) {
    for (const s of r.exerciseSessions ?? []) {
      const dedupeKey = s.id || `${s.startTime}::${s.title}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      list.push(s);
    }
  }
  list.sort((a, b) => b.startTime.localeCompare(a.startTime));
  return list.slice(0, 8);
}

interface NavigatorGeoLike {
  geolocation?: {
    getCurrentPosition?: (
      success: (pos: {
        coords: { latitude: number; longitude: number; accuracy?: number };
      }) => void,
      error: () => void,
      options?: { enableHighAccuracy?: boolean; timeout?: number }
    ) => void;
  };
}

async function getOptionalLocation(): Promise<{
  location: Partial<SosLocation>;
  attached: boolean;
}> {
  try {
    const nativeLocation = await requestNativeSosLocation();
    if (nativeLocation) return { location: nativeLocation, attached: true };
  } catch {
    return { location: {}, attached: false };
  }

  const nav = (globalThis as { navigator?: NavigatorGeoLike }).navigator;
  const getPos = nav?.geolocation?.getCurrentPosition;
  if (typeof getPos !== 'function') return { location: {}, attached: false };

  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ location: {}, attached: false });
    }, 3_000);

    try {
      getPos.call(
        nav!.geolocation,
        (pos) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve({
            location: {
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracyMeters: pos.coords.accuracy,
            },
            attached: true,
          });
        },
        () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve({ location: {}, attached: false });
        },
        { enableHighAccuracy: false, timeout: 2_500 }
      );
    } catch {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ location: {}, attached: false });
    }
  });
}

export function App() {
  const [lang, setLang] = useState<Lang>('en');
  const [userToggledLang, setUserToggledLang] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [chatMode, setChatMode] = useState<'ai' | 'care'>('ai');
  const [careUnread, setCareUnread] = useState(0);
  const [logPresetMetric, setLogPresetMetric] = useState<LogMetricKey>('bp');

  const [hydrating, setHydrating] = useState(false);
  const [globalError, setGlobalError] = useState('');
  const [restoringSession, setRestoringSession] = useState(true);
  const [sessionRestoreError, setSessionRestoreError] = useState('');

  const [features, setFeatures] = useState<FeatureToggles>(() => defaultFeaturesFor(''));
  const [checkInConfig, setCheckInConfig] = useState<CheckInConfig>(() => defaultCheckInFor(''));
  const [pendingCheckIns, setPendingCheckIns] = useState<CheckInEvent[]>([]);
  const [currentlySleeping, setCurrentlySleeping] = useState(false);
  const [lastCheckInReply, setLastCheckInReply] = useState<string | undefined>();
  const [sosStatus, setSosStatus] = useState<{
    ok: boolean;
    warn?: boolean;
    text: string;
  } | null>(null);
  const [checkInBusy, setCheckInBusy] = useState(false);
  const [sosBusy, setSosBusy] = useState(false);
  const registeredPushTokenRef = useRef<string | null>(null);

  const [hcStatus, setHcStatus] = useState<HealthConnectStatus>({
    connected: false,
    grantedPermissions: [],
    hasExternalNutritionApp: false,
  });
  const [hcSyncing, setHcSyncing] = useState(false);
  const [hcNotice, setHcNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [latestReading, setLatestReading] = useState<HealthReading | null>(null);
  const [recentReadings, setRecentReadings] = useState<HealthReading[]>([]);
  const [latestSleep, setLatestSleep] = useState<SleepSession | undefined>(undefined);
  const [foodLogs, setFoodLogs] = useState<FoodLog[]>([]);
  const [prediction, setPrediction] = useState<DailyPrediction | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [ramadan, setRamadan] = useState<RamadanSettings>(() => defaultRamadanFor(''));

  const activeUserIdRef = useRef<string | null>(null);

  const t = strings[lang];
  const isRtl = lang === 'ar';

  useEffect(() => {
    let cancelled = false;
    const restoreSession = async () => {
      try {
        const savedSession = await loadNativeAppSession();
        if (!savedSession) return;

        setApiBaseUrl(savedSession.apiUrl);
        setAuthToken(savedSession.token, false);

        const profileResult = await fetchProfile(savedSession.userId);
        if (!profileResult.ok) {
          if (
            profileResult.status === 401 ||
            profileResult.status === 403 ||
            profileResult.status === 404
          ) {
            setAuthToken(null);
            await clearNativeAppSession();
            if (!cancelled) setSessionRestoreError(t.sessionExpired);
          } else if (!cancelled) {
            setSessionRestoreError(t.sessionUnavailable);
          }
          return;
        }

        if (!cancelled) {
          handleAuthenticated({
            profile: profileResult.data.profile,
            token: savedSession.token,
          });
        }
      } catch (error) {
        console.error('[session] Could not restore saved sign-in', error);
        if (!cancelled) setSessionRestoreError(t.sessionUnavailable);
      } finally {
        if (!cancelled) setRestoringSession(false);
      }
    };

    void restoreSession();
    return () => {
      cancelled = true;
    };
  }, []);

  const chat = useCompanionChat({
    userId: profile?.id ?? '',
    lang,
    enabled: features.geminiChat,
    onTelemetryChanged: () => {
      if (profile?.id) {
        void refreshOverview(profile.id);
      }
    },
  });

  const allChatMessages: ChatMessage[] = [
    {
      id: 'm-welcome',
      role: 'assistant',
      content: t.aiInitialGreeting,
      createdAt: new Date(0).toISOString(),
    },
    ...chat.messages,
  ];

  useEffect(() => {
    const userId = profile?.id;
    if (!userId) {
      setCareUnread(0);
      return;
    }
    let cancelled = false;
    const load = async () => {
      const res = await getCareThreadsApi(userId);
      if (!cancelled && res.ok) {
        setCareUnread(
          (res.data.threads ?? []).reduce(
            (sum, thread) => sum + thread.unreadCount,
            0
          )
        );
      }
    };
    void load();
    const timer = setInterval(() => {
      void load();
    }, 20_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [profile?.id]);

  useEffect(() => {
    const userId = profile?.id;
    if (!userId) return;
    const timer = setInterval(() => {
      void getHealthConnectBackgroundSession()
        .then((session) => {
          if (session?.userId === userId) setAuthToken(session.token, false);
        })
        .catch((error) => {
          console.error('[health-connect] Could not refresh the app session token', error);
        });
    }, 60 * 60 * 1000);
    return () => clearInterval(timer);
  }, [profile?.id]);

  async function refreshOverview(userId: string): Promise<string | null> {
    const overviewRes = await getHealthOverviewApi(userId);
    if (!overviewRes.ok) return overviewRes.error;

    const {
      readings,
      sleepSessions,
      foodLogs: logs,
      predictions,
      alerts: alertList,
      externalNutritionApp,
    } = overviewRes.data;

    setLatestReading(buildMergedLatestReading(readings));
    setRecentReadings([...readings].reverse());
    setLatestSleep(sleepSessions[sleepSessions.length - 1]);
    setFoodLogs([...logs].reverse());
    setPrediction(predictions[predictions.length - 1] ?? null);
    setAlerts([...(alertList ?? [])].reverse());

    const hasHcRecords =
      Boolean(externalNutritionApp) ||
      readings.some((r) => r.source === 'health_connect') ||
      sleepSessions.some((s) => s.source === 'health_connect');

    setHcStatus((prev) => ({
      ...prev,
      connected: prev.connected || hasHcRecords,
      hasExternalNutritionApp: Boolean(externalNutritionApp || prev.externalNutritionAppName),
      externalNutritionAppName: externalNutritionApp || prev.externalNutritionAppName,
    }));
    return null;
  }

  async function refreshPendingCheckIns(userId: string) {
    const res = await getPendingCheckInsApi(userId);
    if (res.ok) {
      setPendingCheckIns(res.data.pending);
      setCurrentlySleeping(res.data.currentlySleeping);
      setCheckInConfig(res.data.config);
    }
  }

  async function hydrateAuthenticatedPatient(userId: string, overrideLang?: Lang) {
    setHydrating(true);
    setGlobalError('');

    if (overrideLang) {
      const langRes = await updatePatientProfile(userId, { language: overrideLang });
      if (langRes.ok) {
        setProfile(langRes.data.profile);
      }
    }

    const [overviewErr, featRes, checkInRes, pendingRes, ramadanRes, chatRes] =
      await Promise.all([
        refreshOverview(userId),
        getFeaturesApi(userId),
        fetchCheckInDetailsApi(userId),
        getPendingCheckInsApi(userId),
        getRamadanApi(userId),
        fetchAiChatHistoryApi(userId),
      ]);

    if (activeUserIdRef.current !== userId) {
      setHydrating(false);
      return;
    }

    const errors: string[] = [];
    if (overviewErr) errors.push(overviewErr);

    if (featRes.ok) {
      setFeatures(featRes.data.features);
    } else {
      errors.push(featRes.error);
    }

    if (pendingRes.ok) {
      setPendingCheckIns(pendingRes.data.pending);
      setCurrentlySleeping(pendingRes.data.currentlySleeping);
      setCheckInConfig(pendingRes.data.config);
    } else if (checkInRes.ok) {
      setCheckInConfig(checkInRes.data.config);
      setCurrentlySleeping(checkInRes.data.currentlySleeping);
      setPendingCheckIns(
        checkInRes.data.events.filter((e) => !e.respondedAt && !e.pausedForSleep && !e.alertSent)
      );
    }

    if (ramadanRes.ok) {
      setRamadan(ramadanRes.data.ramadan);
    }

    if (chatRes.ok && chatRes.data.messages.length > 0) {
      chat.hydrateMessages(chatRes.data.messages);
    }

    if (errors.length > 0) {
      setGlobalError(errors[0]);
    }
    setHydrating(false);
  }

  async function registerNativePushDevice(userId: string) {
    try {
      const token = await requestNativePushToken();
      if (!token) return;
      const result = await registerPushDeviceApi(userId, token);
      if (!result.ok) {
        throw new Error(result.error);
      }
      registeredPushTokenRef.current = token;
    } catch (error) {
      console.error('[push] Device registration failed', error);
      setGlobalError(
        `${t.pushRegistrationFailed} ${error instanceof Error ? error.message : ''}`.trim()
      );
    }
  }

  async function navigateFromPushIntent(userId: string) {
    try {
      const intent = await consumeNativePushIntent();
      if (!intent || intent.userId !== userId) return;
      if (intent.kind === 'care_message') {
        setChatMode('care');
        setActiveTab('chat');
      } else if (intent.kind === 'checkin_due' || intent.kind === 'checkin_missed') {
        setActiveTab('home');
      }
    } catch (error) {
      console.error('[push] Unable to process notification launch', error);
    }
  }

  // Poll pending safety check-ins every 25s while signed in
  useEffect(() => {
    const userId = profile?.id;
    if (!userId) return;

    const interval = setInterval(() => {
      void refreshPendingCheckIns(userId);
    }, 25_000);

    return () => clearInterval(interval);
  }, [profile?.id]);

  function handleAuthenticated(auth: PatientAuthResponse) {
    setAuthToken(auth.token);
    setSessionRestoreError('');
    void saveNativeAppSession({
      apiUrl: getApiBaseUrl(),
      userId: auth.profile.id,
      token: auth.token,
    }).catch((error) => {
      console.error('[session] Could not securely save patient session', error);
      setGlobalError(t.sessionSaveFailed);
    });
    void registerNativePushDevice(auth.profile.id);
    void navigateFromPushIntent(auth.profile.id);
    const chosenLang: Lang = userToggledLang ? lang : (auth.profile.language || 'en');
    const shouldSyncLang = chosenLang !== auth.profile.language;
    const activeProfile: UserProfile = shouldSyncLang
      ? { ...auth.profile, language: chosenLang }
      : auth.profile;

    setLang(chosenLang);
    setUserToggledLang(false);
    activeUserIdRef.current = auth.profile.id;
    setProfile(activeProfile);
    setFeatures(defaultFeaturesFor(auth.profile.id));
    setCheckInConfig(defaultCheckInFor(auth.profile.id));
    setRamadan(defaultRamadanFor(auth.profile.id));
    setAlerts([]);
    setActiveTab('home');
    setLastCheckInReply(undefined);
    setSosStatus(null);
    setHcNotice(null);
    setHcStatus({
      connected: false,
      grantedPermissions: [],
      hasExternalNutritionApp: false,
    });
    void hydrateAuthenticatedPatient(
      auth.profile.id,
      shouldSyncLang ? chosenLang : undefined
    );
  }

  function handleSignOut() {
    void clearNativeAppSession().catch((error) => {
      console.error('[session] Could not clear saved patient session', error);
    });
    void disableHealthConnectBackgroundSync().catch((error) => {
      console.error('[health-connect] Could not stop background sync', error);
    });
    const pushToken = registeredPushTokenRef.current;
    if (profile?.id && pushToken) {
      void unregisterPushDeviceApi(profile.id, pushToken).then((result) => {
        if (!result.ok) {
          console.error('[push] Device unregistration failed', result.error);
        }
      }).catch((error) => {
        console.error('[push] Device unregistration failed', error);
      });
    }
    registeredPushTokenRef.current = null;
    activeUserIdRef.current = null;
    setAuthToken(null);
    setProfile(null);
    setUserToggledLang(false);
    setGlobalError('');
    setSessionRestoreError('');
    setLatestReading(null);
    setRecentReadings([]);
    setLatestSleep(undefined);
    setFoodLogs([]);
    setPrediction(null);
    setAlerts([]);
    setPendingCheckIns([]);
    setLastCheckInReply(undefined);
    setSosStatus(null);
    setHcNotice(null);
  }

  async function handleSyncHealthConnect() {
    if (!profile || hcSyncing) return;
    if (!features.healthConnectSync) {
      setHcNotice({ ok: false, text: t.hcDisabledNotice });
      return;
    }

    setHcSyncing(true);
    setHcNotice(null);
    setGlobalError('');

    try {
      const { status, payload } = await syncWithHealthConnect(profile.id);
      const res = await syncHealthConnectApi(profile.id, payload);
      setHcSyncing(false);

      if (!res.ok) {
        setHcNotice({ ok: false, text: res.error });
        setGlobalError(res.error);
        return;
      }

      setHcStatus({
        ...status,
        hasExternalNutritionApp: res.data.hasExternalNutritionApp,
        externalNutritionAppName:
          res.data.externalNutritionAppName || status.externalNutritionAppName,
      });
      let backgroundSyncNote = '';
      if (status.grantedPermissions.includes(HEALTH_CONNECT_BACKGROUND_PERMISSION)) {
        const token = getAuthToken();
        if (token) {
          try {
            await enableHealthConnectBackgroundSync(getApiBaseUrl(), profile.id, token);
          } catch (error) {
            console.error('[health-connect] Could not enable background sync', error);
            backgroundSyncNote = ` ${t.hcBackgroundSyncUnavailable}`;
          }
        } else {
          backgroundSyncNote = ` ${t.hcBackgroundSyncUnavailable}`;
        }
      } else {
        backgroundSyncNote = ` ${t.hcBackgroundPermissionMissing}`;
      }

      const primaryMove = payload.readings.reduce<
        (typeof payload.readings)[number] | undefined
      >((latest, reading) => {
        if (
          reading.steps === undefined &&
          reading.distanceKm === undefined &&
          reading.activeCaloriesKcal === undefined
        ) {
          return latest;
        }
        return !latest || Date.parse(reading.timestamp) > Date.parse(latest.timestamp)
          ? reading
          : latest;
      }, undefined);
      const movementSuffix = primaryMove
        ? ` (${primaryMove.steps?.toLocaleString() ?? 0} ${t.stepsToday} • ${primaryMove.activeCaloriesKcal ?? 0} ${t.kcal} • ${primaryMove.distanceKm ?? 0} ${t.kmUnit})`
        : '';
      setHcNotice({
        ok: true,
        text: `${t.hcNativeNotice}${movementSuffix}${backgroundSyncNote}`,
      });

      if (res.data.prediction) {
        setPrediction(res.data.prediction);
      }

      await refreshOverview(profile.id);
      await refreshPendingCheckIns(profile.id);
    } catch (err) {
      setHcSyncing(false);
      const msg = err instanceof Error && err.message ? err.message : t.hcSyncFailedError;
      setHcNotice({ ok: false, text: msg });
    }
  }

  async function handleSaveReading(
    partial: Omit<HealthReading, 'id' | 'userId'>
  ): Promise<SaveReadingOutcome> {
    if (!profile) return { ok: false, error: t.notSignedInError };
    setGlobalError('');

    const res = await saveReadingApi(profile.id, partial);
    if (!res.ok) {
      setGlobalError(res.error);
      return { ok: false, error: res.error };
    }

    const saved = res.data.reading;
    setRecentReadings((prev) => [saved, ...prev]);
    setLatestReading((prev) =>
      prev
        ? {
            ...prev,
            ...saved,
            bpSystolic: saved.bpSystolic ?? prev.bpSystolic,
            bpDiastolic: saved.bpDiastolic ?? prev.bpDiastolic,
            glucoseMgDl: saved.glucoseMgDl ?? prev.glucoseMgDl,
            restingBpm: saved.restingBpm ?? prev.restingBpm,
            bpm: saved.bpm ?? prev.bpm,
            spo2: saved.spo2 ?? prev.spo2,
            steps: saved.steps ?? prev.steps,
            activeMinutes: saved.activeMinutes ?? prev.activeMinutes,
            activityLevel: saved.activityLevel ?? prev.activityLevel,
            activeCaloriesKcal: saved.activeCaloriesKcal ?? prev.activeCaloriesKcal,
            totalCaloriesKcal: saved.totalCaloriesKcal ?? prev.totalCaloriesKcal,
            distanceKm: saved.distanceKm ?? prev.distanceKm,
            exerciseSessions:
              saved.exerciseSessions && saved.exerciseSessions.length > 0
                ? saved.exerciseSessions
                : prev.exerciseSessions,
          }
        : saved
    );

    if (res.data.prediction) {
      setPrediction(res.data.prediction);
    }

    await refreshPendingCheckIns(profile.id);

    return {
      ok: true,
      aiForecastUpdated: Boolean(res.data.prediction),
    };
  }

  async function handleLogActivityLevel(level: ActivityLevel): Promise<ActionOutcome> {
    if (!profile) return { ok: false, error: t.notSignedInError };
    const outcome = await handleSaveReading({
      timestamp: new Date().toISOString(),
      activityLevel: level,
      source: 'manual',
      fastingStatus: ramadan.enabled ? 'ramadan_fasting' : 'not_fasting',
    });
    if (!outcome.ok) {
      return { ok: false, error: outcome.error };
    }
    return { ok: true };
  }

  async function handleLogWorkout(workout: LogWorkoutPayload): Promise<ActionOutcome> {
    if (!profile) return { ok: false, error: t.notSignedInError };
    const nowIso = new Date().toISOString();
    const todayKey = new Date().toDateString();
    const sameDayBase =
      latestReading && new Date(latestReading.timestamp).toDateString() === todayKey
        ? latestReading
        : null;

    const newSteps =
      (sameDayBase?.steps ?? 0) + (workout.steps ?? 0);
    const newActiveMinutes =
      (sameDayBase?.activeMinutes ?? 0) + workout.durationMinutes;
    const newActiveCalories =
      (sameDayBase?.activeCaloriesKcal ?? 0) + workout.caloriesBurned;
    const newTotalCalories =
      (sameDayBase?.totalCaloriesKcal ?? 1780) + workout.caloriesBurned;
    const newDistanceKm = Number(
      ((sameDayBase?.distanceKm ?? 0) + (workout.distanceKm ?? 0)).toFixed(2)
    );

    const outcome = await handleSaveReading({
      timestamp: nowIso,
      steps: newSteps > 0 ? newSteps : sameDayBase?.steps,
      activeMinutes: newActiveMinutes,
      activeCaloriesKcal: newActiveCalories,
      totalCaloriesKcal: newTotalCalories,
      distanceKm: newDistanceKm > 0 ? newDistanceKm : sameDayBase?.distanceKm,
      exerciseSessions: [
        {
          type: workout.type,
          ...(workout.customLabel ? { customLabel: workout.customLabel } : {}),
          intensity: workout.intensity,
          title: workout.title,
          startTime: nowIso,
          durationMinutes: workout.durationMinutes,
          caloriesBurned: workout.caloriesBurned,
          ...(workout.distanceKm !== undefined ? { distanceKm: workout.distanceKm } : {}),
          ...(workout.steps !== undefined ? { steps: workout.steps } : {}),
          source: 'manual',
        },
      ],
      source: 'manual',
      fastingStatus: ramadan.enabled ? 'ramadan_fasting' : 'not_fasting',
    });

    if (!outcome.ok) {
      return { ok: false, error: outcome.error };
    }
    return { ok: true };
  }

  async function handleUpdateCheckInConfig(
    patch: CheckInConfigPatchPayload
  ): Promise<ActionOutcome> {
    if (!profile) return { ok: false, error: t.notSignedInError };
    setGlobalError('');
    const res = await updateCheckInConfigApi(profile.id, {
      ...patch,
      timezoneOffsetMinutes:
        patch.timezoneOffsetMinutes ?? -new Date().getTimezoneOffset(),
    });
    if (!res.ok) {
      setGlobalError(res.error);
      return { ok: false, error: res.error };
    }
    setCheckInConfig(res.data.config);
    if (patch.enabled !== undefined && patch.enabled !== features.emergencyCheckin) {
      const featRes = await patchFeaturesApi(profile.id, {
        emergencyCheckin: patch.enabled,
      });
      if (featRes.ok) {
        setFeatures(featRes.data.features);
      }
    }
    await refreshPendingCheckIns(profile.id);
    return { ok: true };
  }

  async function handleConfirmCheckIn() {
    if (!profile || checkInBusy) return;
    setCheckInBusy(true);
    setGlobalError('');

    const pendingRes = await getPendingCheckInsApi(profile.id);
    const activeList = pendingRes.ok ? pendingRes.data.pending : pendingCheckIns;
    const targetId = activeList[0]?.id;

    if (pendingRes.ok) {
      setPendingCheckIns(pendingRes.data.pending);
      setCurrentlySleeping(pendingRes.data.currentlySleeping);
      setCheckInConfig(pendingRes.data.config);
    }

    const res = await respondCheckInApi(profile.id, targetId);
    setCheckInBusy(false);

    if (!res.ok) {
      if (res.status === 404) {
        const sleepingNow = pendingRes.ok ? pendingRes.data.currentlySleeping : currentlySleeping;
        setLastCheckInReply(sleepingNow ? t.checkInPausedSleepingMsg : t.noPendingCheckInMsg);
        return;
      }
      setGlobalError(res.error);
      setLastCheckInReply(res.error);
      return;
    }

    setPendingCheckIns((prev) => prev.filter((e) => e.id !== res.data.event.id));
    const timeStr = new Date(res.data.event.respondedAt || Date.now()).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    setLastCheckInReply(`${t.confirmedOkAt} ${timeStr}`);
  }

  async function handleTriggerSos() {
    if (!profile || sosBusy) return;
    setSosBusy(true);
    setSosStatus(null);
    setGlobalError('');

    const { location, attached: locationAttached } = await getOptionalLocation();
    const res = await triggerSosApi(profile.id, location);
    setSosBusy(false);

    if (!res.ok) {
      setSosStatus({ ok: false, text: res.error });
      return;
    }

    const { hospitalNotified, deliveries } = res.data;
    const hospitalPart = hospitalNotified ? t.sosSentHospitalLive : t.sosLoggedHospitalQueue;

    const sentCount = deliveries.filter((d) =>
      ['accepted', 'queued', 'sending', 'sent', 'delivered', 'read'].includes(d.status)
    ).length;
    const simCount = deliveries.filter((d) => d.status === 'unconfigured_simulated').length;
    const failCount = deliveries.filter((d) => d.status === 'failed').length;

    let familyPart: string;
    if (deliveries.length === 0) {
      familyPart = t.sosNoContactsSuffix;
    } else if (sentCount > 0 && simCount === 0 && failCount === 0) {
      familyPart = t.sosFamilySentSuffix;
    } else if (simCount > 0 && sentCount === 0 && failCount === 0) {
      familyPart = t.sosProviderUnconfiguredSuffix;
    } else if (failCount > 0) {
      familyPart = `${t.sosPartialFailSuffix} (${sentCount}/${deliveries.length})`;
    } else {
      familyPart = `${t.sosFamilySentSuffix} (${sentCount} ${t.sentCountLabel}, ${simCount} ${t.simulatedCountLabel})`;
    }

    const locationPart = locationAttached
      ? ` ${t.sosLocationAttached}`
      : ` ${t.sosLocationNotAttached}`;
    const fullMsg = `${hospitalPart} ${familyPart}${locationPart}`;
    const hasWarning =
      !locationAttached || failCount > 0 || (!hospitalNotified && sentCount === 0);
    setSosStatus({ ok: true, warn: hasWarning, text: fullMsg });
    setLastCheckInReply(fullMsg);
  }

  async function handleToggleFeature(key: keyof Omit<FeatureToggles, 'userId'>) {
    if (!profile) return;
    setGlobalError('');
    const prevFeatures = features;
    const prevRamadan = ramadan;
    const nextVal = !prevFeatures[key];

    if (key === 'emergencyCheckin') {
      const prevCheckIn = checkInConfig;
      const nextCheckInVal = !(prevFeatures.emergencyCheckin && prevCheckIn.enabled);
      setFeatures({ ...prevFeatures, emergencyCheckin: nextCheckInVal });
      setCheckInConfig({ ...prevCheckIn, enabled: nextCheckInVal });

      const [featRes, cfgRes] = await Promise.all([
        patchFeaturesApi(profile.id, { emergencyCheckin: nextCheckInVal }),
        updateCheckInConfigApi(profile.id, {
          enabled: nextCheckInVal,
          timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
        }),
      ]);

      if (featRes.ok) {
        setFeatures(featRes.data.features);
      } else {
        setFeatures(prevFeatures);
        setGlobalError(featRes.error);
      }

      if (cfgRes.ok) {
        setCheckInConfig(cfgRes.data.config);
        void refreshPendingCheckIns(profile.id);
      } else {
        setCheckInConfig(prevCheckIn);
        if (featRes.ok) setGlobalError(cfgRes.error);
      }
      return;
    }

    setFeatures({ ...prevFeatures, [key]: nextVal });
    if (key === 'ramadanMode') {
      setRamadan({ ...prevRamadan, enabled: nextVal });
      const res = await updateRamadanApi(profile.id, {
        enabled: nextVal,
        suhoorTime: prevRamadan.suhoorTime,
        iftarTime: prevRamadan.iftarTime,
        hydrationReminderEnabled: prevRamadan.hydrationReminderEnabled,
        medicationRemindersAdjusted: prevRamadan.medicationRemindersAdjusted,
      });
      if (!res.ok) {
        setFeatures(prevFeatures);
        setRamadan(prevRamadan);
        setGlobalError(res.error);
        return;
      }
      setRamadan(res.data.ramadan);
      return;
    }

    const res = await patchFeaturesApi(profile.id, { [key]: nextVal });
    if (!res.ok) {
      setFeatures(prevFeatures);
      setGlobalError(res.error);
      return;
    }
    setFeatures(res.data.features);
    if (key === 'healthConnectSync' && !nextVal) {
      void disableHealthConnectBackgroundSync().catch((error) => {
        console.error('[health-connect] Could not stop background sync', error);
      });
    }
  }

  async function handleToggleRamadan(): Promise<ActionOutcome> {
    if (!profile) return { ok: false, error: t.notSignedInError };
    const nextEnabled = !ramadan.enabled;
    const res = await updateRamadanApi(profile.id, {
      enabled: nextEnabled,
      suhoorTime: ramadan.suhoorTime,
      iftarTime: ramadan.iftarTime,
      hydrationReminderEnabled: ramadan.hydrationReminderEnabled,
      medicationRemindersAdjusted: ramadan.medicationRemindersAdjusted,
    });
    if (!res.ok) {
      setGlobalError(res.error);
      return { ok: false, error: res.error };
    }
    setRamadan(res.data.ramadan);
    setFeatures((prev) => ({ ...prev, ramadanMode: res.data.ramadan.enabled }));
    return { ok: true };
  }

  async function handleAssessRamadan(): Promise<
    ActionOutcome & { hasRecommendation?: boolean }
  > {
    if (!profile) return { ok: false, error: t.notSignedInError };
    const res = await assessRamadanApi(profile.id, {
      suhoorTime: ramadan.suhoorTime,
      iftarTime: ramadan.iftarTime,
      hydrationReminderEnabled: ramadan.hydrationReminderEnabled,
      medicationRemindersAdjusted: ramadan.medicationRemindersAdjusted,
    });
    if (!res.ok) {
      setGlobalError(res.error);
      return { ok: false, error: res.error };
    }
    setRamadan(res.data.ramadan);
    setFeatures((prev) => ({ ...prev, ramadanMode: res.data.ramadan.enabled }));
    return {
      ok: true,
      hasRecommendation: Boolean(res.data.ramadan.fastingRecommendation),
    };
  }

  async function handleAddFood(
    description: string,
    mealType: FoodLog['mealType'],
    customMealLabel?: string
  ): Promise<ActionOutcome & { liveAi?: boolean }> {
    if (!profile) return { ok: false, error: t.notSignedInError };
    const cleanDesc = description.trim();
    const cleanLabel = customMealLabel?.trim();
    const res = await analyzeMealApi(profile.id, {
      ...(cleanDesc ? { description: cleanDesc } : {}),
      mealType,
      ...(cleanLabel ? { customMealLabel: cleanLabel } : {}),
      locale: lang,
    });
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    setFoodLogs((prev) => [res.data.log, ...prev]);
    return { ok: true, liveAi: res.data.liveAi };
  }

  async function handleUpdateProfile(
    patch: PatientProfilePatchPayload
  ): Promise<ContactActionOutcome> {
    if (!profile) return { ok: false, error: t.notSignedInError };
    const res = await updatePatientProfile(profile.id, patch);
    if (!res.ok) {
      return { ok: false, error: res.error, status: res.status };
    }
    setProfile(res.data.profile);
    return { ok: true };
  }

  async function handleChangePassword(
    currentPassword: string,
    newPassword: string
  ): Promise<ContactActionOutcome> {
    if (!profile) return { ok: false, error: t.notSignedInError };
    const res = await changePatientPassword(currentPassword, newPassword);
    if (!res.ok) {
      return { ok: false, error: res.error, status: res.status };
    }
    return { ok: true };
  }

  function handleSetLanguage(nextLang: Lang) {
    setLang(nextLang);
    setUserToggledLang(false);
    setHcNotice(null);
    setSosStatus(null);
    setLastCheckInReply(undefined);
    if (!profile) return;

    const userId = profile.id;
    setProfile((prev) => (prev ? { ...prev, language: nextLang } : prev));
    void (async () => {
      const res = await updatePatientProfile(userId, { language: nextLang });
      if (res.ok) {
        setProfile(res.data.profile);
      }
      await Promise.all([
        refreshOverview(userId),
        refreshPendingCheckIns(userId),
        getRamadanApi(userId).then((r) => {
          if (r.ok) setRamadan(r.data.ramadan);
        }),
      ]);
    })();
  }

  async function handleAddContact(
    name: string,
    relation: string,
    phone: string,
    email: string
  ): Promise<ContactActionOutcome> {
    if (!profile) return { ok: false, error: t.notSignedInError };
    const res = await addEmergencyContactApi(profile.id, {
      name,
      relation,
      phone: phone || undefined,
      whatsapp: phone || undefined,
      email: email || undefined,
      notifyOn: ['critical', 'emergency'],
    });
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    setProfile((prev) =>
      prev ? { ...prev, emergencyContacts: res.data.emergencyContacts } : prev
    );
    return { ok: true };
  }

  async function handleRemoveContact(id: string): Promise<ContactActionOutcome> {
    if (!profile) return { ok: false, error: t.notSignedInError };
    const res = await removeEmergencyContactApi(profile.id, id);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    setProfile((prev) =>
      prev ? { ...prev, emergencyContacts: res.data.emergencyContacts } : prev
    );
    return { ok: true };
  }

  if (!profile && restoringSession) {
    return (
      <view className="dht-shell">
        <view className="dht-card" style={{ margin: '24px 16px' }}>
          <text className="dht-body">{t.sessionRestoring}</text>
        </view>
      </view>
    );
  }

  if (!profile) {
    return (
      <view className="dht-shell">
        <LoginOnboardingScreen
          lang={lang}
          startupError={sessionRestoreError}
          onToggleLanguage={() => {
            setLang((l) => (l === 'en' ? 'ar' : 'en'));
            setUserToggledLang(true);
          }}
          onAuthenticated={handleAuthenticated}
        />
      </view>
    );
  }

  const displayName =
    lang === 'ar' && profile.nameAr ? profile.nameAr : profile.name;
  const recentExerciseSessions = collectRecentExerciseSessions(recentReadings);

  return (
    <view className="dht-shell">
      <TopAppBar
        lang={lang}
        ramadanMode={features.ramadanMode}
        healthScore={prediction ? prediction.healthScore : null}
        sosBusy={sosBusy}
        onTriggerSos={() => void handleTriggerSos()}
        showSos={activeTab !== 'home'}
      />

      {sosBusy || sosStatus ? (
        <view
          style={{
            paddingLeft: '16px',
            paddingRight: '16px',
            paddingTop: '10px',
            width: '100%',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            flexShrink: 0,
          }}
        >
          {sosBusy ? (
            <view
              className="dht-card-warn"
              style={{ marginBottom: '0px', padding: '10px 14px' }}
            >
              <text
                className="dht-muted"
                style={{
                  color: '#92400E',
                  fontWeight: '700',
                  textAlign: isRtl ? 'right' : 'left',
                }}
              >
                🆘 {t.sosSendingBanner}
              </text>
            </view>
          ) : sosStatus ? (
            <view
              className={
                !sosStatus.ok
                  ? 'dht-card-error'
                  : sosStatus.warn
                    ? 'dht-card-warn'
                    : 'dht-card-soft-green'
              }
              style={{ marginBottom: '0px', padding: '10px 14px' }}
            >
              <view
                className="dht-row"
                style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
              >
                <view
                  className="dht-flex-text-col"
                  style={{
                    marginLeft: isRtl ? '8px' : '0px',
                    marginRight: isRtl ? '0px' : '8px',
                  }}
                >
                  <text
                    className="dht-muted"
                    style={{
                      color: !sosStatus.ok
                        ? '#B91C1C'
                        : sosStatus.warn
                          ? '#92400E'
                          : '#15803D',
                      fontWeight: '700',
                      textAlign: isRtl ? 'right' : 'left',
                    }}
                  >
                    {!sosStatus.ok ? '⚠' : sosStatus.warn ? '⚠' : '✓'} {sosStatus.text}
                  </text>
                </view>
                <view className="dht-pill-compact" bindtap={() => setSosStatus(null)}>
                  <text className="dht-pill-text-active">{t.dismissBtn}</text>
                </view>
              </view>
            </view>
          ) : null}
        </view>
      ) : null}

      {hydrating ? (
        <view
          style={{
            paddingLeft: '16px',
            paddingRight: '16px',
            paddingTop: '10px',
            width: '100%',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            flexShrink: 0,
          }}
        >
          <view
            className="dht-card-soft-green"
            style={{ marginBottom: '0px', padding: '10px 14px' }}
          >
            <text
              className="dht-muted"
              style={{ color: '#15803D', fontWeight: '700', textAlign: isRtl ? 'right' : 'left' }}
            >
              ⟳ {t.loadingDataNotice}
            </text>
          </view>
        </view>
      ) : null}

      {globalError ? (
        <view
          style={{
            paddingLeft: '16px',
            paddingRight: '16px',
            paddingTop: '10px',
            width: '100%',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            flexShrink: 0,
          }}
        >
          <view
            className="dht-card-error"
            style={{ marginBottom: '0px', padding: '10px 14px' }}
          >
            <view
              className="dht-row"
              style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
            >
              <view className="dht-flex-text-col" style={{ marginLeft: '0px', marginRight: '8px' }}>
                <text
                  className="dht-muted"
                  style={{ color: '#B91C1C', fontWeight: '700', textAlign: isRtl ? 'right' : 'left' }}
                >
                  ⚠ {globalError}
                </text>
              </view>
              <view className="dht-pill-compact" bindtap={() => setGlobalError('')}>
                <text className="dht-pill-text-active">{t.dismissBtn}</text>
              </view>
            </view>
          </view>
        </view>
      ) : null}

      {activeTab === 'home' && (
        <HomeScreen
          lang={lang}
          userName={displayName}
          profileActivityLevel={profile.activityLevel}
          latestReading={latestReading}
          latestSleep={latestSleep}
          prediction={prediction}
          alerts={alerts}
          recentSessions={recentExerciseSessions}
          hcStatus={hcStatus}
          hcSyncing={hcSyncing}
          hcNotice={hcNotice}
          features={features}
          checkInConfig={checkInConfig}
          pendingCheckIns={pendingCheckIns}
          currentlySleeping={currentlySleeping}
          emergencyContacts={profile.emergencyContacts}
          lastCheckInReply={lastCheckInReply}
          checkInBusy={checkInBusy}
          sosBusy={sosBusy}
          onSyncHealthConnect={() => void handleSyncHealthConnect()}
          onConfirmCheckIn={() => void handleConfirmCheckIn()}
          onTriggerSos={() => void handleTriggerSos()}
          onQuickLogMetric={(metric) => {
            setLogPresetMetric(metric);
            setActiveTab('log');
          }}
          onOpenChat={() => setActiveTab('chat')}
          onOpenWellness={() => setActiveTab('wellness')}
          onOpenFamilySettings={() => setActiveTab('settings')}
        />
      )}

      {activeTab === 'log' && (
        <LogVitalsScreen
          lang={lang}
          ramadanMode={ramadan.enabled}
          initialMetric={logPresetMetric}
          defaultActivityLevel={profile.activityLevel}
          recentReadings={recentReadings}
          onSaveReading={handleSaveReading}
        />
      )}

      {activeTab === 'wellness' && (
        <SleepNutritionRamadanScreen
          lang={lang}
          weightKg={profile.weight}
          profileActivityLevel={profile.activityLevel}
          latestReading={latestReading}
          recentSessions={recentExerciseSessions}
          sleep={latestSleep}
          checkInConfig={checkInConfig}
          currentlySleeping={currentlySleeping}
          foodLogs={foodLogs}
          hcStatus={hcStatus}
          hcSyncing={hcSyncing}
          ramadan={ramadan}
          features={features}
          onSyncHealthConnect={() => void handleSyncHealthConnect()}
          onLogActivityLevel={handleLogActivityLevel}
          onLogWorkout={handleLogWorkout}
          onSaveSleepRoutine={handleUpdateCheckInConfig}
          onToggleRamadan={handleToggleRamadan}
          onAddFood={handleAddFood}
          onAssessRamadan={handleAssessRamadan}
        />
      )}

      {activeTab === 'chat' && (
        <view
          style={{
            flex: '1 1 auto',
            display: 'flex',
            flexDirection: 'column',
            width: '100%',
            boxSizing: 'border-box',
          }}
        >
          <view
            className="m3-segmented "
            style={{
              margin: '10px 14px 6px 14px',
              flexDirection: isRtl ? 'row-reverse' : 'row',
              boxSizing: 'border-box',
              width: 'calc(100% - 28px)',
            }}
          >
            <view
              className={chatMode === 'ai' ? 'm3-segment-btn-active' : 'm3-segment-btn'}
              bindtap={() => setChatMode('ai')}
            >
              <text className={chatMode === 'ai' ? 'dht-pill-text-active' : 'dht-pill-text'}>
                ✦ {t.chatModeAi}
              </text>
            </view>
            <view
              className={chatMode === 'care' ? 'm3-segment-btn-active' : 'm3-segment-btn'}
              bindtap={() => setChatMode('care')}
            >
              <text className={chatMode === 'care' ? 'dht-pill-text-active' : 'dht-pill-text'}>
                ✚ {t.chatModeCare}
                {careUnread > 0 ? ` · ${careUnread}` : ''}
              </text>
            </view>
          </view>

          {chatMode === 'ai' ? (
            <CompanionChatScreen
              lang={lang}
              enabled={features.geminiChat}
              sending={chat.sending}
              clearing={chat.clearing}
              errorMsg={chat.errorMsg}
              canRetry={Boolean(chat.failedMessage)}
              messages={allChatMessages}
              attachment={chat.attachment}
              phoneUpload={chat.phoneUpload}
              phoneUploadBusy={chat.phoneUploadBusy}
              onSendMessage={chat.handleSend}
              onRetry={chat.handleRetry}
              onClearChat={chat.handleClear}
              onConfirmLog={chat.confirmLog}
              onAttachDevice={chat.attachFromDevice}
              onAttachDataUrl={chat.attachFromDataUrl}
              onStartPhoneUpload={chat.startPhoneUpload}
              onCancelPhoneUpload={chat.stopPhoneUpload}
              onClearAttachment={chat.clearAttachment}
            />
          ) : (
            <CareTeamChatScreen
              lang={lang}
              userId={profile?.id ?? ''}
              onUnreadCleared={() => setCareUnread(0)}
            />
          )}
        </view>
      )}

      {activeTab === 'settings' && (
        <SettingsScreen
          lang={lang}
          profile={profile}
          features={features}
          checkInConfig={checkInConfig}
          currentlySleeping={currentlySleeping}
          onOpenSleepRoutine={() => setActiveTab('wellness')}
          onToggleFeature={(key) => void handleToggleFeature(key)}
          onSaveCheckInConfig={handleUpdateCheckInConfig}
          onSetLanguage={handleSetLanguage}
          onUpdateProfile={handleUpdateProfile}
          onChangePassword={handleChangePassword}
          onAddContact={handleAddContact}
          onRemoveContact={handleRemoveContact}
          onSignOut={handleSignOut}
        />
      )}

      <BottomNavBar
        lang={lang}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        chatBadge={careUnread}
      />
    </view>
  );
}
