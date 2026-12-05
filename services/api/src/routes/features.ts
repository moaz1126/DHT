import { Router } from 'express';
import { z } from 'zod';
import type {
  CheckInConfig,
  FeatureToggles,
  HealthReading,
  RamadanRecommendation,
  RamadanSettings,
  UserProfile,
} from '@dht/types';
import { env } from '../config/env';
import {
  requireAuth,
  requirePatientOnly,
  requirePatientOrLinkedDoctor,
} from '../middleware/auth';
import {
  getPendingCheckIns,
  isUserInSleepWindow,
  processOverdueCheckIns,
  respondToCheckIn,
  scheduleCheckIn,
  type EmitHospitalAlertFn,
} from '../services/checkinScheduler';
import type { EmitPatientUpdatedFn } from '../index';
import { getStore } from '../store/sqliteStore';

const FeatureTogglesPatchSchema = z.object({
  healthConnectSync: z.boolean().optional(),
  aiPredictions: z.boolean().optional(),
  hospitalSharing: z.boolean().optional(),
  emergencyCheckin: z.boolean().optional(),
  familyAlertsWhatsapp: z.boolean().optional(),
  familyAlertsEmail: z.boolean().optional(),
  hospitalAlertsWhatsapp: z.boolean().optional(),
  dailyReminders: z.boolean().optional(),
  sleepTracking: z.boolean().optional(),
  nutritionTracking: z.boolean().optional(),
  ramadanMode: z.boolean().optional(),
  geminiChat: z.boolean().optional(),
});

const PushDeviceSchema = z.object({
  token: z.string().trim().min(20).max(4096),
  platform: z.literal('android'),
});

const RemovePushDeviceSchema = z.object({
  token: z.string().trim().min(20).max(4096),
});

const CheckInConfigPutSchema = z.object({
  enabled: z.boolean().optional(),
  intervalHours: z
    .union([z.literal(1), z.literal(2), z.literal(4), z.literal(8), z.literal(12)])
    .optional(),
  gracePeriodMinutes: z.number().int().min(1).max(180).optional(),
  sleepAware: z.boolean().optional(),
  sleepStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  sleepEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  sleepRoutinePreset: z
    .enum(['standard', 'early_bird', 'night_owl', 'shift_worker', 'ramadan_split', 'custom'])
    .optional(),
  targetSleepHours: z.number().min(3).max(16).optional(),
  timezone: z.string().min(1).optional(),
  timezoneOffsetMinutes: z.number().int().min(-720).max(840).optional(),
  wakeUpCheckInEnabled: z.boolean().optional(),
  notifyFamilyOnMiss: z.boolean().optional(),
  notifyHospitalOnMiss: z.boolean().optional(),
  whatsappAlertEnabled: z.boolean().optional(),
});

