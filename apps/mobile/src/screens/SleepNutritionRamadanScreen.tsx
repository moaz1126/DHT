import { useEffect, useState } from '@lynx-js/react';
import type {
  ActivityLevel,
  CheckInConfig,
  ExerciseSession,
  ExerciseType,
  FeatureToggles,
  FoodLog,
  HealthConnectStatus,
  HealthReading,
  RamadanSettings,
  SleepSession,
  SleepStage,
} from '@dht/types';
import { IconBadge, MaterialSwitch } from '../components/AndroidUi.js';
import { strings, type Lang } from '../i18n/translations.js';
import type {
  CheckInConfigPatchPayload,
  SleepRoutinePreset,
} from '../services/apiClient.js';

export interface ActionOutcome {
  ok: boolean;
  error?: string;
}

export type WorkoutCategory = ExerciseType;

export interface LogWorkoutPayload {
  type: ExerciseType;
  customLabel?: string;
  intensity: ActivityLevel;
  title: string;
  durationMinutes: number;
  distanceKm?: number;
  caloriesBurned: number;
  steps?: number;
}

type MealChoice = FoodLog['mealType'] | 'other';

interface Props {
  lang: Lang;
  weightKg: number;
  profileActivityLevel?: ActivityLevel;
  latestReading: HealthReading | null;
  recentSessions: ExerciseSession[];
  sleep?: SleepSession;
  checkInConfig: CheckInConfig;
  currentlySleeping: boolean;
  foodLogs: FoodLog[];
  hcStatus: HealthConnectStatus;
  hcSyncing?: boolean;
  ramadan: RamadanSettings;
  features: FeatureToggles;
  onSyncHealthConnect: () => void;
  onLogActivityLevel: (level: ActivityLevel) => Promise<ActionOutcome>;
  onLogWorkout: (workout: LogWorkoutPayload) => Promise<ActionOutcome>;
  onSaveSleepRoutine: (patch: CheckInConfigPatchPayload) => Promise<ActionOutcome>;
  onToggleRamadan: () => Promise<ActionOutcome>;
  onAddFood: (
    description: string,
    mealType: FoodLog['mealType'],
    customMealLabel?: string
  ) => Promise<ActionOutcome & { liveAi?: boolean }>;
  onAssessRamadan: () => Promise<ActionOutcome & { hasRecommendation?: boolean }>;
}

const STAGE_COLORS: Record<SleepStage, string> = {
  deep: '#15803D',
  rem: '#10B981',
  light: '#86EFAC',
  awake: '#F59E0B',
};

const SLEEP_PRESETS: {
  id: SleepRoutinePreset;
  start?: string;
  end?: string;
}[] = [
  { id: 'standard', start: '23:00', end: '07:00' },
  { id: 'early_bird', start: '21:30', end: '05:30' },
  { id: 'night_owl', start: '02:00', end: '10:00' },
  { id: 'shift_worker', start: '09:00', end: '17:00' },
  { id: 'ramadan_split', start: '00:30', end: '04:00' },
  { id: 'custom' },
];

const ACTIVITY_LEVELS: ActivityLevel[] = ['low', 'moderate', 'high'];

const INTENSITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  low: 0.75,
  moderate: 1.0,
  high: 1.35,
};

const WORKOUT_CATEGORIES: ExerciseType[] = [
  'walking',
  'running',
  'cycling',
  'strength',
  'swimming',
  'yoga',
  'other',
];

function normalizeHhmm(raw: string): string | null {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(raw.trim());
  if (!match) return null;
  const hh = String(Number(match[1])).padStart(2, '0');
  return `${hh}:${match[2]}`;
}

