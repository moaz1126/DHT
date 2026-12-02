import { randomUUID } from 'node:crypto';
import type {
  ActivityLevel,
  Alert,
  CheckInConfig,
  ClinicalReport,
  DailyPrediction,
  FoodLog,
  HealthReading,
  HospitalAiChatMessageInput,
  HospitalAiChatResponse,
  HospitalAiCommandProposal,
  HospitalAiCommandType,
  HospitalStaffRole,
  PersistedHospitalChatMessage,
  PhysicianNote,
  RamadanSettings,
  SleepSession,
  StaffPermission,
  UserProfile,
} from '@dht/types';
import { env } from '../config/env';
import type {
  HospitalRecord,
  SqliteStore,
  StoredAiChatMessage,
} from '../store/sqliteStore';
import { getCommandRequiredPermission, hasStaffPermission } from './permissions';
import { resolveEffectiveActivityLevel } from './profileHelpers';

export function buildHospitalGlobalSessionKey(hospitalId: string, staffId: string): string {
  return `hospital:${hospitalId}:staff:${staffId}:global`;
}

export function buildHospitalPatientSessionKey(
  hospitalId: string,
  staffId: string,
  patientId: string
): string {
  return `hospital:${hospitalId}:staff:${staffId}:patient:${patientId}`;
}

export interface HospitalStaffContext {
  role: HospitalStaffRole;
  permissions: StaffPermission[];
}

const NAVIGATION_COMMAND_TYPES = new Set<HospitalAiCommandType>([
  'open_patient_tab',
  'open_report_tab',
  'open_alerts_view',
  'select_patient_spotlight',
  'set_chart_mode',
]);

const KNOWN_COMMAND_TYPES = new Set<HospitalAiCommandType>([
  ...NAVIGATION_COMMAND_TYPES,
  'acknowledge_alert',
  'notify_family',
  'add_physician_note',
  'update_patient_fields',
  'generate_report',
  'create_staff_member',
]);

/**
 * Normalizes the AI service's snake_case command payloads and recomputes
 * `allowedForCurrentUser` from the stored staff record (authoritative).
 */
export function normalizeHospitalCommands(
  raw: unknown,
  staff?: HospitalStaffContext
): HospitalAiCommandProposal[] {
  if (!Array.isArray(raw)) return [];

  const normalized: HospitalAiCommandProposal[] = [];
  for (const item of raw.slice(0, 5)) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const type = String(record.type || '') as HospitalAiCommandType;
    if (!KNOWN_COMMAND_TYPES.has(type)) continue;

    const params =
      record.params && typeof record.params === 'object' && !Array.isArray(record.params)
        ? (record.params as Record<string, unknown>)
        : {};

    const requiredPermission =
      getCommandRequiredPermission(type, params) ??
      (typeof record.required_permission === 'string'
        ? (record.required_permission as StaffPermission)
        : typeof record.requiredPermission === 'string'
          ? (record.requiredPermission as StaffPermission)
          : undefined);

    const allowedForCurrentUser =
      !requiredPermission || (staff ? hasStaffPermission(staff, requiredPermission) : false);

    const titleAr =
      typeof record.title_ar === 'string'
        ? record.title_ar
        : typeof record.titleAr === 'string'
          ? record.titleAr
          : undefined;
    const descriptionAr =
      typeof record.description_ar === 'string'
        ? record.description_ar
        : typeof record.descriptionAr === 'string'
          ? record.descriptionAr
          : undefined;

    normalized.push({
      id: String(record.id || `cmd-${normalized.length + 1}-${type}`),
      type,
      title: String(record.title || type),
      ...(titleAr ? { titleAr } : {}),
      description: String(record.description || ''),
      ...(descriptionAr ? { descriptionAr } : {}),
      kind: NAVIGATION_COMMAND_TYPES.has(type) ? 'navigation' : 'mutation',
      ...(requiredPermission ? { requiredPermission } : {}),
      allowedForCurrentUser,
      ...(record.executed === true ? { executed: true } : {}),
      ...(typeof record.executedAt === 'string' ? { executedAt: record.executedAt } : {}),
      ...(typeof record.executionResult === 'string'
        ? { executionResult: record.executionResult }
        : {}),
      params,
    });
  }
  return normalized;
}

export function toPersistedHospitalChatMessages(
  messages: StoredAiChatMessage[],
  staff?: HospitalStaffContext
): PersistedHospitalChatMessage[] {
  return messages.map((m) => ({
    id: m.id,
    role: m.role,
    content: m.content,
    ...(m.liveAi !== undefined ? { liveAi: m.liveAi } : {}),
    ...(m.modelUsed ? { modelUsed: m.modelUsed } : {}),
    ...(m.referencedPatients ? { referencedPatients: m.referencedPatients } : {}),
    ...(m.suggestedFollowUps ? { suggestedFollowUps: m.suggestedFollowUps } : {}),
    ...(m.proposedCommands?.length
      ? { proposedCommands: normalizeHospitalCommands(m.proposedCommands, staff) }
      : {}),
    createdAt: m.createdAt,
  }));
}

function resolveHospitalChatHistory(
  store: SqliteStore,
  sessionKey: string | undefined,
  clientHistory: HospitalAiChatMessageInput[]
): HospitalAiChatMessageInput[] {
  if (!sessionKey) return clientHistory;
  const persisted = store.listChatMessages(sessionKey, 40);
  if (persisted.length === 0) return clientHistory;
  return persisted.map((m) => ({ role: m.role, content: m.content }));
}

function persistHospitalChatTurn(
  store: SqliteStore,
  sessionKey: string | undefined,
  message: string,
  userCreatedAt: string,
  response: HospitalAiChatResponse
): void {
  if (!sessionKey) return;
  store.appendChatMessages(sessionKey, [
    {
      role: 'user',
      content: message,
      createdAt: userCreatedAt,
    },
    {
      id: response.id,
      role: 'assistant',
      content: response.content,
      liveAi: response.liveAi,
      modelUsed: response.modelUsed,
      referencedPatients: response.referencedPatients,
      suggestedFollowUps: response.suggestedFollowUps,
      ...(response.proposedCommands?.length
        ? { proposedCommands: response.proposedCommands }
        : {}),
      createdAt: response.createdAt,
    },
  ]);
}

