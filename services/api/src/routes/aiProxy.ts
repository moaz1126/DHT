import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type {
  AiCapturedNote,
  AiProposedLog,
  ChatMessage,
  DailyPrediction,
  FoodLog,
  HealthReading,
} from '@dht/types';
import { env } from '../config/env';
import type { EmitPatientUpdatedFn } from '../index';
import { requireAuth, requirePatientOnly } from '../middleware/auth';
import { runPredictionAndDispatchAlerts } from '../services/aiBridge';
import type { EmitHospitalAlertFn } from '../services/checkinScheduler';
import { FoodSchema, ReadingSchema } from '../services/healthSchemas';
import { getStore } from '../store/sqliteStore';

function patientChatSessionKey(userId: string): string {
  return `patient:${userId}`;
}

function cleanStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const cleaned = value.map((item) => String(item).trim()).filter(Boolean);
  return cleaned.length > 0 ? cleaned : undefined;
}

const MAX_IMAGE_BASE64_LENGTH = 5_600_000; // ~4 MB decoded

const ChatRequestSchema = z.object({
  message: z.string().trim().min(1).max(4000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string(),
      })
    )
    .default([]),
  locale: z.enum(['en', 'ar']).optional(),
  imageBase64: z.string().min(1).max(MAX_IMAGE_BASE64_LENGTH).optional(),
  imageMimeType: z
    .enum(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
    .optional(),
});

const ConfirmLogSchema = z.object({
  logIndex: z.number().int().min(0).max(9).default(0),
});

interface AiCompanionChatResponse {
  reply?: string;
  response?: string;
  content?: string;
  live_ai?: boolean;
  liveAi?: boolean;
  suggested_actions?: string[];
  suggestedActions?: string[];
  captured_note?: Record<string, unknown> | null;
  capturedNote?: Record<string, unknown> | null;
  proposed_logs?: Record<string, unknown>[];
  proposedLogs?: Record<string, unknown>[];
}

function normalizeCapturedNote(raw: AiCompanionChatResponse): AiCapturedNote | undefined {
  const candidate = raw.captured_note ?? raw.capturedNote;
  if (!candidate || typeof candidate !== 'object') return undefined;
  const summary = typeof candidate.summary === 'string' ? candidate.summary.trim() : '';
  if (!summary) return undefined;
  const category = candidate.category;
  const severity = candidate.severity;
  return {
    summary,
    ...(typeof candidate.summary_ar === 'string' && candidate.summary_ar.trim()
      ? { summaryAr: candidate.summary_ar.trim() }
      : typeof candidate.summaryAr === 'string' && candidate.summaryAr.trim()
        ? { summaryAr: candidate.summaryAr.trim() }
        : {}),
    category:
      category === 'symptom' ||
      category === 'medication' ||
      category === 'lifestyle' ||
      category === 'ramadan'
        ? category
        : 'general',
    severity:
      severity === 'warning' || severity === 'high' ? severity : 'info',
  };
}

function normalizeProposedLogs(raw: AiCompanionChatResponse): AiProposedLog[] | undefined {
  const list = raw.proposed_logs ?? raw.proposedLogs;
  if (!Array.isArray(list)) return undefined;
  const cleaned = list.filter((item) => {
    if (!item || typeof item !== 'object') return false;
    const kind = (item as Record<string, unknown>).kind;
    return kind === 'reading' || kind === 'food';
  });
  return cleaned.length > 0 ? (cleaned as unknown as AiProposedLog[]) : undefined;
}