function buildOfflineRamadanRecommendation(
  profile: UserProfile,
  readings: HealthReading[],
  hba1c?: number
): RamadanRecommendation {
  const latest = readings[readings.length - 1];
  const hasHeartDisease = profile.conditions.includes('heart_disease');
  const hasType1 = profile.diabetesType === 'type_1';
  const highBp = Boolean(latest?.bpSystolic && latest.bpSystolic >= 160);
  const lowSpo2 = Boolean(latest?.spo2 !== undefined && latest.spo2 < 93);
  const unstableGlucose = Boolean(
    latest?.glucoseMgDl !== undefined && (latest.glucoseMgDl >= 220 || latest.glucoseMgDl < 75)
  );
  const highHba1c = Boolean(hba1c !== undefined && hba1c >= 9);

  if (hasHeartDisease || hasType1 || highBp || lowSpo2 || unstableGlucose || highHba1c) {
    return {
      recommended: false,
      riskLevel: 'high',
      reasoning:
        'Current clinical risk factors (cardiovascular load, glycemic instability, or elevated recent readings) advise against fasting until cleared by your physician.',
      reasoningAr:
        'تشير المؤشرات السريرية الحالية إلى خطورة مرتفعة تجعل الصيام غير موصى به مؤقتاً حتى استقرار الحالة ومراجعة الطبيب المعالج.',
      precautions: [
        'Avoid prolonged daytime fasting without direct physician approval.',
        'Monitor blood pressure, blood glucose, and hydration closely and report any dizziness.',
      ],
      precautionsAr: [
        'تجنّب الصيام لفترات طويلة دون موافقة مباشرة من الطبيب المعالج.',
        'راقب ضغط الدم وسكر الدم والترطيب بانتظام وأبلغ فوراً عند الشعور بدوار.',
      ],
      conditions: profile.conditions,
      generatedAt: new Date().toISOString(),
    };
  }

  if (profile.conditions.length > 0) {
    return {
      recommended: true,
      riskLevel: 'moderate',
      reasoning:
        'Current chronic readings support monitored Ramadan fasting with adjusted Suhoor/Iftar medication timing and regular vitals tracking.',
      reasoningAr:
        'تسمح القراءات الحالية بالصيام مع المتابعة الدقيقة وتعديل مواعيد الأدوية بين السحور والإفطار.',
      precautions: [
        'Check blood glucose and blood pressure between Suhoor and Iftar.',
        'Break the fast immediately if glucose drops below 70 mg/dL or symptoms develop.',
      ],
      precautionsAr: [
        'افحص سكر الدم وضغط الدم بانتظام بين السحور والإفطار.',
        'أفطر فوراً إذا انخفض سكر الدم عن 70 ملغ/ديسيلتر أو ظهرت أعراض تعب أو دوار.',
      ],
      conditions: profile.conditions,
      generatedAt: new Date().toISOString(),
    };
  }

  return {
    recommended: true,
    riskLevel: 'low',
    reasoning:
      'Baseline telemetry supports safe Ramadan fasting with steady hydration between Iftar and Suhoor.',
    reasoningAr:
      'المؤشرات الأساسية مستقرة وتدعم الصيام الآمن مع الحرص على شرب السوائل بانتظام بين الإفطار والسحور.',
    precautions: [
      'Maintain at least 2 liters of water between Iftar and Suhoor.',
      'Avoid overly salty meals at Suhoor to protect overnight blood pressure.',
    ],
    precautionsAr: [
      'احرص على شرب ما لا يقل عن لترين من الماء بين الإفطار والسحور.',
      'تجنّب الأطعمة عالية الصوديوم في السحور للحفاظ على استقرار ضغط الدم.',
    ],
    conditions: profile.conditions,
    generatedAt: new Date().toISOString(),
  };
}

const TriggerCheckInSchema = z.object({
  triggerReason: z.enum(['scheduled', 'critical_reading', 'wake_up']).default('scheduled'),
});