export interface AiWeeklyReportPayload {
  summary_title?: string;
  summary_title_ar?: string;
  clinical_narrative?: string;
  clinical_narrative_ar?: string;
  key_trends?: string[];
  key_trends_ar?: string[];
  risk_level?: ClinicalReport['riskLevel'];
  recommended_actions?: string[];
  recommended_actions_ar?: string[];
  sleep_summary?: string;
  sleep_summary_ar?: string;
  nutrition_summary?: string;
  nutrition_summary_ar?: string;
  ramadan_summary?: string;
  ramadan_summary_ar?: string;
  source_model?: string;
}

const CONDITION_LABELS_AR: Record<string, string> = {
  hypertension: 'ارتفاع ضغط الدم',
  diabetes: 'داء السكري',
  heart_disease: 'أمراض القلب',
};

const MEAL_LABELS_AR: Record<string, string> = {
  suhoor: 'السحور',
  iftar: 'الإفطار',
  breakfast: 'الفطور',
  lunch: 'الغداء',
  dinner: 'العشاء',
  snack: 'وجبة خفيفة',
};

function nonEmptyString(val?: string | null): string | undefined {
  const trimmed = val?.trim();
  return trimmed ? trimmed : undefined;
}

function nonEmptyArray(arr?: string[] | null): string[] | undefined {
  if (!Array.isArray(arr)) return undefined;
  const cleaned = arr.map((item) => item.trim()).filter(Boolean);
  return cleaned.length > 0 ? cleaned : undefined;
}

function buildAiHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (env.aiInternalKey) {
    headers['X-Internal-Key'] = env.aiInternalKey;
  }
  return headers;
}

function formatConditionsAr(conditions: UserProfile['conditions']): string {
  if (!conditions.length) return 'المتابعة الصحية العامة';
  return conditions.map((c) => CONDITION_LABELS_AR[c] || c).join('، ');
}

function buildArabicFallbackTrends(
  lastReading?: HealthReading,
  lastSleep?: SleepSession,
  foods: FoodLog[] = []
): string[] {
  const trends: string[] = [];
  if (lastReading?.bpSystolic && lastReading?.bpDiastolic) {
    trends.push(
      `أحدث قراءة لضغط الدم: ${lastReading.bpSystolic}/${lastReading.bpDiastolic} ملم زئبق.`
    );
  }
  if (lastReading?.glucoseMgDl !== undefined) {
    trends.push(`أحدث قراءة لسكر الدم: ${lastReading.glucoseMgDl} ملغ/ديسيلتر.`);
  }
  if (lastReading?.steps !== undefined) {
    const calText =
      lastReading.activeCaloriesKcal !== undefined
        ? ` (${lastReading.activeCaloriesKcal} سعرة نشطة)`
        : '';
    trends.push(`النشاط اليومي المسجل: ${lastReading.steps} خطوة${calText}.`);
  }
  if (lastSleep) {
    trends.push(
      `مدة آخر جلسة نوم مسجلة ${(lastSleep.durationMinutes / 60).toFixed(1)} ساعة بدرجة تعافٍ ${lastSleep.score ?? '--'}/100.`
    );
  }
  if (foods.length > 0) {
    const lastFood = foods[foods.length - 1];
    trends.push(
      `إجمالي السعرات في آخر وجبة مسجلة: ${lastFood.totalCalories} سعرة حرارية.`
    );
  }
  if (trends.length === 0) {
    trends.push('استمرار جمع القياسات الحيوية بشكل منتظم عبر التوأم الصحي الرقمي.');
  }
  return trends;
}

export function buildClinicalReportAiPayload(params: {
  locale: 'en' | 'ar';
  profile: UserProfile;
  readings: HealthReading[];
  sleeps: SleepSession[];
  foods: FoodLog[];
  ramadan?: RamadanSettings;
}) {
  const { locale, profile, readings, sleeps, foods, ramadan } = params;
  return {
    locale,
    user: {
      user_id: profile.id,
      name: profile.name,
      name_ar: profile.nameAr,
      age: profile.age,
      weight_kg: profile.weight,
      activity_level: profile.activityLevel,
      conditions: profile.conditions,
      diabetes_type: profile.diabetesType,
      medications: profile.medications.map((m) => `${m.name} ${m.dosage}`),
      language: locale,
      ramadan_mode: Boolean(ramadan?.enabled),
    },
    readings: readings.slice(-30).map((r) => ({
      timestamp: r.timestamp,
      bp_systolic: r.bpSystolic,
      bp_diastolic: r.bpDiastolic,
      resting_bpm: r.restingBpm,
      glucose_mg_dl: r.glucoseMgDl,
      spo2: r.spo2,
      steps: r.steps,
      active_minutes: r.activeMinutes,
      activity_level: r.activityLevel,
      active_calories_kcal: r.activeCaloriesKcal,
      total_calories_kcal: r.totalCaloriesKcal,
      distance_km: r.distanceKm,
      medication_taken: r.medicationTaken,
      fasting_status: r.fastingStatus,
    })),
    sleep_sessions: sleeps.slice(-14).map((s) => ({
      start_time: s.startTime,
      end_time: s.endTime,
      duration_minutes: s.durationMinutes,
      efficiency_percent: s.efficiencyPercent,
      score: s.score,
    })),
    food_logs: foods.slice(-14).map((f) => ({
      timestamp: f.timestamp,
      meal_type: f.mealType,
      total_calories: f.totalCalories,
      total_carbs: f.totalCarbs,
      total_sodium: f.totalSodium,
      total_sugar: f.totalSugar,
      total_saturated_fat: f.totalSaturatedFat,
    })),
  };
}

