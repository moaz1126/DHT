import {
  translateCheckInStatus,
  translateCondition,
  translateMealType,
  translateModelPhase,
  type Locale,
} from '@/i18n/messages';
import { localizePatientName, localizeText } from '@/i18n/clinicalText';
import { resolvePatientIdType } from '@/lib/clinicalHelpers';
import type {
  ClinicalReport,
  EmergencyContact,
  FoodLog,
  HospitalStaffSession,
  Medication,
  PatientRiskSummary,
  SleepSession,
  TimelinePoint,
} from '@dht/types';

export interface PatientTimelinePoint extends TimelinePoint {
  day: string;
  timestamp?: string;
  bpSystolic: number;
  bpDiastolic: number;
  glucose: number;
  restingBpm: number;
  sleepHours: number;
  steps: number;
  activeCaloriesKcal?: number;
  distanceKm?: number;
  riskPercent: number;
}

export interface ExtendedPatient extends PatientRiskSummary {
  externalNutritionApp?: string;
  primaryPhysician?: string;
  timeline: PatientTimelinePoint[];
  notes: {
    id: string;
    author: string;
    text: string;
    source?: 'clinician' | 'ai_patient_chat';
    category?: 'symptom' | 'medication' | 'lifestyle' | 'ramadan' | 'general';
    createdAt: string;
  }[];
  ramadanReasoning?: string;
  ramadanReasoningAr?: string;
  ramadanPrecautions?: string[];
  ramadanPrecautionsAr?: string[];
}

export interface StaffHint {
  id: string;
  email: string;
  name: string;
  title: string;
  department: string;
  role: HospitalStaffSession['role'];
}

/**
 * Non-secret display hints for one-click dev staff authentication via POST /api/auth/staff/demo-login.
 * Never store passwords or PHI in client-side code.
 */
export const DEMO_STAFF_HINTS: StaffHint[] = [
  {
    id: 'staff-0',
    email: 'director@kingfaisal-health.org',
    name: 'Dr. Lina Al-Harbi',
    title: 'Chief Medical Information Officer',
    department: 'Hospital Administration',
    role: 'super_admin',
  },
  {
    id: 'staff-1',
    email: 'dr.nadia@kingfaisal-health.org',
    name: 'Dr. Nadia Kareem',
    title: 'Chief Cardiologist',
    department: 'Cardiology & Chronic Care',
    role: 'physician',
  },
  {
    id: 'staff-2',
    email: 'dr.tariq@kingfaisal-health.org',
    name: 'Dr. Tariq Al-Otaibi',
    title: 'Endocrinology Consultant',
    department: 'Diabetes & Ramadan Metabolism',
    role: 'physician',
  },
  {
    id: 'staff-3',
    email: 'nurse.sara@kingfaisal-health.org',
    name: 'Sara Al-Dosari, RN',
    title: 'Senior Triage Coordinator',
    department: 'Remote Patient Monitoring',
    role: 'hospital_admin',
  },
];

/**
 * Normalizes a PatientRiskSummary DTO returned by GET /api/hospitals/:hospitalId/patients
 * into ExtendedPatient with guaranteed array fields and preserved bilingual/movement properties.
 */