function parseHhmmToMinutes(raw: string): number | null {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(raw.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function minutesToHhmm(totalMinutes: number): string {
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
  const hh = String(Math.floor(wrapped / 60)).padStart(2, '0');
  const mm = String(wrapped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function computeSleepDurationHours(start: string, end: string): number | null {
  const s = parseHhmmToMinutes(start);
  const e = parseHhmmToMinutes(end);
  if (s === null || e === null) return null;
  let diff = e - s;
  if (diff <= 0) diff += 1440;
  return diff / 60;
}

function detectMatchingPreset(start: string, end: string): SleepRoutinePreset {
  const normStart = normalizeHhmm(start);
  const normEnd = normalizeHhmm(end);
  if (!normStart || !normEnd) return 'custom';
  const matched = SLEEP_PRESETS.find(
    (p) => p.id !== 'custom' && p.start === normStart && p.end === normEnd
  );
  return matched ? matched.id : 'custom';
}

function estimateWorkoutMetrics(
  type: ExerciseType,
  intensity: ActivityLevel,
  durationMinutes: number,
  distanceInputKm: number | null,
  weightKg: number
): { calories: number; distanceKm?: number; steps?: number } {
  const safeDur = Math.max(5, Math.min(300, durationMinutes));
  const safeWeight = weightKg > 25 && weightKg < 300 ? weightKg : 75;
  const hours = safeDur / 60;
  const mult = INTENSITY_MULTIPLIERS[intensity];

  if (type === 'walking') {
    const dist =
      distanceInputKm && distanceInputKm > 0
        ? Number(distanceInputKm.toFixed(2))
        : Number((hours * 4.8).toFixed(2));
    const baseCalories =
      distanceInputKm && distanceInputKm > 0
        ? safeWeight * dist * 0.9
        : 3.8 * safeWeight * hours;
    const calories = Math.round(baseCalories * mult);
    const steps = Math.round(
      distanceInputKm && distanceInputKm > 0 ? dist * 1320 : safeDur * 105
    );
    return { calories: Math.max(15, calories), distanceKm: dist, steps };
  }

  if (type === 'running') {
    const dist =
      distanceInputKm && distanceInputKm > 0
        ? Number(distanceInputKm.toFixed(2))
        : Number((hours * 8.6).toFixed(2));
    const baseCalories =
      distanceInputKm && distanceInputKm > 0
        ? safeWeight * dist * 1.03
        : 8.5 * safeWeight * hours;
    const calories = Math.round(baseCalories * mult);
    const steps = Math.round(
      distanceInputKm && distanceInputKm > 0 ? dist * 1080 : safeDur * 155
    );
    return { calories: Math.max(30, calories), distanceKm: dist, steps };
  }

  if (type === 'cycling') {
    const dist =
      distanceInputKm && distanceInputKm > 0
        ? Number(distanceInputKm.toFixed(2))
        : Number((hours * 18).toFixed(2));
    const calories = Math.round(6.8 * safeWeight * hours * mult);
    return { calories: Math.max(25, calories), distanceKm: dist };
  }

  const metByType: Record<'strength' | 'swimming' | 'yoga' | 'other', number> = {
    strength: 5.0,
    swimming: 7.0,
    yoga: 2.8,
    other: 4.5,
  };
  const calories = Math.round(metByType[type] * safeWeight * hours * mult);
  return {
    calories: Math.max(15, calories),
    ...(distanceInputKm && distanceInputKm > 0
      ? { distanceKm: Number(distanceInputKm.toFixed(2)) }
      : {}),
  };
}

export function SleepNutritionRamadanScreen({
  lang,
  weightKg,
  profileActivityLevel,
  latestReading,
  recentSessions,
  sleep,
  checkInConfig,
  currentlySleeping,
  foodLogs,
  hcStatus,
  hcSyncing,
  ramadan,
  features,
  onSyncHealthConnect,
  onLogActivityLevel,
  onLogWorkout,
  onSaveSleepRoutine,
  onToggleRamadan,
  onAddFood,
  onAssessRamadan,
}: Props) {
  const t = strings[lang];
  const isRtl = lang === 'ar';

  const [wellnessTab, setWellnessTab] = useState<
    'movement' | 'sleep' | 'nutrition' | 'ramadan'
  >('movement');

  // Quick Today's Activity Level state
  const [savingActivityLevel, setSavingActivityLevel] = useState(false);
  const [activityNotice, setActivityNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Quick Walk / Workout Logger state
  const [wkType, setWkType] = useState<ExerciseType>('walking');
  const [wkCustomLabel, setWkCustomLabel] = useState('');
  const [wkIntensity, setWkIntensity] = useState<ActivityLevel>('moderate');
  const [wkDurationText, setWkDurationText] = useState('30');
  const [wkDistanceText, setWkDistanceText] = useState('');
  const [wkInputKey, setWkInputKey] = useState(0);
  const [savingWorkout, setSavingWorkout] = useState(false);
  const [wkError, setWkError] = useState('');
  const [wkSuccess, setWkSuccess] = useState('');

  // Customizable Sleep Routine state
  const [draftPreset, setDraftPreset] = useState<SleepRoutinePreset>(
    checkInConfig.sleepRoutinePreset ??
      detectMatchingPreset(checkInConfig.sleepStart, checkInConfig.sleepEnd)
  );
  const [draftSleepStart, setDraftSleepStart] = useState(checkInConfig.sleepStart);
  const [draftSleepEnd, setDraftSleepEnd] = useState(checkInConfig.sleepEnd);
  const [draftSleepAware, setDraftSleepAware] = useState(checkInConfig.sleepAware);
  const [sleepInputKey, setSleepInputKey] = useState(0);
  const [savingSleep, setSavingSleep] = useState(false);
  const [sleepError, setSleepError] = useState('');
  const [sleepSuccess, setSleepSuccess] = useState('');

  useEffect(() => {
    setDraftSleepStart(checkInConfig.sleepStart);
    setDraftSleepEnd(checkInConfig.sleepEnd);
    setDraftSleepAware(checkInConfig.sleepAware);
    setDraftPreset(
      checkInConfig.sleepRoutinePreset ??
        detectMatchingPreset(checkInConfig.sleepStart, checkInConfig.sleepEnd)
    );
    setSleepInputKey((k) => k + 1);
  }, [
    checkInConfig.sleepStart,
    checkInConfig.sleepEnd,
    checkInConfig.sleepAware,
    checkInConfig.sleepRoutinePreset,
  ]);

  // Meal & Ramadan state
  const [mealDesc, setMealDesc] = useState('');
  const [customMealLabel, setCustomMealLabel] = useState('');
  const [descInputKey, setDescInputKey] = useState(0);
  const [labelInputKey, setLabelInputKey] = useState(0);
  const [mealChoice, setMealChoice] = useState<MealChoice>(
    ramadan.enabled ? 'suhoor' : 'breakfast'
  );
  const [assessingRamadan, setAssessingRamadan] = useState(false);
  const [ramadanNotice, setRamadanNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [analyzingMeal, setAnalyzingMeal] = useState(false);
  const [mealError, setMealError] = useState('');
  const [mealSuccess, setMealSuccess] = useState('');

  const totalSleepMin = sleep?.durationMinutes || 1;
  const isFlexibleMeal = mealChoice === 'snack' || mealChoice === 'other';
  const mealOptions: MealChoice[] = ramadan.enabled
    ? ['suhoor', 'iftar', 'breakfast', 'lunch', 'dinner', 'snack', 'other']
    : ['breakfast', 'lunch', 'dinner', 'snack', 'other', 'suhoor', 'iftar'];

  // Derived workout estimate
  const parsedWkDur = Number(wkDurationText.trim());
  const validWkDur =
    Number.isFinite(parsedWkDur) && parsedWkDur >= 5 && parsedWkDur <= 300
      ? Math.round(parsedWkDur)
      : 30;
  const parsedWkDist = Number(wkDistanceText.trim());
  const validWkDist =
    wkDistanceText.trim() !== '' && Number.isFinite(parsedWkDist) && parsedWkDist > 0
      ? parsedWkDist
      : null;
  const wkEstimate = estimateWorkoutMetrics(
    wkType,
    wkIntensity,
    validWkDur,
    validWkDist,
    weightKg
  );
  const currentActivityLevel = latestReading?.activityLevel ?? profileActivityLevel;

  // Derived sleep window duration
  const sleepWindowHours = computeSleepDurationHours(draftSleepStart, draftSleepEnd);

  function selectSleepPreset(presetId: SleepRoutinePreset) {
    setSleepError('');
    setSleepSuccess('');
    setDraftPreset(presetId);
    const meta = SLEEP_PRESETS.find((p) => p.id === presetId);
    if (meta?.start && meta?.end) {
      setDraftSleepStart(meta.start);
      setDraftSleepEnd(meta.end);
      setSleepInputKey((k) => k + 1);
    }
  }

  function stepSleepTime(field: 'start' | 'end', deltaMinutes: number) {
    setSleepError('');
    setSleepSuccess('');
    const current = field === 'start' ? draftSleepStart : draftSleepEnd;
    const baseMin =
      parseHhmmToMinutes(current) ?? (field === 'start' ? 23 * 60 : 7 * 60);
    const nextStr = minutesToHhmm(baseMin + deltaMinutes);
    const nextStart = field === 'start' ? nextStr : draftSleepStart;
    const nextEnd = field === 'end' ? nextStr : draftSleepEnd;
    if (field === 'start') {
      setDraftSleepStart(nextStr);
    } else {
      setDraftSleepEnd(nextStr);
    }
    setDraftPreset(detectMatchingPreset(nextStart, nextEnd));
    setSleepInputKey((k) => k + 1);
  }

  async function handleSaveSleepRoutinePress() {
    if (savingSleep) return;
    setSleepError('');
    setSleepSuccess('');

    const normStart = normalizeHhmm(draftSleepStart);
    const normEnd = normalizeHhmm(draftSleepEnd);
    if (!normStart || !normEnd) {
      setSleepError(t.sleepTimeFormatError);
      return;
    }

    const hours = computeSleepDurationHours(normStart, normEnd) ?? 8;
    const clampedTargetHours = Math.min(16, Math.max(3, Math.round(hours * 10) / 10));
    const finalPreset =
      draftPreset === 'custom' ? detectMatchingPreset(normStart, normEnd) : draftPreset;

    setDraftSleepStart(normStart);
    setDraftSleepEnd(normEnd);
    setDraftPreset(finalPreset);
    setSleepInputKey((k) => k + 1);

    setSavingSleep(true);
    const res = await onSaveSleepRoutine({
      sleepStart: normStart,
      sleepEnd: normEnd,
      sleepAware: draftSleepAware,
      sleepRoutinePreset: finalPreset,
      targetSleepHours: clampedTargetHours,
    });
    setSavingSleep(false);

    if (!res.ok) {
      setSleepError(res.error || t.sleepRoutineSaveError);
      return;
    }
    setSleepSuccess(t.sleepRoutineSaved);
  }

  async function handleQuickActivityTap(level: ActivityLevel) {
    if (savingActivityLevel) return;
    setActivityNotice(null);
    setSavingActivityLevel(true);
    const res = await onLogActivityLevel(level);
    setSavingActivityLevel(false);
    if (!res.ok) {
      setActivityNotice({ ok: false, text: res.error || t.activitySaveError });
      return;
    }
    setActivityNotice({
      ok: true,
      text: `${t.activitySavedSuccess} (${t.activityLevelShort[level]})`,
    });
  }

  async function handleSaveWorkoutPress() {
    if (savingWorkout) return;
    setWkError('');
    setWkSuccess('');

    const dur = Number(wkDurationText.trim());
    if (!Number.isFinite(dur) || dur < 5 || dur > 300) {
      setWkError(t.workoutInvalidDuration);
      return;
    }
    const roundedDur = Math.round(dur);
    const dist =
      wkDistanceText.trim() !== '' && Number.isFinite(Number(wkDistanceText.trim()))
        ? Number(wkDistanceText.trim())
        : null;

    const metrics = estimateWorkoutMetrics(
      wkType,
      wkIntensity,
      roundedDur,
      dist && dist > 0 ? dist : null,
      weightKg
    );

    const cleanCustomLabel = wkType === 'other' ? wkCustomLabel.trim() : '';
    const workoutTitle = cleanCustomLabel || t.exerciseDefaultTitles[wkType];

    setSavingWorkout(true);
    const res = await onLogWorkout({
      type: wkType,
      ...(cleanCustomLabel ? { customLabel: cleanCustomLabel } : {}),
      intensity: wkIntensity,
      title: workoutTitle,
      durationMinutes: roundedDur,
      caloriesBurned: metrics.calories,
      ...(metrics.distanceKm !== undefined ? { distanceKm: metrics.distanceKm } : {}),
      ...(metrics.steps !== undefined ? { steps: metrics.steps } : {}),
    });
    setSavingWorkout(false);

    if (!res.ok) {
      setWkError(res.error || t.saveReadingError);
      return;
    }

    setWkCustomLabel('');
    setWkDistanceText('');
    setWkInputKey((k) => k + 1);
    setWkSuccess(t.workoutSavedSuccess);
  }

  async function handleToggleRamadanPress() {
    if (assessingRamadan) return;
    setRamadanNotice(null);
    setAssessingRamadan(true);
    const res = await onToggleRamadan();
    setAssessingRamadan(false);
    if (!res.ok) {
      setRamadanNotice({ ok: false, text: res.error || t.ramadanUpdateError });
    }
  }

  async function handleAssessPress() {
    if (assessingRamadan) return;
    setRamadanNotice(null);
    setAssessingRamadan(true);
    const res = await onAssessRamadan();
    setAssessingRamadan(false);
    if (!res.ok) {
      setRamadanNotice({ ok: false, text: res.error || t.ramadanAssessError });
    } else if (!res.hasRecommendation) {
      setRamadanNotice({ ok: true, text: t.ramadanOfflineNote });
    }
  }

  function selectPresetLabel(preset: string) {
    setMealError('');
    setMealSuccess('');
    setCustomMealLabel((prev) => (prev === preset ? '' : preset));
    setLabelInputKey((k) => k + 1);
  }

  async function handleAnalyzeMealPress() {
    if (analyzingMeal) return;
    const cleanDesc = mealDesc.trim();
    const cleanLabel = isFlexibleMeal ? customMealLabel.trim() : '';
    if (!cleanDesc && !cleanLabel) {
      setMealError(t.mealEmptyError);
      setMealSuccess('');
      return;
    }

    const apiMealType: FoodLog['mealType'] =
      mealChoice === 'other' ? 'snack' : mealChoice;

    setMealError('');
    setMealSuccess('');
    setAnalyzingMeal(true);
    const res = await onAddFood(cleanDesc, apiMealType, cleanLabel || undefined);
    setAnalyzingMeal(false);
    if (!res.ok) {
      setMealError(res.error || t.mealAnalyzeError);
      return;
    }
    setMealDesc('');
    setCustomMealLabel('');
    setDescInputKey((k) => k + 1);
    setLabelInputKey((k) => k + 1);
    setMealSuccess(res.liveAi ? t.mealLoggedLiveAi : t.mealLoggedSaved);
  }

  const ramadanRec = ramadan.fastingRecommendation;
  const ramadanReasoning = ramadanRec
    ? isRtl && ramadanRec.reasoningAr
      ? ramadanRec.reasoningAr
      : ramadanRec.reasoning
    : '';
  const ramadanPrecautions = ramadanRec
    ? isRtl && ramadanRec.precautionsAr?.length
      ? ramadanRec.precautionsAr
      : ramadanRec.precautions
    : [];

  return (
    <scroll-view className="dht-scroll" scroll-orientation="vertical">
      <view className="dht-scroll-inner">
        <view className="dht-card">
          <text className="dht-card-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
            ☾ {t.tabs.wellness}
          </text>
          <text className="dht-muted" style={{ textAlign: isRtl ? 'right' : 'left' }}>
            {t.wellnessHint}
          </text>
          <view
            className="dht-grid-row"
            style={{
              marginTop: '12px',
              marginBottom: '0px',
              gap: '8px',
              flexDirection: isRtl ? 'row-reverse' : 'row',
            }}
          >
            <view className="dht-mini-stat" style={{ width: '31.5%' }}>
              <text className="dht-mini-stat-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.stepsLabel}
              </text>
              <text className="dht-mini-stat-val" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {latestReading?.steps !== undefined
                  ? latestReading.steps.toLocaleString()
                  : '--'}
              </text>
            </view>
            <view className="dht-mini-stat" style={{ width: '31.5%' }}>
              <text className="dht-mini-stat-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.wellnessStatSleep}
              </text>
              <text className="dht-mini-stat-val" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {sleep ? `${(sleep.durationMinutes / 60).toFixed(1)} ${t.hrsUnit}` : '--'}
              </text>
            </view>
            <view className="dht-mini-stat" style={{ width: '31.5%' }}>
              <text className="dht-mini-stat-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.wellnessStatMeals}
              </text>
              <text className="dht-mini-stat-val" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {foodLogs.length}
              </text>
            </view>
          </view>
          <view
            className="m3-segmented"
            style={{
              marginTop: '12px',
              marginBottom: '0px',
              flexDirection: isRtl ? 'row-reverse' : 'row',
            }}
          >
            {(
              [
                { id: 'movement', label: t.wellnessTabMovement },
                { id: 'sleep', label: t.wellnessTabSleep },
                { id: 'nutrition', label: t.wellnessTabNutrition },
                { id: 'ramadan', label: t.wellnessTabRamadan },
              ] as const
            ).map((tab) => (
              <view
                key={tab.id}
                className={
                  wellnessTab === tab.id ? 'm3-segment-btn-active' : 'm3-segment-btn'
                }
                bindtap={() => setWellnessTab(tab.id)}
              >
                <text
                  className={
                    wellnessTab === tab.id ? 'dht-pill-text-active' : 'dht-pill-text'
                  }
                >
                  {tab.label}
                </text>
              </view>
            ))}
          </view>
        </view>

        {/* Health Connect Movement & Workouts Section */}
        {wellnessTab === 'movement' && (
          <view style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
        <view className="dht-card">
          <view
            className="dht-row"
            style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: '10px' }}
          >
            <IconBadge glyph="🏃" bgColor="#DCFCE7" textColor="#15803D" />
            <view className="dht-flex-text-col">
              <text className="dht-card-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.movementWellnessTitle}
              </text>
              <text className="dht-muted" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.movementWellnessSub}
              </text>
            </view>
            {features.healthConnectSync ? (
              <view
                className="dht-pill-compact"
                style={{ opacity: hcSyncing ? 0.65 : 1 }}
                bindtap={onSyncHealthConnect}
              >
                <text className="dht-pill-text-active">
                  {hcSyncing ? t.syncingBtn : t.syncBtn}
                </text>
              </view>
            ) : null}
          </view>

          <view
            className="dht-grid-row"
            style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: '8px' }}
          >
            <view className="dht-mini-stat">
              <text className="dht-mini-stat-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.stepsLabel}
              </text>
              <text className="dht-mini-stat-val" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {latestReading?.steps !== undefined
                  ? `${latestReading.steps.toLocaleString()} ${t.stepsToday}`
                  : '--'}
              </text>
            </view>
            <view className="dht-mini-stat">
              <text className="dht-mini-stat-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.activeCaloriesLabel}
              </text>
              <text
                className="dht-mini-stat-val"
                style={{ textAlign: isRtl ? 'right' : 'left', color: '#15803D' }}
              >
                {latestReading?.activeCaloriesKcal !== undefined
                  ? `${latestReading.activeCaloriesKcal} ${t.kcal}`
                  : '--'}
              </text>
            </view>
          </view>

          <view
            className="dht-grid-row"
            style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: '8px' }}
          >
            <view className="dht-mini-stat">
              <text className="dht-mini-stat-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.totalCaloriesLabel}
              </text>
              <text className="dht-mini-stat-val" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {latestReading?.totalCaloriesKcal !== undefined
                  ? `${latestReading.totalCaloriesKcal} ${t.kcal}`
                  : '--'}
              </text>
            </view>
            <view className="dht-mini-stat">
              <text className="dht-mini-stat-label" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.distanceLabel}
              </text>
              <text className="dht-mini-stat-val" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {latestReading?.distanceKm !== undefined
                  ? `${latestReading.distanceKm} ${t.kmUnit}`
                  : '--'}
              </text>
            </view>
          </view>

          <view
            className="dht-card-soft-green"
            style={{ padding: '8px 12px', marginBottom: '12px' }}
          >
            <text
              className="dht-muted"
              style={{ color: '#15803D', fontWeight: '700', textAlign: isRtl ? 'right' : 'left' }}
            >
              ⏱ {t.activeMinutesLabel}:{' '}
              {latestReading?.activeMinutes !== undefined
                ? `${latestReading.activeMinutes} ${t.minutesShort}`
                : '--'}
            </text>
          </view>

          {/* 1-Tap Daily Activity Level Bar (No wearable needed) */}
          <view
            style={{
              display: 'flex',
              flexDirection: 'column',
              width: '100%',
              marginBottom: '12px',
              paddingBottom: '12px',
              borderBottom: '1px solid #F1F5F9',
            }}
          >
            <view
              className="dht-row"
              style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: '4px' }}
            >
              <text className="dht-settings-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.todaysActivityLevelLabel}
              </text>
              <text
                className="dht-muted"
                style={{ color: '#15803D', fontWeight: '700' }}
              >
                {savingActivityLevel
                  ? t.savingActivityLabel
                  : currentActivityLevel
                    ? t.activityLevelShort[currentActivityLevel]
                    : t.notSetLabel}
              </text>
            </view>
            <text
              className="dht-muted"
              style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '8px' }}
            >
              {t.todaysActivityLevelHint}
            </text>
            <view
              className="dht-row"
              style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
            >
              {ACTIVITY_LEVELS.map((lvl) => {
                const active = currentActivityLevel === lvl;
                return (
                  <view
                    key={lvl}
                    className={active ? 'dht-pill-active' : 'dht-pill'}
                    style={{
                      width: '31.5%',
                      boxSizing: 'border-box',
                      marginRight: '0px',
                      marginBottom: '0px',
                      display: 'flex',
                      justifyContent: 'center',
                      alignItems: 'center',
                      opacity: savingActivityLevel ? 0.65 : 1,
                    }}
                    bindtap={() => void handleQuickActivityTap(lvl)}
                  >
                    <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                      {active ? '✓ ' : ''}
                      {t.activityLevelShort[lvl]}
                    </text>
                  </view>
                );
              })}
            </view>

            {activityNotice ? (
              <view
                className={activityNotice.ok ? 'dht-card-soft-green' : 'dht-card-error'}
                style={{ marginTop: '8px', marginBottom: '0px', padding: '8px 12px' }}
              >
                <text
                  className="dht-muted"
                  style={{
                    color: activityNotice.ok ? '#15803D' : '#B91C1C',
                    fontWeight: '700',
                    textAlign: isRtl ? 'right' : 'left',
                  }}
                >
                  {activityNotice.ok ? `✓ ${activityNotice.text}` : `⚠ ${activityNotice.text}`}
                </text>
              </view>
            ) : null}
          </view>

          {/* Synced & Logged Workouts List */}
          <text
            className="dht-settings-title"
            style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '6px' }}
          >
            {t.workoutsListTitle}
          </text>
          {recentSessions.length === 0 ? (
            <text
              className="dht-muted"
              style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '10px' }}
            >
              {t.noWorkoutsYet}
            </text>
          ) : (
            <view
              style={{
                display: 'flex',
                flexDirection: 'column',
                width: '100%',
                marginBottom: '10px',
              }}
            >
              {recentSessions.slice(0, 4).map((session, idx) => (
                <view
                  key={session.id || `${session.startTime}-${idx}`}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    width: '100%',
                    paddingTop: idx === 0 ? '4px' : '8px',
                    paddingBottom: '8px',
                    borderBottom:
                      idx < Math.min(3, recentSessions.length - 1)
                        ? '1px solid #F1F5F9'
                        : 'none',
                  }}
                >
                  <view
                    className="dht-row"
                    style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
                  >
                    <view
                      className="dht-flex-text-col"
                      style={{ marginLeft: '0px', marginRight: '8px' }}
                    >
                      <text
                        className="dht-settings-title"
                        style={{ textAlign: isRtl ? 'right' : 'left' }}
                      >
                        {session.customLabel || session.title}
                      </text>
                    </view>
                    <view className="dht-pill-compact">
                      <text className="dht-pill-text-active">
                        {t.exerciseTypes[session.type]}
                      </text>
                    </view>
                  </view>
                  <text
                    className="dht-muted"
                    style={{ textAlign: isRtl ? 'right' : 'left', marginTop: '2px' }}
                  >
                    {[
                      `${session.durationMinutes} ${t.minutesShort}`,
                      session.caloriesBurned !== undefined
                        ? `${session.caloriesBurned} ${t.kcal}`
                        : '',
                      session.intensity
                        ? `${t.workoutIntensityLabel}: ${t.activityLevelShort[session.intensity]}`
                        : '',
                      session.distanceKm !== undefined ? `${session.distanceKm} ${t.kmUnit}` : '',
                      session.steps !== undefined ? `${session.steps.toLocaleString()} ${t.stepsToday}` : '',
                      session.avgBpm !== undefined ? `${session.avgBpm} ${t.bpmAvgShort}` : '',
                    ]
                      .filter(Boolean)
                      .join(' • ')}
                  </text>
                </view>
              ))}
            </view>
          )}

          {/* Quick Log Walk / Workout Mini-Form */}
          <view
            style={{
              display: 'flex',
              flexDirection: 'column',
              width: '100%',
              paddingTop: '12px',
              borderTop: '1px solid #E2E8F0',
            }}
          >
            <text
              className="dht-settings-title"
              style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '8px' }}
            >
              + {t.logWorkoutTitle}
            </text>

            <view
              className="dht-grid"
              style={{
                justifyContent: isRtl ? 'flex-end' : 'flex-start',
                gap: '6px',
                marginBottom: '6px',
              }}
            >
              {WORKOUT_CATEGORIES.map((cat) => {
                const active = wkType === cat;
                return (
                  <view
                    key={cat}
                    className={active ? 'dht-pill-active' : 'dht-pill'}
                    style={{ marginBottom: '4px' }}
                    bindtap={() => {
                      setWkType(cat);
                      setWkError('');
                      setWkSuccess('');
                    }}
                  >
                    <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                      {active ? '✓ ' : ''}
                      {t.exerciseTypes[cat]}
                    </text>
                  </view>
                );
              })}
            </view>

            {wkType === 'other' ? (
              <view style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
                <text className="dht-settings-sub" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.customActivityLabelField}
                </text>
                <input
                  key={`wk-custom-${wkInputKey}`}
                  className="dht-input"
                  style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '8px' }}
                  default-value={wkCustomLabel}
                  placeholder={t.customActivityPlaceholder}
                  bindinput={(e) => {
                    setWkCustomLabel(e.detail.value);
                    setWkError('');
                    setWkSuccess('');
                  }}
                />
              </view>
            ) : null}

            <text
              className="dht-settings-sub"
              style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '6px' }}
            >
              {t.workoutIntensityLabel}
            </text>
            <view
              className="dht-row"
              style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: '10px' }}
            >
              {ACTIVITY_LEVELS.map((lvl) => {
                const active = wkIntensity === lvl;
                return (
                  <view
                    key={lvl}
                    className={active ? 'dht-pill-active' : 'dht-pill'}
                    style={{
                      width: '31.5%',
                      boxSizing: 'border-box',
                      marginRight: '0px',
                      marginBottom: '0px',
                      display: 'flex',
                      justifyContent: 'center',
                      alignItems: 'center',
                    }}
                    bindtap={() => {
                      setWkIntensity(lvl);
                      setWkError('');
                      setWkSuccess('');
                    }}
                  >
                    <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                      {t.activityLevelShort[lvl]}
                    </text>
                  </view>
                );
              })}
            </view>

            <view
              className="dht-row"
              style={{
                flexDirection: isRtl ? 'row-reverse' : 'row',
                alignItems: 'flex-start',
              }}
            >
              <view className="dht-field-col-half">
                <text className="dht-settings-sub" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.workoutDurationLabel}
                </text>
                <input
                  key={`wk-dur-${wkInputKey}`}
                  className="dht-input"
                  style={{ textAlign: 'center', marginBottom: '8px' }}
                  type="number"
                  default-value={wkDurationText}
                  placeholder="30"
                  bindinput={(e) => {
                    setWkDurationText(e.detail.value);
                    setWkError('');
                    setWkSuccess('');
                  }}
                />
              </view>
              <view className="dht-field-col-half">
                <text className="dht-settings-sub" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.workoutDistanceLabel}
                </text>
                <input
                  key={`wk-dist-${wkInputKey}`}
                  className="dht-input"
                  style={{ textAlign: 'center', marginBottom: '8px' }}
                  type="number"
                  default-value={wkDistanceText}
                  placeholder={
                    wkEstimate.distanceKm !== undefined ? String(wkEstimate.distanceKm) : '0'
                  }
                  bindinput={(e) => {
                    setWkDistanceText(e.detail.value);
                    setWkError('');
                    setWkSuccess('');
                  }}
                />
              </view>
            </view>

            <text
              className="dht-muted"
              style={{
                color: '#15803D',
                fontWeight: '600',
                marginBottom: '8px',
                textAlign: isRtl ? 'right' : 'left',
              }}
            >
              {t.estimatedBurnLabel}: ~{wkEstimate.calories} {t.kcal}
              {wkEstimate.distanceKm !== undefined ? ` • ~${wkEstimate.distanceKm} ${t.kmUnit}` : ''}
              {wkEstimate.steps !== undefined ? ` • ~${wkEstimate.steps.toLocaleString()} ${t.stepsToday}` : ''}
            </text>

            {wkError ? (
              <view className="dht-card-error" style={{ padding: '10px 12px', marginBottom: '8px' }}>
                <text
                  className="dht-muted"
                  style={{ color: '#B91C1C', fontWeight: '700', textAlign: isRtl ? 'right' : 'left' }}
                >
                  ⚠ {wkError}
                </text>
              </view>
            ) : null}

            {wkSuccess ? (
              <view className="dht-card-soft-green" style={{ padding: '10px 12px', marginBottom: '8px' }}>
                <text
                  className="dht-muted"
                  style={{ color: '#15803D', fontWeight: '700', textAlign: isRtl ? 'right' : 'left' }}
                >
                  ✓ {wkSuccess}
                </text>
              </view>
            ) : null}

            <view
              className="dht-btn-dark"
              style={{ marginTop: '2px', opacity: savingWorkout ? 0.65 : 1 }}
              bindtap={() => void handleSaveWorkoutPress()}
            >
              <text className="dht-btn-text">
                {savingWorkout ? t.savingWorkoutBtn : t.saveWorkoutBtn}
              </text>
            </view>
          </view>
        </view>

          </view>
        )}

        {/* Sleep Recovery & Customizable Routine Section */}
        {wellnessTab === 'sleep' && (
          <view style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
        {features.sleepTracking && (
          <view className="dht-card">
            <view
              className="dht-row"
              style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
            >
              <IconBadge glyph="☾" bgColor="#E0E7FF" textColor="#4338CA" />
              <view className="dht-flex-text-col">
                <text className="dht-card-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.sleepTitle}
                </text>
                <text className="dht-muted" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {sleep
                    ? `${t.efficiencyLabel}: ${sleep.efficiencyPercent ?? '--'}% • ${t.scoreLabel}: ${sleep.score ?? '--'}/100`
                    : t.noSleepYet}
                </text>
              </view>
              <text style={{ fontSize: '24px', fontWeight: '700', color: '#15803D', flexShrink: 0 }}>
                {sleep ? `${(sleep.durationMinutes / 60).toFixed(1)}${t.hoursShort}` : '--'}
              </text>
            </view>

            {sleep && sleep.stages.length > 0 ? (
              <view style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', width: '100%' }}>
                <view className="dht-progress-track-light">
                  {sleep.stages.map((st, idx) => (
                    <view
                      key={idx}
                      style={{
                        width: `${Math.max(5, Math.round((st.durationMinutes / totalSleepMin) * 100))}%`,
                        height: '8px',
                        backgroundColor: STAGE_COLORS[st.stage],
                      }}
                    />
                  ))}
                </view>
                <view
                  className="dht-grid"
                  style={{
                    marginTop: '10px',
                    justifyContent: isRtl ? 'flex-end' : 'flex-start',
                    gap: '6px',
                  }}
                >
                  {sleep.stages.map((st, idx) => (
                    <view key={idx} className="dht-pill" style={{ marginBottom: '0px' }}>
                      <text className="dht-pill-text">
                        {t.sleepStages[st.stage]}: {st.durationMinutes}{t.minutesShort}
                      </text>
                    </view>
                  ))}
                </view>
              </view>
            ) : null}

            {/* Personal Sleep Routine Configurator */}
            <view
              style={{
                display: 'flex',
                flexDirection: 'column',
                width: '100%',
                marginTop: '14px',
                paddingTop: '14px',
                borderTop: '1px solid #E2E8F0',
              }}
            >
              <view
                className="dht-row"
                style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: '4px' }}
              >
                <view
                  className="dht-flex-text-col"
                  style={{ marginLeft: '0px', marginRight: '8px' }}
                >
                  <text
                    className="dht-settings-title"
                    style={{ textAlign: isRtl ? 'right' : 'left' }}
                  >
                    {t.sleepRoutineSectionTitle}
                  </text>
                </view>
                <view
                  className="dht-pill-compact"
                  style={{
                    backgroundColor: currentlySleeping ? '#E0E7FF' : '#DCFCE7',
                    borderColor: currentlySleeping ? '#6366F1' : '#22C55E',
                  }}
                >
                  <text
                    className="dht-pill-text-active"
                    style={{ color: currentlySleeping ? '#4338CA' : '#15803D' }}
                  >
                    {sleepWindowHours !== null
                      ? `${sleepWindowHours.toFixed(1)} ${t.hrsUnit}`
                      : '--'}
                  </text>
                </view>
              </view>

              <text
                className="dht-muted"
                style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '10px' }}
              >
                {currentlySleeping
                  ? `😴 ${t.sleepingNowBadge} (${checkInConfig.sleepStart}–${checkInConfig.sleepEnd})`
                  : t.sleepRoutineSubtitle}
              </text>

              {/* Preset Chips */}
              <view
                className="dht-grid"
                style={{
                  justifyContent: isRtl ? 'flex-end' : 'flex-start',
                  gap: '6px',
                  marginBottom: '8px',
                }}
              >
                {SLEEP_PRESETS.map((preset) => {
                  const active = draftPreset === preset.id;
                  return (
                    <view
                      key={preset.id}
                      className={active ? 'dht-pill-active' : 'dht-pill'}
                      style={{ marginBottom: '4px' }}
                      bindtap={() => selectSleepPreset(preset.id)}
                    >
                      <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                        {active ? '✓ ' : ''}
                        {t.sleepPresets[preset.id]}
                      </text>
                    </view>
                  );
                })}
              </view>

              {/* Bedtime Stepper & Input */}
              <text
                className="dht-settings-sub"
                style={{ textAlign: isRtl ? 'right' : 'left', marginTop: '4px' }}
              >
                {t.bedtimeLabel}
              </text>
              <view
                className="dht-stepper-row"
                style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
              >
                <view
                  className="dht-step-btn"
                  style={{ width: '22%' }}
                  bindtap={() => stepSleepTime('start', -30)}
                >
                  <text className="dht-step-btn-text" style={{ fontSize: '13px' }}>
                    −30{t.minutesShort}
                  </text>
                </view>
                <input
                  key={`sleep-start-${sleepInputKey}`}
                  className="dht-input"
                  style={{
                    width: '50%',
                    marginTop: '0px',
                    marginBottom: '0px',
                    textAlign: 'center',
                  }}
                  default-value={draftSleepStart}
                  placeholder="23:00"
                  bindinput={(e) => {
                    const val = e.detail.value;
                    setDraftSleepStart(val);
                    setDraftPreset(detectMatchingPreset(val, draftSleepEnd));
                    setSleepError('');
                    setSleepSuccess('');
                  }}
                />
                <view
                  className="dht-step-btn"
                  style={{ width: '22%' }}
                  bindtap={() => stepSleepTime('start', 30)}
                >
                  <text className="dht-step-btn-text" style={{ fontSize: '13px' }}>
                    +30{t.minutesShort}
                  </text>
                </view>
              </view>

              {/* Wake Time Stepper & Input */}
              <text className="dht-settings-sub" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.wakeTimeLabel}
              </text>
              <view
                className="dht-stepper-row"
                style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
              >
                <view
                  className="dht-step-btn"
                  style={{ width: '22%' }}
                  bindtap={() => stepSleepTime('end', -30)}
                >
                  <text className="dht-step-btn-text" style={{ fontSize: '13px' }}>
                    −30{t.minutesShort}
                  </text>
                </view>
                <input
                  key={`sleep-end-${sleepInputKey}`}
                  className="dht-input"
                  style={{
                    width: '50%',
                    marginTop: '0px',
                    marginBottom: '0px',
                    textAlign: 'center',
                  }}
                  default-value={draftSleepEnd}
                  placeholder="07:00"
                  bindinput={(e) => {
                    const val = e.detail.value;
                    setDraftSleepEnd(val);
                    setDraftPreset(detectMatchingPreset(draftSleepStart, val));
                    setSleepError('');
                    setSleepSuccess('');
                  }}
                />
                <view
                  className="dht-step-btn"
                  style={{ width: '22%' }}
                  bindtap={() => stepSleepTime('end', 30)}
                >
                  <text className="dht-step-btn-text" style={{ fontSize: '13px' }}>
                    +30{t.minutesShort}
                  </text>
                </view>
              </view>

              {/* Sleep-Aware Check-In Protection Toggle */}
              <view
                className="dht-settings-row"
                style={{
                  flexDirection: isRtl ? 'row-reverse' : 'row',
                  paddingTop: '8px',
                  paddingBottom: '8px',
                }}
                bindtap={() => {
                  setDraftSleepAware((prev) => !prev);
                  setSleepError('');
                  setSleepSuccess('');
                }}
              >
                <view
                  className="dht-flex-text-col"
                  style={{ marginLeft: '0px', marginRight: '10px' }}
                >
                  <text
                    className="dht-settings-title"
                    style={{ textAlign: isRtl ? 'right' : 'left' }}
                  >
                    {t.sleepAwareProtectionLabel}
                  </text>
                  <text
                    className="dht-settings-sub"
                    style={{ textAlign: isRtl ? 'right' : 'left' }}
                  >
                    {t.sleepAwareProtectionSub}
                  </text>
                </view>
                <MaterialSwitch checked={draftSleepAware} isRtl={isRtl} />
              </view>

              {sleepError ? (
                <view
                  className="dht-card-error"
                  style={{ padding: '10px 12px', marginTop: '4px', marginBottom: '8px' }}
                >
                  <text
                    className="dht-muted"
                    style={{
                      color: '#B91C1C',
                      fontWeight: '700',
                      textAlign: isRtl ? 'right' : 'left',
                    }}
                  >
                    ⚠ {sleepError}
                  </text>
                </view>
              ) : null}

              {sleepSuccess ? (
                <view
                  className="dht-card-soft-green"
                  style={{ padding: '10px 12px', marginTop: '4px', marginBottom: '8px' }}
                >
                  <text
                    className="dht-muted"
                    style={{
                      color: '#15803D',
                      fontWeight: '700',
                      textAlign: isRtl ? 'right' : 'left',
                    }}
                  >
                    ✓ {sleepSuccess}
                  </text>
                </view>
              ) : null}

              <view
                className="dht-btn-primary"
                style={{ opacity: savingSleep ? 0.65 : 1 }}
                bindtap={() => void handleSaveSleepRoutinePress()}
              >
                <text className="dht-btn-text">
                  {savingSleep ? t.savingSleepRoutineBtn : t.saveSleepRoutineBtn}
                </text>
              </view>
            </view>
          </view>
        )}

          </view>
        )}

        {/* Ramadan Mode Section */}
        {wellnessTab === 'ramadan' && (
          <view style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
        <view className="dht-card-soft-green">
          <view
            className="dht-row"
            style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
          >
            <IconBadge glyph="🌙" bgColor="#FEF3C7" textColor="#B45309" />
            <view className="dht-flex-text-col">
              <text className="dht-card-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.ramadanTitle}
              </text>
              <text className="dht-muted" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                {t.suhoorLabel}: {ramadan.suhoorTime} • {t.iftarLabel}: {ramadan.iftarTime}
              </text>
            </view>
            <MaterialSwitch
              checked={ramadan.enabled}
              isRtl={isRtl}
              onToggle={() => void handleToggleRamadanPress()}
            />
          </view>

          {ramadanRec ? (
            <view
              className="dht-card"
              style={{ marginTop: '12px', marginBottom: '8px', padding: '12px' }}
            >
              <view
                className="dht-row"
                style={{ flexDirection: isRtl ? 'row-reverse' : 'row', marginBottom: '4px' }}
              >
                <view
                  className="dht-flex-text-col"
                  style={{ marginLeft: '0px', marginRight: '8px' }}
                >
                  <text
                    className="dht-settings-title"
                    style={{
                      textAlign: isRtl ? 'right' : 'left',
                      color: ramadanRec.recommended ? '#15803D' : '#DC2626',
                    }}
                  >
                    {ramadanRec.recommended
                      ? `✓ ${t.fastingSafeTitle}`
                      : `⚠ ${t.fastingUnsafeTitle}`}
                  </text>
                </view>
                <view
                  className="dht-vital-status"
                  style={{
                    backgroundColor:
                      ramadanRec.riskLevel === 'high'
                        ? '#FEE2E2'
                        : ramadanRec.riskLevel === 'moderate'
                          ? '#FEF3C7'
                          : '#DCFCE7',
                  }}
                >
                  <text
                    style={{
                      fontSize: '10px',
                      fontWeight: '700',
                      color:
                        ramadanRec.riskLevel === 'high'
                          ? '#DC2626'
                          : ramadanRec.riskLevel === 'moderate'
                            ? '#B45309'
                            : '#15803D',
                    }}
                  >
                    {t.ramadanRiskLevels[ramadanRec.riskLevel]}
                  </text>
                </view>
              </view>

              <text
                className="dht-body"
                style={{ marginTop: '4px', textAlign: isRtl ? 'right' : 'left' }}
              >
                {ramadanReasoning}
              </text>

              {ramadanPrecautions.length > 0 ? (
                <view
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    width: '100%',
                    marginTop: '8px',
                    paddingTop: '8px',
                    borderTop: '1px solid #F1F5F9',
                  }}
                >
                  <text
                    className="dht-settings-sub"
                    style={{
                      fontWeight: '700',
                      color: '#0F172A',
                      marginBottom: '4px',
                      textAlign: isRtl ? 'right' : 'left',
                    }}
                  >
                    {t.ramadanPrecautionsTitle}
                  </text>
                  {ramadanPrecautions.map((item, idx) => (
                    <text
                      key={idx}
                      className="dht-muted"
                      style={{ marginTop: '2px', textAlign: isRtl ? 'right' : 'left' }}
                    >
                      • {item}
                    </text>
                  ))}
                </view>
              ) : null}
            </view>
          ) : null}

          {ramadanNotice ? (
            <view
              className={ramadanNotice.ok ? 'dht-card' : 'dht-card-error'}
              style={{ marginTop: '10px', marginBottom: '8px', padding: '10px 12px' }}
            >
              <text
                className="dht-muted"
                style={{
                  color: ramadanNotice.ok ? '#475569' : '#B91C1C',
                  fontWeight: '600',
                  textAlign: isRtl ? 'right' : 'left',
                }}
              >
                {ramadanNotice.text}
              </text>
            </view>
          ) : null}

          <view
            className="dht-btn-dark"
            style={{ opacity: assessingRamadan ? 0.65 : 1 }}
            bindtap={() => void handleAssessPress()}
          >
            <text className="dht-btn-text">
              {assessingRamadan ? t.ramadanAssessingBtn : t.ramadanAssessBtn}
            </text>
          </view>
        </view>

          </view>
        )}

        {/* Food & Health Connect Nutrition */}
        {wellnessTab === 'nutrition' && (
          <view style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
        {features.nutritionTracking && (
          <view className="dht-card">
            <view
              className="dht-row"
              style={{ flexDirection: isRtl ? 'row-reverse' : 'row' }}
            >
              <IconBadge glyph="♨" bgColor="#FEF3C7" textColor="#B45309" />
              <view className="dht-flex-text-col">
                <text className="dht-card-title" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {t.nutritionTitle}
                </text>
                <text className="dht-muted" style={{ textAlign: isRtl ? 'right' : 'left' }}>
                  {hcStatus.hasExternalNutritionApp
                    ? `${t.nutritionAppDetected} ${hcStatus.externalNutritionAppName}`
                    : t.nutritionFallbackNote}
                </text>
              </view>
            </view>

            <view
              className="dht-grid"
              style={{
                marginTop: '12px',
                justifyContent: isRtl ? 'flex-end' : 'flex-start',
                gap: '6px',
              }}
            >
              {mealOptions.map((choice) => {
                const active = mealChoice === choice;
                const label =
                  choice === 'other' ? t.otherMealOption : t.mealTypes[choice];
                return (
                  <view
                    key={choice}
                    className={active ? 'dht-pill-active' : 'dht-pill'}
                    style={{ marginBottom: '4px' }}
                    bindtap={() => {
                      setMealChoice(choice);
                      setMealError('');
                      setMealSuccess('');
                    }}
                  >
                    <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                      {label}
                    </text>
                  </view>
                );
              })}
            </view>

            {isFlexibleMeal ? (
              <view
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  width: '100%',
                  marginTop: '8px',
                }}
              >
                <text
                  className="dht-settings-sub"
                  style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '6px' }}
                >
                  {t.quickPresetsLabel}
                </text>
                <view
                  className="dht-grid"
                  style={{
                    justifyContent: isRtl ? 'flex-end' : 'flex-start',
                    gap: '6px',
                    marginBottom: '6px',
                  }}
                >
                  {t.mealPresets.map((preset) => {
                    const active = customMealLabel === preset;
                    return (
                      <view
                        key={preset}
                        className={active ? 'dht-pill-active' : 'dht-pill'}
                        style={{ marginBottom: '4px' }}
                        bindtap={() => selectPresetLabel(preset)}
                      >
                        <text className={active ? 'dht-pill-text-active' : 'dht-pill-text'}>
                          {active ? '✓ ' : ''}
                          {preset}
                        </text>
                      </view>
                    );
                  })}
                </view>

                <text
                  className="dht-settings-sub"
                  style={{ textAlign: isRtl ? 'right' : 'left' }}
                >
                  {t.customMealLabelField}
                </text>
                <input
                  key={`meal-label-${labelInputKey}`}
                  className="dht-input"
                  style={{ textAlign: isRtl ? 'right' : 'left', marginBottom: '6px' }}
                  default-value={customMealLabel}
                  placeholder={t.customMealLabelPlaceholder}
                  bindinput={(e) => {
                    setCustomMealLabel(e.detail.value);
                    setMealError('');
                    setMealSuccess('');
                  }}
                />
              </view>
            ) : null}

            <input
              key={`meal-desc-${descInputKey}`}
              className="dht-input"
              style={{ textAlign: isRtl ? 'right' : 'left' }}
              default-value=""
              placeholder={t.mealPlaceholder}
              bindinput={(e) => {
                setMealDesc(e.detail.value);
                setMealError('');
                setMealSuccess('');
              }}
            />

            {mealError ? (
              <view className="dht-card-error" style={{ padding: '10px 12px', marginBottom: '8px' }}>
                <text
                  className="dht-muted"
                  style={{ color: '#B91C1C', fontWeight: '700', textAlign: isRtl ? 'right' : 'left' }}
                >
                  ⚠ {mealError}
                </text>
              </view>
            ) : null}

            {mealSuccess ? (
              <view className="dht-card-soft-green" style={{ padding: '10px 12px', marginBottom: '8px' }}>
                <text
                  className="dht-muted"
                  style={{ color: '#15803D', fontWeight: '700', textAlign: isRtl ? 'right' : 'left' }}
                >
                  ✓ {mealSuccess}
                </text>
              </view>
            ) : null}

            <view
              className="dht-btn-primary"
              style={{ opacity: analyzingMeal ? 0.65 : 1 }}
              bindtap={() => void handleAnalyzeMealPress()}
            >
              <text className="dht-btn-text">
                {analyzingMeal ? t.analyzingMealBtn : t.analyzeMealBtn}
              </text>
            </view>

            {foodLogs.map((log) => {
              const mealHeader = log.customMealLabel || t.mealTypes[log.mealType];
              const itemSummary =
                log.items.map((item) => item.name).filter(Boolean).join(isRtl ? '، ' : ', ') ||
                log.sourceApp ||
                log.source;
              const impactNote =
                isRtl && log.aiImpactNoteAr ? log.aiImpactNoteAr : log.aiImpactNote;

              return (
                <view
                  key={log.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    width: '100%',
                    marginTop: '10px',
                    paddingTop: '10px',
                    borderTop: '1px solid #F1F5F9',
                  }}
                >
                  <text
                    className="dht-settings-title"
                    style={{ textAlign: isRtl ? 'right' : 'left' }}
                  >
                    {mealHeader} • {itemSummary}
                  </text>
                  <text
                    className="dht-muted"
                    style={{ textAlign: isRtl ? 'right' : 'left' }}
                  >
                    {log.totalCalories} {t.kcal} | {log.totalCarbs}g {t.carbs} | {log.totalSodium}mg{' '}
                    {t.sodium}
                  </text>
                  {impactNote ? (
                    <text
                      className="dht-muted"
                      style={{
                        color: '#15803D',
                        marginTop: '3px',
                        textAlign: isRtl ? 'right' : 'left',
                      }}
                    >
                      ✦ {impactNote}
                    </text>
                  ) : null}
                </view>
              );
            })}
          </view>
        )}
          </view>
        )}
      </view>
    </scroll-view>
  );
}