export function buildBilingualClinicalReport(params: {
  locale: 'en' | 'ar';
  scope: ClinicalReport['scope'];
  author: string;
  hospital?: HospitalRecord;
  profile: UserProfile;
  readings: HealthReading[];
  sleeps: SleepSession[];
  foods: FoodLog[];
  lastPred?: DailyPrediction;
  ramadan?: RamadanSettings;
  notes: PhysicianNote[];
  aiReport: AiWeeklyReportPayload | null;
}): ClinicalReport {
  const {
    locale,
    scope,
    author,
    hospital,
    profile,
    readings,
    sleeps,
    foods,
    lastPred,
    ramadan,
    notes,
    aiReport,
  } = params;

  const lastReading = readings[readings.length - 1];
  const lastSleep = sleeps[sleeps.length - 1];
  const latestFood = foods.length > 0 ? foods[foods.length - 1] : undefined;
  const riskScore = lastPred?.overallRiskScore ?? 0.25;
  const riskLevel: ClinicalReport['riskLevel'] =
    aiReport?.risk_level ??
    (riskScore >= 0.8
      ? 'critical'
      : riskScore >= 0.6
        ? 'high'
        : riskScore >= 0.35
          ? 'moderate'
          : 'low');

  const isAr = locale === 'ar';
  const displayName = isAr ? profile.nameAr || profile.name : profile.name;
  const hospitalName = isAr
    ? hospital?.nameAr || hospital?.name || 'مستشفى شريك لمنصة التوأم الصحي الرقمي'
    : hospital?.name || 'DHT Partner Hospital';

  const summaryTitle = isAr
    ? nonEmptyString(aiReport?.summary_title_ar) ||
      nonEmptyString(aiReport?.summary_title) ||
      `تقرير التوأم الصحي السريري — ${displayName}`
    : nonEmptyString(aiReport?.summary_title) || `Clinical Health Twin Report — ${displayName}`;

  const executiveSummary = isAr
    ? nonEmptyString(aiReport?.clinical_narrative_ar) ||
      nonEmptyString(aiReport?.clinical_narrative) ||
      nonEmptyString(lastPred?.geminiNarrativeAr) ||
      `يخضع المريض ${displayName} (${profile.age} عاماً) للمتابعة السريرية المستمرة لحالة ${formatConditionsAr(profile.conditions)} بدرجة خطورة حالية ${Math.round(riskScore * 100)}%.`
    : nonEmptyString(aiReport?.clinical_narrative) ||
      nonEmptyString(lastPred?.geminiNarrative) ||
      `${profile.name} (${profile.age}y) is actively monitored for ${profile.conditions.join(', ') || 'general wellness'}.`;

  const keyTrends = isAr
    ? nonEmptyArray(aiReport?.key_trends_ar) ||
      nonEmptyArray(aiReport?.key_trends) ||
      nonEmptyArray(lastPred?.recommendedActionsAr) ||
      buildArabicFallbackTrends(lastReading, lastSleep, foods)
    : nonEmptyArray(aiReport?.key_trends) ||
      nonEmptyArray(lastPred?.recommendedActions) ||
      ['Consistent telemetry collection active'];

  const sleepAnalysis = isAr
    ? nonEmptyString(aiReport?.sleep_summary_ar) ||
      nonEmptyString(aiReport?.sleep_summary) ||
      (lastSleep
        ? `سجلت آخر جلسة نوم ${(lastSleep.durationMinutes / 60).toFixed(1)} ساعة بكفاءة ${lastSleep.efficiencyPercent ?? '--'}% ودرجة تعافٍ ${lastSleep.score ?? '--'}/100.`
        : 'لم تتم مزامنة جلسات نوم حتى الآن.')
    : nonEmptyString(aiReport?.sleep_summary) ||
      (lastSleep
        ? `Latest sleep session recorded ${(lastSleep.durationMinutes / 60).toFixed(1)}h with efficiency ${lastSleep.efficiencyPercent ?? '--'}% and recovery score ${lastSleep.score ?? '--'}/100.`
        : 'No sleep sessions synced yet.');

  const mealLabelAr = latestFood
    ? latestFood.customMealLabel || MEAL_LABELS_AR[latestFood.mealType] || 'الوجبة'
    : '';
  const mealLabelEn = latestFood ? latestFood.customMealLabel || latestFood.mealType : '';

  const nutritionAnalysis = isAr
    ? nonEmptyString(aiReport?.nutrition_summary_ar) ||
      nonEmptyString(aiReport?.nutrition_summary) ||
      (latestFood
        ? `أحدث سجل تغذية (${mealLabelAr}): ${latestFood.totalCalories} سعرة حرارية، ${latestFood.totalCarbs} غ كربوهيدرات، ${latestFood.totalSodium} ملغ صوديوم.`
        : 'لم يتم تسجيل وجبات غذائية خلال الفترة الحالية.')
    : nonEmptyString(aiReport?.nutrition_summary) ||
      (latestFood
        ? `Recent ${mealLabelEn} log: ${latestFood.totalCalories} kcal, ${latestFood.totalCarbs}g carbs, ${latestFood.totalSodium}mg sodium.`
        : 'No dietary logs submitted in current window.');

  const ramadanAssessment = isAr
    ? nonEmptyString(aiReport?.ramadan_summary_ar) ||
      nonEmptyString(aiReport?.ramadan_summary) ||
      nonEmptyString(ramadan?.fastingRecommendation?.reasoningAr) ||
      (ramadan?.enabled
        ? ramadan.fastingRecommendation?.recommended === false
          ? 'وضع رمضان نشط: يُنصح بتجنب الصيام مؤقتاً حتى استقرار القراءات الحيوية ومراجعة الطبيب.'
          : 'وضع رمضان نشط: المتابعة المستمرة للقراءات الحيوية مفعّلة بين السحور والإفطار.'
        : 'وضع الصيام الرمضاني غير مفعّل حالياً.')
    : nonEmptyString(aiReport?.ramadan_summary) ||
      nonEmptyString(ramadan?.fastingRecommendation?.reasoning) ||
      (ramadan?.enabled ? 'Ramadan monitoring active.' : 'Ramadan fasting mode inactive.');

  const recommendations = isAr
    ? nonEmptyArray(aiReport?.recommended_actions_ar) ||
      nonEmptyArray(aiReport?.recommended_actions) ||
      nonEmptyArray(lastPred?.recommendedActionsAr) ||
      ['الالتزام بجدول القياسات الحيوية وتناول الأدوية في مواعيدها المحددة.']
    : nonEmptyArray(aiReport?.recommended_actions) ||
      nonEmptyArray(lastPred?.recommendedActions) ||
      ['Maintain scheduled vitals & medication adherence.'];

  const physicianNotesSummary =
    notes.length > 0
      ? notes.map((n) => `${n.authorName}: ${n.note}`).join(' | ')
      : isAr
        ? 'لا توجد ملاحظات سريرية مسجلة مسبقاً من الطبيب.'
        : 'No prior physician chart notes logged.';

  const sourceModel =
    nonEmptyString(aiReport?.source_model) ||
    (isAr
      ? 'محرك التوأم الصحي السريري + قياسات المريض الحيوية'
      : 'DHT Clinical Engine + Patient Twin Telemetry');

  return {
    id: `rep-${randomUUID().slice(0, 8)}`,
    locale,
    patientId: profile.id,
    patientName: displayName,
    mrn: profile.mrn,
    generatedAt: new Date().toISOString(),
    generatedBy: author,
    hospitalName,
    scope,
    summaryTitle,
    riskLevel,
    overallRiskScore: riskScore,
    healthScore: lastPred?.healthScore ?? Math.round((1 - riskScore) * 100),
    executiveSummary,
    vitalsSnapshot: {
      bp:
        lastReading?.bpSystolic && lastReading?.bpDiastolic
          ? isAr
            ? `${lastReading.bpSystolic}/${lastReading.bpDiastolic} ملم زئبق`
            : `${lastReading.bpSystolic}/${lastReading.bpDiastolic} mmHg`
          : undefined,
      restingBpm: lastReading?.restingBpm,
      glucoseMgDl: lastReading?.glucoseMgDl,
      spo2: lastReading?.spo2,
      sleepHours: lastSleep
        ? isAr
          ? `${(lastSleep.durationMinutes / 60).toFixed(1)} ساعة`
          : `${(lastSleep.durationMinutes / 60).toFixed(1)}h`
        : undefined,
      sleepScore: lastSleep?.score,
      steps: lastReading?.steps,
    },
    keyTrends,
    sleepAnalysis,
    nutritionAnalysis,
    ramadanAssessment,
    recommendations,
    physicianNotesSummary,
    sourceModel,
  };
}