export function normalizePatientSummary(raw: PatientRiskSummary): ExtendedPatient {
  return {
    ...raw,
    idType: raw.idType,
    nationalId: raw.nationalId,
    checkInStatus: raw.checkInStatus ? { ...raw.checkInStatus } : undefined,
    activityLevel: raw.activityLevel,
    conditions: raw.conditions ?? [],
    allergies: raw.allergies ?? [],
    medications: raw.medications ?? [],
    emergencyContacts: raw.emergencyContacts ?? [],
    activeAlerts: (raw.activeAlerts ?? []).map((a) => ({
      ...a,
      messageAr: a.messageAr,
      triggerSource: a.triggerSource,
      familyNotified: Boolean(a.familyNotified),
      familyNotifiedAt: a.familyNotifiedAt,
      familyNotifiedBy: a.familyNotifiedBy,
    })),
    foodLogs: (raw.foodLogs ?? []).map((f) => ({
      ...f,
      aiImpactNoteAr: f.aiImpactNoteAr,
      items: f.items ?? [],
    })),
    sleepSessions: raw.sleepSessions ?? [],
    lastReading: raw.lastReading
      ? {
          ...raw.lastReading,
          activityLevel: raw.lastReading.activityLevel,
          activeCaloriesKcal: raw.lastReading.activeCaloriesKcal,
          totalCaloriesKcal: raw.lastReading.totalCaloriesKcal,
          distanceKm: raw.lastReading.distanceKm,
          activeMinutes: raw.lastReading.activeMinutes,
          exerciseSessions: raw.lastReading.exerciseSessions
            ? raw.lastReading.exerciseSessions.map((s) => ({
                ...s,
                customLabel: s.customLabel,
                intensity: s.intensity,
              }))
            : undefined,
        }
      : undefined,
    lastPrediction: raw.lastPrediction
      ? {
          ...raw.lastPrediction,
          geminiNarrativeAr: raw.lastPrediction.geminiNarrativeAr,
          recommendedActions: raw.lastPrediction.recommendedActions ?? [],
          recommendedActionsAr: raw.lastPrediction.recommendedActionsAr ?? [],
        }
      : undefined,
    ramadanReasoning: raw.ramadanReasoning,
    ramadanReasoningAr: raw.ramadanReasoningAr,
    ramadanPrecautions: raw.ramadanPrecautions ?? [],
    ramadanPrecautionsAr: raw.ramadanPrecautionsAr ?? [],
    timeline: (raw.timeline ?? []).map((pt) => ({
      ...pt,
      activeCaloriesKcal: pt.activeCaloriesKcal,
      distanceKm: pt.distanceKm,
    })),
    notes: raw.notes ?? [],
  };
}

/**
 * Matches customers across name, Arabic name, phone, WhatsApp, MRN, National ID,
 * email, city, conditions, and emergency family contact names/phones.
 */
export function matchesPatientSearch(patient: ExtendedPatient, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const digitsQuery = q.replace(/[^0-9]/g, '');

  const idTypeSearchToken = patient.nationalId
    ? resolvePatientIdType(patient) === 'iqama'
      ? 'iqama إقامة'
      : 'national id هوية وطنية'
    : '';

  const searchable = [
    patient.name,
    patient.nameAr,
    patient.mrn,
    patient.nationalId,
    idTypeSearchToken,
    patient.email,
    patient.phone,
    patient.whatsapp,
    patient.city,
    patient.primaryPhysician,
    patient.insuranceProvider,
    ...patient.conditions.map((c) => c.replace('_', ' ')),
    ...(patient.emergencyContacts ?? []).flatMap((c) => [c.name, c.relation, c.phone, c.whatsapp || '']),
  ]
    .filter(Boolean)
    .map((v) => String(v).toLowerCase());

  if (searchable.some((text) => text.includes(q))) return true;

  if (digitsQuery.length >= 3) {
    const phoneDigits = [
      patient.phone,
      patient.whatsapp,
      patient.nationalId,
      patient.mrn,
      ...(patient.emergencyContacts ?? []).flatMap((c) => [c.phone, c.whatsapp]),
    ]
      .filter(Boolean)
      .map((v) => String(v).replace(/[^0-9]/g, ''));

    if (phoneDigits.some((d) => d.includes(digitsQuery))) return true;
  }

  return false;
}