export function createFeaturesRouter(
  emitHospitalAlert?: EmitHospitalAlertFn,
  emitPatientUpdated?: EmitPatientUpdatedFn
): Router {
  const router = Router();
  router.use(requireAuth);

  // ─── Feature Toggles ────────────────────────────────────────────────────────

  router.get('/:userId/features', requirePatientOrLinkedDoctor, (req, res) => {
    res.json({ features: getStore().getOrInitFeatures(req.params.userId) });
  });

  router.patch('/:userId/features', requirePatientOnly, (req, res) => {
    const parsed = FeatureTogglesPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const { userId } = req.params;
    const store = getStore();
    const current = store.getOrInitFeatures(userId);
    const updated: FeatureToggles = {
      ...current,
      ...parsed.data,
      userId,
    };
    store.saveFeatureToggles(updated);
    emitPatientUpdated?.(userId, 'features');
    res.json({ features: updated });
  });

  router.post('/:userId/push-devices', requirePatientOnly, (req, res) => {
    const parsed = PushDeviceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    getStore().savePushDevice({
      userId: req.params.userId,
      token: parsed.data.token,
      platform: parsed.data.platform,
    });
    res.sendStatus(204);
  });

  router.delete('/:userId/push-devices', requirePatientOnly, (req, res) => {
    const parsed = RemovePushDeviceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    getStore().removePushDevice(req.params.userId, parsed.data.token);
    res.sendStatus(204);
  });

  // ─── Sleep-Aware Emergency Check-In ─────────────────────────────────────────

  router.get('/:userId/checkin', requirePatientOrLinkedDoctor, (req, res) => {
    const { userId } = req.params;
    const store = getStore();
    const config = store.getOrInitCheckInConfig(userId);
    const sleeps = store.listSleepSessions(userId);
    res.json({
      config,
      currentlySleeping: isUserInSleepWindow(config, new Date(), sleeps),
      events: store.listCheckInEvents(userId),
    });
  });

  router.get('/:userId/checkins/pending', requirePatientOrLinkedDoctor, (req, res) => {
    const result = getPendingCheckIns(req.params.userId, new Date());
    res.json(result);
  });

  router.put('/:userId/checkin/config', requirePatientOnly, (req, res) => {
    const parsed = CheckInConfigPutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const { userId } = req.params;
    const store = getStore();
    const current = store.getOrInitCheckInConfig(userId);
    const updated: CheckInConfig = {
      ...current,
      ...parsed.data,
      userId,
    };
    store.saveCheckInConfig(updated);
    emitPatientUpdated?.(userId, 'checkin_config');
    res.json({ config: updated });
  });

  router.get('/:userId/notification-deliveries', requirePatientOrLinkedDoctor, (req, res) => {
    const deliveries = getStore().listNotificationDeliveryStatuses(req.params.userId);
    res.json({ deliveries });
  });

  router.post('/:userId/checkin/trigger', requirePatientOnly, (req, res) => {
    const parsed = TriggerCheckInSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    const event = scheduleCheckIn(req.params.userId, parsed.data.triggerReason);
    emitPatientUpdated?.(req.params.userId, 'checkin_triggered');
    res.status(201).json({ event });
  });

  router.post('/:userId/checkin/respond', requirePatientOnly, (req, res) => {
    const eventId = typeof req.body?.eventId === 'string' ? req.body.eventId : undefined;
    const event = respondToCheckIn(req.params.userId, eventId);
    if (!event) {
      res.status(404).json({ error: 'No pending active check-in found' });
      return;
    }
    emitPatientUpdated?.(req.params.userId, 'checkin_responded');
    res.json({ event });
  });

  router.post('/:userId/checkin/evaluate', requirePatientOnly, async (req, res) => {
    const now = req.body?.nowIso ? new Date(req.body.nowIso) : new Date();
    if (Number.isNaN(now.getTime())) {
      res.status(400).json({ error: 'Invalid nowIso timestamp' });
      return;
    }
    const result = await processOverdueCheckIns(req.params.userId, now, emitHospitalAlert);
    if (result.escalatedAlerts.length > 0) {
      emitPatientUpdated?.(req.params.userId, 'checkin_missed');
    }
    res.json(result);
  });

  // ─── Ramadan Mode ───────────────────────────────────────────────────────────

  const RamadanSchema = z.object({
    enabled: z.boolean(),
    suhoorTime: z.string().default('04:30'),
    iftarTime: z.string().default('18:30'),
    hydrationReminderEnabled: z.boolean().default(true),
    medicationRemindersAdjusted: z.boolean().default(true),
    hba1c: z.number().optional(),
  });

  router.put('/:userId/ramadan', requirePatientOnly, async (req, res) => {
    const { userId } = req.params;
    const parsed = RamadanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const store = getStore();
    const features = store.getOrInitFeatures(userId);
    store.saveFeatureToggles({ ...features, ramadanMode: parsed.data.enabled });

    let recommendation = store.getRamadanSettings(userId)?.fastingRecommendation;
    const profile = store.getProfile(userId);

    if (parsed.data.enabled && profile) {
      const recentReadings = store.listReadings(userId);
      const fallbackRec = buildOfflineRamadanRecommendation(
        profile,
        recentReadings,
        parsed.data.hba1c
      );
      let aiUsed = false;

      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (env.aiInternalKey) {
          headers['X-Internal-Key'] = env.aiInternalKey;
        }

        const requestBody = JSON.stringify({
          locale: profile.language,
          user: {
            user_id: profile.id,
            name: profile.name,
            age: profile.age,
            weight_kg: profile.weight,
            conditions: profile.conditions,
            diabetes_type: profile.diabetesType,
            medications: profile.medications.map((m) => `${m.name} ${m.dosage}`),
            language: profile.language,
            ramadan_mode: true,
          },
          recent_readings: recentReadings.slice(-10).map((r) => ({
            timestamp: r.timestamp,
            bp_systolic: r.bpSystolic,
            bp_diastolic: r.bpDiastolic,
            glucose_mg_dl: r.glucoseMgDl,
            fasting_status: r.fastingStatus,
          })),
          hba1c: parsed.data.hba1c,
        });

        let aiRes = await fetch(`${env.aiServiceUrl}/insights/ramadan-assessment`, {
          method: 'POST',
          headers,
          body: requestBody,
        });
        if (aiRes.status === 404) {
          aiRes = await fetch(`${env.aiServiceUrl}/ramadan/assess`, {
            method: 'POST',
            headers,
            body: requestBody,
          });
        }

        if (aiRes.ok) {
          const rec = (await aiRes.json()) as {
            recommended: boolean;
            risk_level: 'low' | 'moderate' | 'high';
            reasoning: string;
            reasoning_ar?: string;
            precautions: string[];
            precautions_ar?: string[];
            conditions?: string[];
          };
          recommendation = {
            recommended: rec.recommended,
            riskLevel: rec.risk_level,
            reasoning: rec.reasoning || fallbackRec.reasoning,
            reasoningAr: rec.reasoning_ar || fallbackRec.reasoningAr,
            precautions:
              Array.isArray(rec.precautions) && rec.precautions.length > 0
                ? rec.precautions
                : fallbackRec.precautions,
            precautionsAr:
              Array.isArray(rec.precautions_ar) && rec.precautions_ar.length > 0
                ? rec.precautions_ar
                : fallbackRec.precautionsAr,
            conditions: rec.conditions ?? profile.conditions,
            generatedAt: new Date().toISOString(),
          };
          aiUsed = true;
        }
      } catch {
        // AI service offline: use bilingual clinical fallback below
      }

      if (!aiUsed) {
        recommendation = recommendation
          ? {
              ...recommendation,
              reasoningAr: recommendation.reasoningAr || fallbackRec.reasoningAr,
              precautionsAr: recommendation.precautionsAr?.length
                ? recommendation.precautionsAr
                : fallbackRec.precautionsAr,
            }
          : fallbackRec;
      }
    }

    const settings: RamadanSettings = {
      userId,
      enabled: parsed.data.enabled,
      suhoorTime: parsed.data.suhoorTime,
      iftarTime: parsed.data.iftarTime,
      hydrationReminderEnabled: parsed.data.hydrationReminderEnabled,
      medicationRemindersAdjusted: parsed.data.medicationRemindersAdjusted,
      fastingRecommendation: recommendation,
    };
    store.saveRamadanSettings(settings);
    emitPatientUpdated?.(userId, 'ramadan');
    res.json({ ramadan: settings });
  });

  router.get('/:userId/ramadan', requirePatientOrLinkedDoctor, (req, res) => {
    const settings = getStore().getRamadanSettings(req.params.userId) ?? {
      userId: req.params.userId,
      enabled: false,
      suhoorTime: '04:30',
      iftarTime: '18:30',
      hydrationReminderEnabled: true,
      medicationRemindersAdjusted: true,
    };
    res.json({ ramadan: settings });
  });

  return router;
}