// ─── Hospital Clinician AI Chat Helpers ───────────────────────────────────────

export interface CohortSummaryItem {
  userId: string;
  name: string;
  nameAr?: string;
  mrn?: string;
  age: number;
  activityLevel?: ActivityLevel;
  conditions: UserProfile['conditions'];
  riskScore: number;
  healthScore: number;
  activeAlertsCount: number;
  topAlertMessage?: string;
  topAlertLevel?: Alert['level'];
  latestReading?: HealthReading;
  latestSleep?: SleepSession;
  ramadanMode: boolean;
  fastingRecommended?: boolean;
  notesCount: number;
  latestNote?: string;
}

interface RawAiReferencedPatient {
  userId?: string;
  user_id?: string;
  name?: string;
  nameAr?: string;
  name_ar?: string;
  mrn?: string;
  riskScore?: number;
  risk_score?: number;
}

interface RawHospitalChatAiResponse {
  reply?: string;
  response?: string;
  content?: string;
  live_ai?: boolean;
  liveAi?: boolean;
  referenced_patients?: RawAiReferencedPatient[];
  referencedPatients?: RawAiReferencedPatient[];
  suggested_follow_ups?: string[];
  suggestedFollowUps?: string[];
  proposed_commands?: unknown[];
  proposedCommands?: unknown[];
  model_used?: string;
  modelUsed?: string;
}

export function buildHospitalCohort(store: SqliteStore, hospitalId: string): CohortSummaryItem[] {
  const links = store.listHospitalLinksForHospital(hospitalId, true);
  const cohort: CohortSummaryItem[] = [];

  for (const link of links) {
    const features = store.getOrInitFeatures(link.patientId);
    if (!features.hospitalSharing) continue;
    const profile = store.getProfile(link.patientId);
    if (!profile) continue;

    const readings = store.listReadings(profile.id);
    const sleeps = store.listSleepSessions(profile.id);
    const predictions = store.listPredictions(profile.id);
    const activeAlerts = store.listAlerts(profile.id).filter((a) => !a.acknowledgedAt);
    const ramadan = store.getRamadanSettings(profile.id);
    const notes = store.listPhysicianNotes(hospitalId, profile.id);
    const lastPred = predictions[predictions.length - 1];
    const latestReading = readings[readings.length - 1];
    const riskScore = lastPred?.overallRiskScore ?? 0.2;
    const healthScore = lastPred?.healthScore ?? Math.round((1 - riskScore) * 100);

    cohort.push({
      userId: profile.id,
      name: profile.name,
      nameAr: profile.nameAr,
      mrn: profile.mrn,
      age: profile.age,
      activityLevel: resolveEffectiveActivityLevel(profile, latestReading),
      conditions: profile.conditions,
      riskScore,
      healthScore,
      activeAlertsCount: activeAlerts.length,
      topAlertMessage: activeAlerts[0]?.message,
      topAlertLevel: activeAlerts[0]?.level,
      latestReading,
      latestSleep: sleeps[sleeps.length - 1],
      ramadanMode: Boolean(features.ramadanMode && ramadan?.enabled),
      fastingRecommended: ramadan?.fastingRecommendation?.recommended,
      notesCount: notes.length,
      latestNote: notes[0]?.note,
    });
  }

  cohort.sort((a, b) => b.riskScore - a.riskScore);
  return cohort;
}

function serializeReadingForAi(r: HealthReading) {
  return {
    timestamp: r.timestamp,
    bp_systolic: r.bpSystolic,
    bp_diastolic: r.bpDiastolic,
    bpm: r.bpm,
    resting_bpm: r.restingBpm,
    glucose_mg_dl: r.glucoseMgDl,
    spo2: r.spo2,
    weight_kg: r.weight,
    steps: r.steps,
    active_minutes: r.activeMinutes,
    activity_level: r.activityLevel,
    active_calories_kcal: r.activeCaloriesKcal,
    total_calories_kcal: r.totalCaloriesKcal,
    distance_km: r.distanceKm,
    exercise_sessions: r.exerciseSessions?.map((s) => ({
      id: s.id,
      type: s.type,
      custom_label: s.customLabel,
      intensity: s.intensity,
      title: s.title,
      start_time: s.startTime,
      duration_minutes: s.durationMinutes,
      calories_burned: s.caloriesBurned,
      distance_km: s.distanceKm,
      steps: s.steps,
      avg_bpm: s.avgBpm,
      source: s.source,
    })),
    symptoms: r.symptoms ?? [],
    medication_taken: r.medicationTaken,
    fasting_status: r.fastingStatus,
    source: r.source,
  };
}

function selectReferencedPatients(
  cohort: CohortSummaryItem[],
  message: string
): NonNullable<HospitalAiChatResponse['referencedPatients']> {
  const q = message.trim().toLowerCase();
  const matched = cohort.filter((p) => {
    const haystack = [p.name, p.nameAr, p.mrn, ...p.conditions]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return q.length >= 2 && haystack.includes(q);
  });

  const prioritized =
    matched.length > 0
      ? matched
      : cohort.filter((p) => p.riskScore >= 0.6 || p.activeAlertsCount > 0);
  const selected = (prioritized.length > 0 ? prioritized : cohort).slice(0, 5);

  return selected.map((p) => ({
    userId: p.userId,
    name: p.name,
    nameAr: p.nameAr,
    mrn: p.mrn,
    riskScore: p.riskScore,
  }));
}