export function buildLocalClinicalReport(
  patient: ExtendedPatient,
  staffName: string,
  scope: ClinicalReport['scope'] = 'full',
  locale: Locale = 'en'
): ClinicalReport {
  const riskScore = patient.currentRiskScore;
  const riskLevel: ClinicalReport['riskLevel'] =
    riskScore >= 0.8 ? 'critical' : riskScore >= 0.6 ? 'high' : riskScore >= 0.35 ? 'moderate' : 'low';

  const lr = patient.lastReading;
  const ls = patient.lastSleep;
  const latestFood = patient.foodLogs?.[patient.foodLogs.length - 1];
  const displayName = localizePatientName(patient, locale);
  const displayStaff = localizeText(staffName, locale);
  const hospitalName = localizeText('DHT Hospital', locale);

  if (locale === 'ar') {
    const scopeTitle =
      scope === 'executive'
        ? 'الملخص التنفيذي للطبيب'
        : scope === 'ramadan_nutrition'
        ? 'تقرير أمان صيام رمضان والتغذية'
        : 'التقرير السريري الشامل للتوأم الصحي الرقمي';
    const riskArabic =
      riskLevel === 'critical'
        ? 'حرج'
        : riskLevel === 'high'
        ? 'مرتفع'
        : riskLevel === 'moderate'
        ? 'متوسط'
        : 'منخفض';
    const conditionsAr =
      patient.conditions.map((c) => translateCondition(c, 'ar')).join('، ') || 'المتابعة الصحية العامة';
    const cityAr = localizeText(patient.city, 'ar');
    const predPhaseLabelAr = translateModelPhase(patient.lastPrediction?.phase, 'ar');

    const movementTrendAr =
      lr && (lr.steps !== undefined || lr.activeCaloriesKcal !== undefined || lr.distanceKm !== undefined)
        ? [
            `النشاط الحركي المسجل: ${lr.steps !== undefined ? `${lr.steps.toLocaleString()} خطوة` : '--'}${
              lr.activeCaloriesKcal !== undefined ? ` • ${lr.activeCaloriesKcal} سعرة نشطة` : ''
            }${lr.distanceKm !== undefined ? ` • ${lr.distanceKm} كم` : ''}.`,
          ]
        : [];

    const narrativeAr =
      patient.lastPrediction?.geminiNarrativeAr ||
      localizeText(patient.lastPrediction?.geminiNarrative, 'ar') ||
      `المراجع ${displayName} (${patient.age} سنة${cityAr ? `، ${cityAr}` : ''}) يُتابع لحالة ${conditionsAr} ويسجل حالياً درجة خطورة ${Math.round(riskScore * 100)}% (${riskArabic}) ومؤشر صحة ${patient.healthScore}/100.`;

    const foodMealAr = latestFood
      ? latestFood.customMealLabel
        ? localizeText(latestFood.customMealLabel, 'ar')
        : translateMealType(latestFood.mealType, 'ar')
      : '';
    const foodImpactAr = latestFood
      ? latestFood.aiImpactNoteAr || localizeText(latestFood.aiImpactNote, 'ar')
      : '';

    const ramadanReasonAr =
      patient.ramadanReasoningAr ||
      localizeText(patient.ramadanReasoning, 'ar') ||
      'مراقبة سكر وضغط السحور والإفطار.';

    const recommendationsAr =
      patient.lastPrediction?.recommendedActionsAr?.length
        ? patient.lastPrediction.recommendedActionsAr
        : patient.lastPrediction?.recommendedActions?.length
        ? patient.lastPrediction.recommendedActions.map((a) => localizeText(a, 'ar'))
        : [
            'الاستمرار في تسجيل ضغط الدم والسكر يومياً عبر Health Connect.',
            'التأكد من تحديث أرقام واتساب لأفراد العائلة.',
          ];

    return {
      id: `RPT-${new Date().getFullYear()}-${patient.userId.toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`,
      locale: 'ar',
      patientId: patient.userId,
      patientName: displayName,
      mrn: patient.mrn,
      generatedAt: new Date().toISOString(),
      generatedBy: displayStaff,
      hospitalName,
      scope,
      summaryTitle: `${scopeTitle} — ${displayName}`,
      riskLevel,
      overallRiskScore: riskScore,
      healthScore: patient.healthScore,
      executiveSummary: narrativeAr,
      vitalsSnapshot: {
        bp: lr?.bpSystolic && lr?.bpDiastolic ? `${lr.bpSystolic}/${lr.bpDiastolic} ملم زئبق` : undefined,
        restingBpm: lr?.restingBpm ?? lr?.bpm,
        glucoseMgDl: lr?.glucoseMgDl,
        spo2: lr?.spo2,
        sleepHours: ls ? `${(ls.durationMinutes / 60).toFixed(1)} ساعة` : undefined,
        sleepScore: ls?.score,
        steps: lr?.steps,
      },
      keyTrends: [
        `المرحلة النشطة للنموذج الذكي: ${
          patient.lastPrediction?.phase === 'personalized_lstm'
            ? `${predPhaseLabelAr} (+14 يوماً • ${patient.lastPrediction.trainingDaysCount} يوم تدريب)`
            : `${predPhaseLabelAr} (${patient.lastPrediction?.trainingDaysCount ?? 1}/14 يوم)`
        }`,
        ...(patient.timeline.length >= 2
          ? [
              `مسار ضغط الدم الانقباضي: ${patient.timeline[0].bpSystolic} ← ${patient.timeline[patient.timeline.length - 1].bpSystolic} ملم زئبق خلال النافذة الأخيرة.`,
              `مسار ساعات النوم: ${patient.timeline[0].sleepHours} ساعات ← ${patient.timeline[patient.timeline.length - 1].sleepHours} ساعات ليلياً.`,
            ]
          : ['تم تسجيل القياسات الأولية لبناء خط الأساس الرقمي.']),
        ...movementTrendAr,
        ...patient.activeAlerts.map(
          (a) => `تنبيه نشط: ${a.messageAr || localizeText(a.message, 'ar')}`
        ),
      ],
      sleepAnalysis: ls
        ? `بلغت آخر جلسة نوم مسجلة ${(ls.durationMinutes / 60).toFixed(1)} ساعة بكفاءة ${ls.efficiencyPercent ?? '--'}% وتقييم ${ls.score ?? '--'}/100. نافذة النوم لفحص الأمان (${patient.checkInStatus?.sleepWindow || '23:00-07:00'}) ${patient.checkInStatus?.sleepAwareEnabled !== false ? 'مفعّلة' : 'معطّلة'} — الحالة: ${translateCheckInStatus(patient.checkInStatus?.status, 'ar')}.`
        : 'لم يتم تسجيل جلسات نوم بعد.',
      nutritionAnalysis: latestFood
        ? `البيانات من ${patient.externalNutritionApp || latestFood.source}: آخر وجبة (${foodMealAr}) احتوت على ${latestFood.totalCalories} سعرة، ${latestFood.totalCarbs} غ كربوهيدرات، ${latestFood.totalSodium} ملغ صوديوم، و${latestFood.totalSugar} غ سكر.${foodImpactAr ? ` ${foodImpactAr}` : ''}`
        : 'لا توجد وجبات غذائية مسجلة حالياً.',
      ramadanAssessment: patient.ramadanMode
        ? `${patient.fastingRecommended === false ? 'لا يُنصح بالصيام طبياً' : 'الصيام مسموح مع المراقبة'}: ${ramadanReasonAr}`
        : 'وضع الصيام في رمضان غير مفعّل لهذا المراجع حالياً.',
      recommendations: recommendationsAr,
      physicianNotesSummary:
        patient.notes.length > 0
          ? patient.notes
              .map((n) => `${localizeText(n.author, 'ar')}: ${localizeText(n.text, 'ar')}`)
              .join(' | ')
          : 'لا توجد ملاحظات طبيب مسجلة في الملف حتى الآن.',
      sourceModel: 'محرك التوأم السريري DHT + القياسات المتزامنة',
    };
  }

  const conditionsEn =
    patient.conditions.map((c) => translateCondition(c, 'en')).join(', ') || 'general monitoring';
  const movementTrendEn =
    lr && (lr.steps !== undefined || lr.activeCaloriesKcal !== undefined || lr.distanceKm !== undefined)
      ? [
          `Movement telemetry: ${lr.steps !== undefined ? `${lr.steps.toLocaleString()} steps` : '--'}${
            lr.activeCaloriesKcal !== undefined ? `, ${lr.activeCaloriesKcal} active kcal` : ''
          }${lr.distanceKm !== undefined ? `, ${lr.distanceKm} km` : ''}.`,
        ]
      : [];

  return {
    id: `RPT-${new Date().getFullYear()}-${patient.userId.toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`,
    locale: 'en',
    patientId: patient.userId,
    patientName: patient.name,
    mrn: patient.mrn,
    generatedAt: new Date().toISOString(),
    generatedBy: staffName,
    hospitalName,
    scope,
    summaryTitle: `${scope === 'executive' ? 'Executive Clinical Brief' : scope === 'ramadan_nutrition' ? 'Ramadan & Nutrition Safety Report' : 'Comprehensive Digital Health Twin Report'} — ${patient.name}`,
    riskLevel,
    overallRiskScore: riskScore,
    healthScore: patient.healthScore,
    executiveSummary:
      patient.lastPrediction?.geminiNarrative ||
      `${patient.name} (${patient.age}y, ${conditionsEn}) has a current AI Risk Score of ${Math.round(riskScore * 100)}% and Health Score of ${patient.healthScore}/100.`,
    vitalsSnapshot: {
      bp: lr?.bpSystolic && lr?.bpDiastolic ? `${lr.bpSystolic}/${lr.bpDiastolic} mmHg` : undefined,
      restingBpm: lr?.restingBpm ?? lr?.bpm,
      glucoseMgDl: lr?.glucoseMgDl,
      spo2: lr?.spo2,
      sleepHours: ls ? `${(ls.durationMinutes / 60).toFixed(1)}h` : undefined,
      sleepScore: ls?.score,
      steps: lr?.steps,
    },
    keyTrends: [
      `Active Model Phase: ${
        patient.lastPrediction?.phase === 'personalized_lstm'
          ? `14-Day+ Personalized LSTM (${patient.lastPrediction.trainingDaysCount} days trained)`
          : `Ai Baseline (${patient.lastPrediction?.trainingDaysCount ?? 1}/14 days)`
      }`,
      ...(patient.timeline.length >= 2
        ? [
            `BP Systolic trajectory: ${patient.timeline[0].bpSystolic} mmHg -> ${patient.timeline[patient.timeline.length - 1].bpSystolic} mmHg over recent window.`,
            `Sleep trend: ${patient.timeline[0].sleepHours}h -> ${patient.timeline[patient.timeline.length - 1].sleepHours}h nightly.`,
          ]
        : ['Initial baseline vitals captured for twin trajectory modeling.']),
      ...movementTrendEn,
      ...patient.activeAlerts.map((a) => `Active Alert [${a.level.toUpperCase()}]: ${a.message}`),
    ],
    sleepAnalysis: ls
      ? `Last recorded sleep was ${(ls.durationMinutes / 60).toFixed(1)}h (${ls.efficiencyPercent ?? '--'}% efficiency, Sleep Score ${ls.score ?? '--'}/100). Sleep-aware safety check-in window (${patient.checkInStatus?.sleepWindow || '23:00-07:00'}) is ${patient.checkInStatus?.sleepAwareEnabled !== false ? 'enabled' : 'disabled'} (${translateCheckInStatus(patient.checkInStatus?.status, 'en')}).`
      : 'No sleep session logged yet.',
    nutritionAnalysis: latestFood
      ? `Synced via ${patient.externalNutritionApp || latestFood.source}: Last ${translateMealType(latestFood.mealType, 'en')} contained ${latestFood.totalCalories} kcal, ${latestFood.totalCarbs}g carbs, ${latestFood.totalSodium}mg sodium, ${latestFood.totalSugar}g sugar. ${latestFood.aiImpactNote || ''}`.trim()
      : 'No recent food intake entries logged.',
    ramadanAssessment: patient.ramadanMode
      ? `${patient.fastingRecommended === false ? 'NOT RECOMMENDED TO FAST' : 'Fasting Permitted Under Supervision'}: ${patient.ramadanReasoning || 'Monitor Suhoor/Iftar glucose and blood pressure.'}`
      : 'Ramadan fasting mode is currently turned off for this patient.',
    recommendations:
      patient.lastPrediction?.recommendedActions?.length
        ? patient.lastPrediction.recommendedActions
        : [
            'Maintain daily blood pressure and glycemic logging via Health Connect.',
            'Confirm family WhatsApp escalation numbers remain reachable.',
          ],
    physicianNotesSummary:
      patient.notes.length > 0
        ? patient.notes.map((n) => `${n.author}: ${n.text}`).join(' | ')
        : 'No physician chart notes logged yet.',
    sourceModel: 'DHT Clinical Engine + Patient Twin Telemetry',
  };
}

export type { EmergencyContact, FoodLog, Medication, SleepSession };