function imageLabel(base64: string | undefined, mime: string | undefined): string | undefined {
  if (!base64) return undefined;
  const bytes = Math.floor((base64.length * 3) / 4);
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${mime || 'image'} · ${kb} KB`;
}

/**
 * Persists an AI-captured clinical note into every hospital the patient is
 * actively sharing with. Returns the note annotated with `savedToChart`.
 */
function persistAiCapturedNote(
  store: ReturnType<typeof getStore>,
  userId: string,
  note: AiCapturedNote
): AiCapturedNote {
  const features = store.getOrInitFeatures(userId);
  if (!features.hospitalSharing) {
    return { ...note, savedToChart: false };
  }

  const links = store.listHospitalLinksForPatient(userId, true);
  if (links.length === 0) {
    return { ...note, savedToChart: false };
  }

  const createdAt = new Date().toISOString();
  for (const link of links) {
    store.addPhysicianNote({
      id: randomUUID(),
      hospitalId: link.hospitalId,
      patientId: userId,
      authorId: 'dht-ai-companion',
      authorName: 'DHT AI Companion',
      note: note.summary,
      source: 'ai_patient_chat',
      category: note.category,
      createdAt,
    });
  }

  return { ...note, savedToChart: true };
}

const AnalyzeMealSchema = z
  .object({
    description: z.string().trim().min(1).optional(),
    imageBase64: z.string().min(1).optional(),
    mealType: z
      .enum(['suhoor', 'breakfast', 'lunch', 'dinner', 'iftar', 'snack'])
      .default('snack'),
    customMealLabel: z.string().trim().min(1).max(80).optional(),
    locale: z.enum(['en', 'ar']).optional(),
  })
  .refine((data) => Boolean(data.description || data.imageBase64 || data.customMealLabel), {
    message: 'Either meal description, customMealLabel, or imageBase64 is required',
  });

interface AiMealResponse {
  items?: FoodLog['items'];
  total_calories?: number;
  total_carbs?: number;
  total_sodium?: number;
  total_sugar?: number;
  total_saturated_fat?: number;
  impact_note?: string;
  impact_note_ar?: string;
  ai_impact_note?: string;
  ai_impact_note_ar?: string;
  live_ai?: boolean;
  liveAi?: boolean;
}

export function createAiProxyRouter(
  emitPatientUpdated?: EmitPatientUpdatedFn,
  emitHospitalAlert?: EmitHospitalAlertFn
): Router {
  const router = Router();

  router.use(requireAuth);

  router.get('/:userId/chat', requirePatientOnly, (req, res) => {
  const { userId } = req.params;
  const sessionKey = patientChatSessionKey(userId);
  const messages: ChatMessage[] = getStore()
    .listChatMessages(sessionKey, 60)
    .map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      ...(m.liveAi !== undefined ? { liveAi: m.liveAi } : {}),
      ...(m.suggestedActions?.length ? { suggestedActions: m.suggestedActions } : {}),
      ...(m.capturedNote ? { capturedNote: m.capturedNote } : {}),
      ...(m.proposedLogs?.length ? { proposedLogs: m.proposedLogs } : {}),
      ...(m.imagePreviewLabel ? { imagePreviewLabel: m.imagePreviewLabel } : {}),
      createdAt: m.createdAt,
    }));
  res.json({ sessionKey, messages });
});

  router.delete('/:userId/chat', requirePatientOnly, (req, res) => {
    const sessionKey = patientChatSessionKey(req.params.userId);
    getStore().clearChatSession(sessionKey);
    res.json({ cleared: true });
  });

  router.post('/:userId/chat', requirePatientOnly, async (req, res) => {
  const { userId } = req.params;
  const store = getStore();
  const features = store.getOrInitFeatures(userId);
  if (!features.geminiChat) {
    res.status(403).json({ error: 'AI Health Chat is turned off by user' });
    return;
  }

  const parsed = ChatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const profile = store.getProfile(userId);
  if (!profile) {
    res.status(404).json({ error: 'Patient profile not found' });
    return;
  }

  const sessionKey = patientChatSessionKey(userId);
  const persisted = store.listChatMessages(sessionKey, 20);
  const historyForAi =
    persisted.length > 0
      ? persisted.map((m) => ({ role: m.role, content: m.content }))
      : parsed.data.history;

  const readings = store.listReadings(userId);
  const sleeps = store.listSleepSessions(userId);
  const foods = store.listFoodLogs(userId);
  const predictions = store.listPredictions(userId);
  const ramadan = store.getRamadanSettings(userId);
  const locale = parsed.data.locale || profile.language;

  const userCreatedAt = new Date().toISOString();
  const payload = {
    message: parsed.data.message,
    history: historyForAi,
    locale,
    user: {
      user_id: profile.id,
      name: profile.name,
      age: profile.age,
      weight_kg: profile.weight,
      activity_level: profile.activityLevel,
      conditions: profile.conditions,
      diabetes_type: profile.diabetesType,
      medications: profile.medications.map((m) => `${m.name} ${m.dosage}`),
      language: locale,
      ramadan_mode: Boolean(features.ramadanMode && ramadan?.enabled),
    },
    recent_readings: readings.slice(-10).map((r) => ({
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
      fasting_status: r.fastingStatus,
    })),
    recent_sleep: sleeps.slice(-7).map((s) => ({
      duration_minutes: s.durationMinutes,
      efficiency_percent: s.efficiencyPercent,
      score: s.score,
    })),
    recent_food_logs: foods.slice(-7).map((f) => ({
      meal_type: f.mealType,
      total_calories: f.totalCalories,
      total_carbs: f.totalCarbs,
      total_sodium: f.totalSodium,
    })),
    latest_prediction: predictions[predictions.length - 1],
    ...(parsed.data.imageBase64
      ? {
          image_base64: parsed.data.imageBase64,
          image_mime_type: parsed.data.imageMimeType || 'image/jpeg',
        }
      : {}),
  };

  let reply: string | null = null;
  let liveAi = false;
  let suggestedActions: string[] | undefined;
  let capturedNote: AiCapturedNote | undefined;
  let proposedLogs: AiProposedLog[] | undefined;

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (env.aiInternalKey) {
      headers['X-Internal-Key'] = env.aiInternalKey;
    }

    const aiRes = await fetch(`${env.aiServiceUrl}/insights/chat`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    if (aiRes.ok) {
      const json = (await aiRes.json()) as AiCompanionChatResponse;
      reply = json.reply || json.response || json.content || null;
      if (reply) {
        liveAi = json.live_ai ?? json.liveAi ?? true;
      }
      suggestedActions = cleanStringArray(json.suggested_actions ?? json.suggestedActions);
      capturedNote = normalizeCapturedNote(json);
      proposedLogs = normalizeProposedLogs(json);
    }
  } catch {
    liveAi = false;
  }

  if (!reply) {
    const latest = readings[readings.length - 1];
    const bpText =
      latest?.bpSystolic && latest?.bpDiastolic
        ? locale === 'ar'
          ? `${latest.bpSystolic}/${latest.bpDiastolic} ملم زئبق`
          : `${latest.bpSystolic}/${latest.bpDiastolic} mmHg`
        : locale === 'ar'
          ? 'لا توجد قراءة ضغط حديثة'
          : 'no recent BP';
    const glucoseText =
      latest?.glucoseMgDl !== undefined
        ? locale === 'ar'
          ? `${latest.glucoseMgDl} ملغ/ديسيلتر`
          : `${latest.glucoseMgDl} mg/dL`
        : locale === 'ar'
          ? 'لا توجد قراءة سكر حديثة'
          : 'no recent glucose';

    reply =
      locale === 'ar'
        ? `الخدمة الذكية غير متصلة حالياً. أحدث قراءة مسجلة لديك: الضغط (${bpText})، السكر (${glucoseText}). استمر في أخذ أدويتك بانتظام وتواصل مع طبيبك عند أي أعراض طارئة.`
        : `Live AI assistant is currently offline. Based on your latest twin telemetry (${bpText}, ${glucoseText}), continue your prescribed medication schedule and contact your care team if you experience dizziness, chest discomfort, or persistent high readings.`;
  }

  if (capturedNote) {
    capturedNote = persistAiCapturedNote(store, userId, capturedNote);
    if (capturedNote.savedToChart) {
      emitPatientUpdated?.(userId, 'note');
    }
  }

  const assistantId = randomUUID();
  const createdAt = new Date().toISOString();
  const previewLabel = imageLabel(parsed.data.imageBase64, parsed.data.imageMimeType);

  store.appendChatMessages(sessionKey, [
    {
      role: 'user',
      content: parsed.data.message,
      ...(previewLabel ? { imagePreviewLabel: previewLabel } : {}),
      createdAt: userCreatedAt,
    },
    {
      id: assistantId,
      role: 'assistant',
      content: reply,
      liveAi,
      ...(suggestedActions ? { suggestedActions } : {}),
      ...(capturedNote ? { capturedNote } : {}),
      ...(proposedLogs ? { proposedLogs } : {}),
      createdAt,
    },
  ]);

  res.json({
    id: assistantId,
    role: 'assistant',
    content: reply,
    reply,
    liveAi,
    ...(suggestedActions ? { suggestedActions } : {}),
    ...(capturedNote ? { capturedNote } : {}),
    ...(proposedLogs ? { proposedLogs } : {}),
    ...(previewLabel ? { imagePreviewLabel: previewLabel } : {}),
    sessionKey,
    createdAt,
  });
});

  router.post(
    '/:userId/chat/messages/:messageId/confirm-log',
    requirePatientOnly,
    async (req, res) => {
      const { userId, messageId } = req.params;
      const store = getStore();
      const parsed = ConfirmLogSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.flatten() });
        return;
      }

      const sessionKey = patientChatSessionKey(userId);
      const message = store.getChatMessageBySessionAndId(sessionKey, messageId);
      if (!message) {
        res.status(404).json({ error: 'Chat message not found' });
        return;
      }

      const proposedLogs = message.proposedLogs ?? [];
      const logIndex = parsed.data.logIndex;
      const proposal = proposedLogs[logIndex];
      if (!proposal) {
        res.status(400).json({ error: 'No proposed log exists at this index' });
        return;
      }
      if (proposal.confirmed) {
        res.status(409).json({ error: 'This log has already been confirmed', alreadyConfirmed: true });
        return;
      }

      const {
        kind,
        confidence,
        summary,
        summaryAr,
        confirmed,
        confirmedAt,
        ...rest
      } = proposal as unknown as Record<string, unknown>;
      const payload: Record<string, unknown> = { ...rest };

      let savedLog: HealthReading | FoodLog;
      let prediction: DailyPrediction | null = null;

      if (kind === 'reading') {
        const readingParsed = ReadingSchema.safeParse(payload);
        if (!readingParsed.success) {
          res.status(400).json({ error: readingParsed.error.flatten() });
          return;
        }
        const { activityLevel, exerciseSessions, ...restReading } = readingParsed.data;
        const reading: HealthReading = {
          id: randomUUID(),
          userId,
          timestamp: readingParsed.data.timestamp || new Date().toISOString(),
          ...restReading,
          source: 'manual',
          ...(activityLevel ? { activityLevel } : {}),
        };
        store.addReading(reading);
        prediction = await runPredictionAndDispatchAlerts(userId, emitHospitalAlert);
        savedLog = reading;
      } else {
        const features = store.getOrInitFeatures(userId);
        if (!features.nutritionTracking) {
          res.status(403).json({ error: 'Nutrition tracking is turned off by user' });
          return;
        }
        const foodParsed = FoodSchema.safeParse(payload);
        if (!foodParsed.success) {
          res.status(400).json({ error: foodParsed.error.flatten() });
          return;
        }
        const log: FoodLog = {
          id: randomUUID(),
          userId,
          timestamp: foodParsed.data.timestamp || new Date().toISOString(),
          ...foodParsed.data,
          source: 'manual',
        };
        store.addFoodLog(log);
        savedLog = log;
      }

      const confirmedAtIso = new Date().toISOString();
      const updatedLogs = proposedLogs.map((entry, index) =>
        index === logIndex ? { ...entry, confirmed: true, confirmedAt: confirmedAtIso } : entry
      );
      store.updateChatMessageProposedLogs(sessionKey, messageId, updatedLogs);
      emitPatientUpdated?.(userId, kind === 'food' ? 'food' : 'reading');

      res.json({
        messageId,
        log: savedLog,
        prediction,
        proposedLogs: updatedLogs,
      });
    }
  );

  router.post('/:userId/analyze-meal', requirePatientOnly, async (req, res) => {
  const { userId } = req.params;
  const store = getStore();
  const features = store.getOrInitFeatures(userId);
  if (!features.nutritionTracking) {
    res.status(403).json({ error: 'Nutrition tracking is turned off by user' });
    return;
  }

  const parsed = AnalyzeMealSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const profile = store.getProfile(userId);
  if (!profile) {
    res.status(404).json({ error: 'Patient profile not found' });
    return;
  }

  const locale = parsed.data.locale || profile.language;
  const customMealLabel = parsed.data.customMealLabel;
  const aiDescription = customMealLabel
    ? parsed.data.description
      ? `${customMealLabel}: ${parsed.data.description}`
      : customMealLabel
    : parsed.data.description;
  let aiResult: AiMealResponse | null = null;
  let liveAi = false;

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (env.aiInternalKey) {
      headers['X-Internal-Key'] = env.aiInternalKey;
    }

    const aiRes = await fetch(`${env.aiServiceUrl}/nutrition/analyze-meal`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        user_id: userId,
        conditions: profile.conditions,
        diabetes_type: profile.diabetesType,
        meal_type: parsed.data.mealType,
        description: aiDescription,
        image_base64: parsed.data.imageBase64,
        locale,
      }),
    });

    if (aiRes.ok) {
      aiResult = (await aiRes.json()) as AiMealResponse;
      liveAi = aiResult.live_ai ?? aiResult.liveAi ?? true;
    }
  } catch {
    liveAi = false;
  }

  const fallbackName =
    parsed.data.description || customMealLabel || `${parsed.data.mealType} meal`;
  const fallbackNoteEn =
    'Estimated nutrition logged; monitor post-meal glucose and sodium intake.';
  const fallbackNoteAr =
    'تم تسجيل التقدير الغذائي للوجبة؛ يُنصح بمراقبة سكر الدم ومستوى الصوديوم بعد الوجبة.';
  const aiNoteEn = aiResult?.ai_impact_note || aiResult?.impact_note;
  const aiNoteAr = aiResult?.ai_impact_note_ar || aiResult?.impact_note_ar;
  const aiImpactNoteAr =
    aiNoteAr || (!aiResult && locale === 'ar' ? fallbackNoteAr : undefined);
  const aiImpactNote =
    locale === 'ar' ? aiNoteAr || aiNoteEn || fallbackNoteAr : aiNoteEn || fallbackNoteEn;

  const log: FoodLog = {
    id: randomUUID(),
    userId,
    timestamp: new Date().toISOString(),
    mealType: parsed.data.mealType,
    ...(customMealLabel ? { customMealLabel } : {}),
    items: aiResult?.items?.length
      ? aiResult.items
      : [
          {
            name: fallbackName,
            servingSize: 250,
            calories: aiResult?.total_calories ?? 420,
            carbs: aiResult?.total_carbs ?? 45,
            sodium: aiResult?.total_sodium ?? 520,
            sugar: aiResult?.total_sugar ?? 8,
            saturatedFat: aiResult?.total_saturated_fat ?? 9,
          },
        ],
    totalCalories: aiResult?.total_calories ?? 420,
    totalCarbs: aiResult?.total_carbs ?? 45,
    totalSodium: aiResult?.total_sodium ?? 520,
    totalSugar: aiResult?.total_sugar ?? 8,
    totalSaturatedFat: aiResult?.total_saturated_fat ?? 9,
    source: parsed.data.imageBase64 ? 'gemini_vision' : 'manual',
    aiImpactNote,
    ...(aiImpactNoteAr ? { aiImpactNoteAr } : {}),
  };

  store.addFoodLog(log);
  emitPatientUpdated?.(userId, 'meal');
  res.status(201).json({ log, foodLog: log, liveAi });
});

  return router;
}

export const aiProxyRouter = createAiProxyRouter();