function normalizeAiReferencedPatients(
  rawList: RawAiReferencedPatient[] | undefined,
  cohortMap: Map<string, CohortSummaryItem>
): NonNullable<HospitalAiChatResponse['referencedPatients']> | undefined {
  if (!Array.isArray(rawList) || rawList.length === 0) return undefined;
  const result: NonNullable<HospitalAiChatResponse['referencedPatients']> = [];

  for (const item of rawList) {
    const uid = item.userId || item.user_id;
    if (!uid) continue;
    const match = cohortMap.get(uid);
    result.push({
      userId: uid,
      name: item.name || match?.name || uid,
      nameAr: item.nameAr || item.name_ar || match?.nameAr,
      mrn: item.mrn || match?.mrn,
      riskScore: item.riskScore ?? item.risk_score ?? match?.riskScore ?? 0.2,
    });
  }

  return result.length > 0 ? result : undefined;
}

function buildGlobalCohortFallback(
  hospitalName: string,
  locale: 'en' | 'ar',
  cohort: CohortSummaryItem[],
  message: string
): {
  reply: string;
  referencedPatients: NonNullable<HospitalAiChatResponse['referencedPatients']>;
  suggestedFollowUps: string[];
} {
  const isAr = locale === 'ar';
  if (cohort.length === 0) {
    return {
      reply: isAr
        ? `لا يوجد مرضى نشطون مفعّلون لمشاركة البيانات في ${hospitalName} حالياً.`
        : `No active shared patients are currently linked to ${hospitalName}.`,
      referencedPatients: [],
      suggestedFollowUps: isAr
        ? ['كيف يتم ربط مريض جديد عبر رمز المستشفى؟']
        : ['How do I onboard a new patient with a hospital pair code?'],
    };
  }

  const criticalOrHigh = cohort.filter((p) => p.riskScore >= 0.6);
  const totalAlerts = cohort.reduce((acc, p) => acc + p.activeAlertsCount, 0);
  const ramadanActive = cohort.filter((p) => p.ramadanMode);
  const q = message.toLowerCase();

  let focusList = criticalOrHigh.length > 0 ? criticalOrHigh : cohort;
  if (q.includes('ramadan') || q.includes('رمضان') || q.includes('صيام')) {
    if (ramadanActive.length > 0) focusList = ramadanActive;
  } else if (q.includes('alert') || q.includes('تنبيه') || q.includes('إنذار')) {
    const alerted = cohort.filter((p) => p.activeAlertsCount > 0);
    if (alerted.length > 0) focusList = alerted;
  }

  const highlighted = focusList.slice(0, 4);
  const referencedPatients = selectReferencedPatients(cohort, message);

  if (isAr) {
    const lines = highlighted.map((p) => {
      const displayName = p.nameAr || p.name;
      const bp =
        p.latestReading?.bpSystolic && p.latestReading?.bpDiastolic
          ? `${p.latestReading.bpSystolic}/${p.latestReading.bpDiastolic} ملم زئبق`
          : 'غير متوفر';
      const glucose =
        p.latestReading?.glucoseMgDl !== undefined
          ? `${p.latestReading.glucoseMgDl} ملغ/ديسيلتر`
          : 'غير متوفر';
      const steps =
        p.latestReading?.steps !== undefined ? `${p.latestReading.steps} خطوة` : 'غير متوفر';
      const ramadanTag = p.ramadanMode
        ? p.fastingRecommended === false
          ? 'رمضان نشط (الصيام غير موصى به)'
          : 'رمضان نشط'
        : 'رمضان غير مفعّل';
      return `- ${displayName} (${p.mrn || p.userId}): درجة الخطورة ${Math.round(p.riskScore * 100)}% | الضغط ${bp} | السكر ${glucose} | الخطوات ${steps} | التنبيهات النشطة ${p.activeAlertsCount} | ${ramadanTag}`;
    });

    const reply = [
      `ملخص الفوج السريري في ${hospitalName} (وضع المحرك المحلي دون اتصال الذكاء الاصطناعي):`,
      `إجمالي المرضى المرتبطين: ${cohort.length} | حالات خطورة مرتفعة/حرجة: ${criticalOrHigh.length} | التنبيهات النشطة: ${totalAlerts} | مرضى وضع رمضان: ${ramadanActive.length}.`,
      `أبرز الحالات للمتابعة:`,
      ...lines,
    ].join('\n');

    return {
      reply,
      referencedPatients,
      suggestedFollowUps: [
        'من هم المرضى ذوو الخطورة الحرجة اليوم؟',
        'اعرض تقييم الصيام في رمضان للمرضى النشطين.',
        'ما أحدث التنبيهات التي تتطلب تدخلاً عاجلاً؟',
      ],
    };
  }

  const lines = highlighted.map((p) => {
    const bp =
      p.latestReading?.bpSystolic && p.latestReading?.bpDiastolic
        ? `${p.latestReading.bpSystolic}/${p.latestReading.bpDiastolic} mmHg`
        : 'N/A';
    const glucose =
      p.latestReading?.glucoseMgDl !== undefined ? `${p.latestReading.glucoseMgDl} mg/dL` : 'N/A';
    const steps = p.latestReading?.steps !== undefined ? `${p.latestReading.steps} steps` : 'N/A';
    const ramadanTag = p.ramadanMode
      ? p.fastingRecommended === false
        ? 'Ramadan ON (Fasting NOT recommended)'
        : 'Ramadan ON'
      : 'Ramadan OFF';
    return `- ${p.name} (${p.mrn || p.userId}): Risk ${Math.round(p.riskScore * 100)}% | BP ${bp} | Glucose ${glucose} | Activity ${steps} | Active alerts ${p.activeAlertsCount} | ${ramadanTag}`;
  });

  const reply = [
    `${hospitalName} Cohort Summary (Local Offline Clinical Fallback):`,
    `Active linked patients: ${cohort.length} | High/Critical risk: ${criticalOrHigh.length} | Unacknowledged alerts: ${totalAlerts} | Ramadan mode active: ${ramadanActive.length}.`,
    `Priority patients:`,
    ...lines,
  ].join('\n');

  return {
    reply,
    referencedPatients,
    suggestedFollowUps: [
      'Which critical-risk patients need immediate outreach?',
      'Review Ramadan fasting safety across active patients.',
      'Summarize recent sleep and activity trends across the cohort.',
    ],
  };
}

export async function runHospitalGlobalAiChat(params: {
  store: SqliteStore;
  hospitalId: string;
  sessionKey?: string;
  message: string;
  history: HospitalAiChatMessageInput[];
  locale: 'en' | 'ar';
  staff: HospitalStaffContext;
}): Promise<HospitalAiChatResponse> {
  const { store, hospitalId, sessionKey, message, history, locale, staff } = params;
  const hospital = store.getHospital(hospitalId);
  const hospitalName =
    locale === 'ar'
      ? hospital?.nameAr || hospital?.name || 'مستشفى شريك لمنصة التوأم الصحي الرقمي'
      : hospital?.name || 'DHT Partner Hospital';

  const cohort = buildHospitalCohort(store, hospitalId);
  const cohortMap = new Map(cohort.map((item) => [item.userId, item]));
  const effectiveHistory = resolveHospitalChatHistory(store, sessionKey, history);
  const userCreatedAt = new Date().toISOString();

  const payload = {
    mode: 'global',
    hospital_id: hospitalId,
    hospital_name: hospitalName,
    locale,
    message,
    history: effectiveHistory,
    cohort: cohort.map((p) => ({
      user_id: p.userId,
      name: p.name,
      name_ar: p.nameAr,
      mrn: p.mrn,
      age: p.age,
      activity_level: p.activityLevel,
      conditions: p.conditions,
      risk_score: p.riskScore,
      health_score: p.healthScore,
      active_alerts_count: p.activeAlertsCount,
      top_alert_message: p.topAlertMessage,
      top_alert_level: p.topAlertLevel,
      latest_vitals: p.latestReading ? serializeReadingForAi(p.latestReading) : null,
      latest_sleep: p.latestSleep
        ? {
            duration_minutes: p.latestSleep.durationMinutes,
            duration_hours: Number((p.latestSleep.durationMinutes / 60).toFixed(1)),
            efficiency_percent: p.latestSleep.efficiencyPercent,
            score: p.latestSleep.score,
          }
        : null,
      ramadan_mode: p.ramadanMode,
      fasting_recommended: p.fastingRecommended,
      notes_count: p.notesCount,
      latest_note: p.latestNote,
    })),
    staff_role: staff.role,
    staff_permissions: staff.permissions,
  };

  let aiJson: RawHospitalChatAiResponse | null = null;
  let aiReply: string | undefined;
  let liveAi = false;

  try {
    const aiRes = await fetch(`${env.aiServiceUrl}/insights/hospital-chat`, {
      method: 'POST',
      headers: buildAiHeaders(),
      body: JSON.stringify(payload),
    });
    if (aiRes.ok) {
      aiJson = (await aiRes.json()) as RawHospitalChatAiResponse;
      aiReply = nonEmptyString(aiJson.reply || aiJson.response || aiJson.content);
      if (aiReply) {
        liveAi = aiJson.live_ai ?? aiJson.liveAi ?? true;
      }
    }
  } catch {
    liveAi = false;
  }

  const fallback = buildGlobalCohortFallback(hospitalName, locale, cohort, message);
  const reply = aiReply || fallback.reply;
  const referencedPatients =
    normalizeAiReferencedPatients(
      aiJson?.referenced_patients || aiJson?.referencedPatients,
      cohortMap
    ) || fallback.referencedPatients;
  const suggestedFollowUps =
    nonEmptyArray(aiJson?.suggested_follow_ups || aiJson?.suggestedFollowUps) ||
    fallback.suggestedFollowUps;
  const proposedCommands = normalizeHospitalCommands(
    aiJson?.proposed_commands ?? aiJson?.proposedCommands,
    staff
  );

  const response: HospitalAiChatResponse = {
    id: randomUUID(),
    role: 'assistant',
    content: reply,
    reply,
    liveAi,
    mode: 'global',
    referencedPatients,
    suggestedFollowUps,
    ...(proposedCommands.length > 0 ? { proposedCommands } : {}),
    modelUsed:
      nonEmptyString(aiJson?.model_used || aiJson?.modelUsed) ||
      (liveAi
        ? 'gemini-3.5-flash'
        : locale === 'ar'
          ? 'المحرك السريري المحلي (غير متصل بالذكاء الاصطناعي)'
          : 'DHT Local Clinical Engine (Offline Fallback)'),
    createdAt: new Date().toISOString(),
  };

  persistHospitalChatTurn(store, sessionKey, message, userCreatedAt, response);
  return response;
}

function buildPatientChatFallback(params: {
  locale: 'en' | 'ar';
  profile: UserProfile;
  riskScore: number;
  healthScore: number;
  lastReading?: HealthReading;
  lastSleep?: SleepSession;
  lastFood?: FoodLog;
  activeAlerts: Alert[];
  notes: PhysicianNote[];
  ramadan?: RamadanSettings;
  ramadanMode: boolean;
  checkInConfig: CheckInConfig;
}): { reply: string; suggestedFollowUps: string[] } {
  const {
    locale,
    profile,
    riskScore,
    healthScore,
    lastReading,
    lastSleep,
    lastFood,
    activeAlerts,
    notes,
    ramadan,
    ramadanMode,
    checkInConfig,
  } = params;
  const isAr = locale === 'ar';
  const sleepWindow = `${checkInConfig.sleepStart}-${checkInConfig.sleepEnd}`;

  if (isAr) {
    const displayName = profile.nameAr || profile.name;
    const bp =
      lastReading?.bpSystolic && lastReading?.bpDiastolic
        ? `${lastReading.bpSystolic}/${lastReading.bpDiastolic} ملم زئبق`
        : 'غير مسجل';
    const glucose =
      lastReading?.glucoseMgDl !== undefined
        ? `${lastReading.glucoseMgDl} ملغ/ديسيلتر`
        : 'غير مسجل';
    const spo2 = lastReading?.spo2 !== undefined ? `${lastReading.spo2}%` : 'غير مسجل';
    const movement =
      lastReading?.steps !== undefined
        ? `${lastReading.steps} خطوة${lastReading.activeCaloriesKcal !== undefined ? `، ${lastReading.activeCaloriesKcal} سعرة نشطة` : ''}${lastReading.distanceKm !== undefined ? `، ${lastReading.distanceKm} كم` : ''}`
        : 'لا توجد بيانات حركة حديثة';
    const sleepText = lastSleep
      ? `${(lastSleep.durationMinutes / 60).toFixed(1)} ساعة (الدرجة ${lastSleep.score ?? '--'}/100)`
      : 'لا توجد جلسة نوم مسجلة';
    const foodText = lastFood
      ? `${lastFood.customMealLabel || MEAL_LABELS_AR[lastFood.mealType] || lastFood.mealType} (${lastFood.totalCalories} سعرة، ${lastFood.totalSodium} ملغ صوديوم)`
      : 'لا توجد وجبات مسجلة';
    const medsText =
      profile.medications.map((m) => `${m.name} ${m.dosage}`).join('، ') || 'لا توجد أدوية مسجلة';
    const ramadanText = ramadanMode
      ? ramadan?.fastingRecommendation?.reasoningAr ||
        (ramadan?.fastingRecommendation?.recommended === false
          ? 'مفعّل — الصيام غير موصى به حالياً'
          : 'مفعّل — تحت المتابعة')
      : 'غير مفعّل';

    const reply = [
      `ملخص التوأم الصحي للمريض ${displayName} (${profile.mrn || profile.id}):`,
      `- درجة الخطورة: ${Math.round(riskScore * 100)}% (مؤشر العافية: ${healthScore}/100) | الحالات: ${formatConditionsAr(profile.conditions)}`,
      `- أحدث القراءات: الضغط ${bp} | السكر ${glucose} | الأكسجين ${spo2}`,
      `- النشاط البدني: ${movement}`,
      `- النوم: ${sleepText} | نافذة النوم للاطمئنان: ${sleepWindow}`,
      `- التغذية: ${foodText}`,
      `- الأدوية: ${medsText}`,
      `- وضع رمضان: ${ramadanText}`,
      `- التنبيهات النشطة: ${activeAlerts.length}${activeAlerts[0] ? ` (${activeAlerts[0].messageAr || activeAlerts[0].message})` : ''} | ملاحظات الطبيب: ${notes.length}`,
    ].join('\n');

    return {
      reply,
      suggestedFollowUps: [
        'هل يُنصح بتعديل جرعات الأدوية أو توقيتها؟',
        'قيّم اتجاه ضغط الدم والسكر خلال الأسبوع الماضي.',
        'هل وضع الصيام في رمضان آمن لهذا المريض؟',
      ],
    };
  }

  const bp =
    lastReading?.bpSystolic && lastReading?.bpDiastolic
      ? `${lastReading.bpSystolic}/${lastReading.bpDiastolic} mmHg`
      : 'not recorded';
  const glucose =
    lastReading?.glucoseMgDl !== undefined ? `${lastReading.glucoseMgDl} mg/dL` : 'not recorded';
  const spo2 = lastReading?.spo2 !== undefined ? `${lastReading.spo2}%` : 'not recorded';
  const movement =
    lastReading?.steps !== undefined
      ? `${lastReading.steps} steps${lastReading.activeCaloriesKcal !== undefined ? `, ${lastReading.activeCaloriesKcal} active kcal` : ''}${lastReading.distanceKm !== undefined ? `, ${lastReading.distanceKm} km` : ''}`
      : 'no recent movement telemetry';
  const sleepText = lastSleep
    ? `${(lastSleep.durationMinutes / 60).toFixed(1)}h (score ${lastSleep.score ?? '--'}/100)`
    : 'no recent sleep session';
  const foodText = lastFood
    ? `${lastFood.customMealLabel || lastFood.mealType} (${lastFood.totalCalories} kcal, ${lastFood.totalSodium}mg sodium)`
    : 'no recent meals logged';
  const medsText =
    profile.medications.map((m) => `${m.name} ${m.dosage}`).join(', ') || 'none listed';
  const ramadanText = ramadanMode
    ? ramadan?.fastingRecommendation?.reasoning || 'Active'
    : 'Inactive';

  const reply = [
    `Patient Twin Briefing for ${profile.name} (${profile.mrn || profile.id}) [Local Offline Fallback]:`,
    `- Risk Score: ${Math.round(riskScore * 100)}% (Health Score: ${healthScore}/100) | Conditions: ${profile.conditions.join(', ') || 'none'}`,
    `- Latest Vitals: BP ${bp} | Glucose ${glucose} | SpO2 ${spo2}`,
    `- Movement: ${movement}`,
    `- Sleep: ${sleepText} | Check-In Sleep Window: ${sleepWindow}`,
    `- Latest Nutrition: ${foodText}`,
    `- Medications: ${medsText}`,
    `- Ramadan Status: ${ramadanText}`,
    `- Active Alerts: ${activeAlerts.length}${activeAlerts[0] ? ` (${activeAlerts[0].message})` : ''} | Chart Notes: ${notes.length}`,
  ].join('\n');

  return {
    reply,
    suggestedFollowUps: [
      'Summarize blood pressure and glucose trends over the last 7 days.',
      'Is Ramadan fasting clinically safe for this patient?',
      'Review movement, sleep recovery, and medication adherence.',
    ],
  };
}

export async function runHospitalPatientAiChat(params: {
  store: SqliteStore;
  hospitalId: string;
  sessionKey?: string;
  profile: UserProfile;
  message: string;
  history: HospitalAiChatMessageInput[];
  locale: 'en' | 'ar';
  staff: HospitalStaffContext;
}): Promise<HospitalAiChatResponse> {
  const { store, hospitalId, sessionKey, profile, message, history, locale, staff } = params;
  const hospital = store.getHospital(hospitalId);
  const hospitalName =
    locale === 'ar'
      ? hospital?.nameAr || hospital?.name || 'مستشفى شريك لمنصة التوأم الصحي الرقمي'
      : hospital?.name || 'DHT Partner Hospital';

  const features = store.getOrInitFeatures(profile.id);
  const readings = store.listReadings(profile.id);
  const sleeps = store.listSleepSessions(profile.id);
  const foods = store.listFoodLogs(profile.id);
  const predictions = store.listPredictions(profile.id);
  const activeAlerts = store.listAlerts(profile.id).filter((a) => !a.acknowledgedAt);
  const notes = store.listPhysicianNotes(hospitalId, profile.id);
  const ramadan = store.getRamadanSettings(profile.id);
  const checkInConfig = store.getOrInitCheckInConfig(profile.id);

  const lastPred = predictions[predictions.length - 1];
  const lastReading = readings[readings.length - 1];
  const lastSleep = sleeps[sleeps.length - 1];
  const lastFood = foods[foods.length - 1];
  const riskScore = lastPred?.overallRiskScore ?? 0.2;
  const healthScore = lastPred?.healthScore ?? Math.round((1 - riskScore) * 100);
  const ramadanMode = Boolean(features.ramadanMode && ramadan?.enabled);
  const effectiveHistory = resolveHospitalChatHistory(store, sessionKey, history);
  const userCreatedAt = new Date().toISOString();

  const patientContext = {
    user_id: profile.id,
    name: profile.name,
    name_ar: profile.nameAr,
    mrn: profile.mrn,
    age: profile.age,
    gender: profile.gender,
    blood_type: profile.bloodType,
    city: profile.city,
    weight_kg: profile.weight,
    height_cm: profile.height,
    activity_level: profile.activityLevel,
    conditions: profile.conditions,
    diabetes_type: profile.diabetesType,
    allergies: profile.allergies ?? [],
    medications: profile.medications.map((m) => ({
      name: m.name,
      dosage: m.dosage,
      frequency: m.frequency,
      timings: m.timings,
    })),
    risk_score: riskScore,
    health_score: healthScore,
    latest_prediction: lastPred
      ? {
          phase: lastPred.phase,
          overall_risk_score: lastPred.overallRiskScore,
          health_score: lastPred.healthScore,
          gemini_narrative: lastPred.geminiNarrative,
          gemini_narrative_ar: lastPred.geminiNarrativeAr,
          recommended_actions: lastPred.recommendedActions,
          recommended_actions_ar: lastPred.recommendedActionsAr,
        }
      : null,
    readings: readings.slice(-30).map(serializeReadingForAi),
    sleep_sessions: sleeps.slice(-14).map((s) => ({
      start_time: s.startTime,
      end_time: s.endTime,
      duration_minutes: s.durationMinutes,
      efficiency_percent: s.efficiencyPercent,
      score: s.score,
    })),
    food_logs: foods.slice(-14).map((f) => ({
      timestamp: f.timestamp,
      meal_type: f.mealType,
      custom_meal_label: f.customMealLabel,
      total_calories: f.totalCalories,
      total_carbs: f.totalCarbs,
      total_sodium: f.totalSodium,
      total_sugar: f.totalSugar,
      total_saturated_fat: f.totalSaturatedFat,
      ai_impact_note: f.aiImpactNote,
      ai_impact_note_ar: f.aiImpactNoteAr,
    })),
    active_alerts: activeAlerts.map((a) => ({
      id: a.id,
      level: a.level,
      type: a.type,
      message: a.message,
      message_ar: a.messageAr,
      created_at: a.createdAt,
    })),
    physician_notes: notes.map((n) => ({
      id: n.id,
      author_name: n.authorName,
      note: n.note,
      created_at: n.createdAt,
    })),
    ramadan: {
      enabled: ramadanMode,
      suhoor_time: ramadan?.suhoorTime,
      iftar_time: ramadan?.iftarTime,
      fasting_recommendation: ramadan?.fastingRecommendation
        ? {
            recommended: ramadan.fastingRecommendation.recommended,
            risk_level: ramadan.fastingRecommendation.riskLevel,
            reasoning: ramadan.fastingRecommendation.reasoning,
            reasoning_ar: ramadan.fastingRecommendation.reasoningAr,
            precautions: ramadan.fastingRecommendation.precautions,
            precautions_ar: ramadan.fastingRecommendation.precautionsAr,
          }
        : null,
    },
    checkin_config: {
      enabled: checkInConfig.enabled,
      sleep_aware: checkInConfig.sleepAware,
      sleep_window: `${checkInConfig.sleepStart}-${checkInConfig.sleepEnd}`,
      sleep_start: checkInConfig.sleepStart,
      sleep_end: checkInConfig.sleepEnd,
      sleep_routine_preset: checkInConfig.sleepRoutinePreset,
      target_sleep_hours: checkInConfig.targetSleepHours,
      interval_hours: checkInConfig.intervalHours,
      grace_period_minutes: checkInConfig.gracePeriodMinutes,
    },
  };

  let aiJson: RawHospitalChatAiResponse | null = null;
  let aiReply: string | undefined;
  let liveAi = false;

  try {
    const aiRes = await fetch(`${env.aiServiceUrl}/insights/hospital-chat`, {
      method: 'POST',
      headers: buildAiHeaders(),
      body: JSON.stringify({
        mode: 'patient',
        hospital_id: hospitalId,
        hospital_name: hospitalName,
        patient_id: profile.id,
        locale,
        message,
        history: effectiveHistory,
        patient: patientContext,
        staff_role: staff.role,
        staff_permissions: staff.permissions,
      }),
    });
    if (aiRes.ok) {
      aiJson = (await aiRes.json()) as RawHospitalChatAiResponse;
      aiReply = nonEmptyString(aiJson.reply || aiJson.response || aiJson.content);
      if (aiReply) {
        liveAi = aiJson.live_ai ?? aiJson.liveAi ?? true;
      }
    }
  } catch {
    liveAi = false;
  }

  const fallback = buildPatientChatFallback({
    locale,
    profile,
    riskScore,
    healthScore,
    lastReading,
    lastSleep,
    lastFood,
    activeAlerts,
    notes,
    ramadan,
    ramadanMode,
    checkInConfig,
  });

  const reply = aiReply || fallback.reply;
  const defaultRef = [
    {
      userId: profile.id,
      name: profile.name,
      nameAr: profile.nameAr,
      mrn: profile.mrn,
      riskScore,
    },
  ];
  const cohortMap = new Map([
    [
      profile.id,
      {
        userId: profile.id,
        name: profile.name,
        nameAr: profile.nameAr,
        mrn: profile.mrn,
        age: profile.age,
        conditions: profile.conditions,
        riskScore,
        healthScore,
        activeAlertsCount: activeAlerts.length,
        ramadanMode,
        notesCount: notes.length,
      },
    ],
  ]);

  const referencedPatients =
    normalizeAiReferencedPatients(
      aiJson?.referenced_patients || aiJson?.referencedPatients,
      cohortMap
    ) || defaultRef;
  const suggestedFollowUps =
    nonEmptyArray(aiJson?.suggested_follow_ups || aiJson?.suggestedFollowUps) ||
    fallback.suggestedFollowUps;
  const proposedCommands = normalizeHospitalCommands(
    aiJson?.proposed_commands ?? aiJson?.proposedCommands,
    staff
  );

  const response: HospitalAiChatResponse = {
    id: randomUUID(),
    role: 'assistant',
    content: reply,
    reply,
    liveAi,
    mode: 'patient',
    patientId: profile.id,
    referencedPatients,
    suggestedFollowUps,
    ...(proposedCommands.length > 0 ? { proposedCommands } : {}),
    modelUsed:
      nonEmptyString(aiJson?.model_used || aiJson?.modelUsed) ||
      (liveAi
        ? 'gemini-3.5-flash'
        : locale === 'ar'
          ? 'المحرك السريري المحلي (غير متصل بالذكاء الاصطناعي)'
          : 'DHT Local Clinical Engine (Offline Fallback)'),
    createdAt: new Date().toISOString(),
  };

  persistHospitalChatTurn(store, sessionKey, message, userCreatedAt, response);
  return response;
}
