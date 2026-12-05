import { randomUUID } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type {
  Alert,
  CareMessage,
  CareThreadSummary,
  ClinicalReport,
  DailyPrediction,
  EmergencyContact,
  HealthReading,
  HospitalAiChatHistoryResponse,
  HospitalStaffRole,
  HospitalStaffSession,
  PatientRiskSummary,
  PhysicianNote,
  SleepSession,
  StaffPermission,
  TimelinePoint,
  UserProfile,
} from '@dht/types';
import type { EmitPatientUpdatedFn } from '../index';
import { requireAuth, requireHospitalStaff, requireStaffPermission } from '../middleware/auth';
import { hashPassword } from '../services/authService';
import { isUserInSleepWindow } from '../services/checkinScheduler';
import { hasClinicalPatientFields } from '../services/permissions';
import {
  buildHospitalGlobalSessionKey,
  buildHospitalPatientSessionKey,
  runHospitalGlobalAiChat,
  runHospitalPatientAiChat,
  toPersistedHospitalChatMessages,
  type HospitalStaffContext,
} from '../services/hospitalAi';
import { generateClinicalReport } from '../services/clinicalReport';
import { draftCareMessage } from '../services/careMessageAi';
import { executeHospitalCommand } from '../services/hospitalCommands';
import { isValidE164, normalizePhoneE164 } from '../services/notifications';
import { notifyFamilyForPatient } from '../services/familyOutreach';
import {
  ActivityLevelPatchSchema,
  buildPatchedPatientProfile,
  MedicationSchema,
  NationalIdPatchSchema,
  NationalIdTypePatchSchema,
  resolveEffectiveActivityLevel,
  resolveNationalIdFields,
  SharedPatientProfilePatchShape,
} from '../services/profileHelpers';
import { getStore, toStaffSession, type StaffAccountRecord } from '../store/sqliteStore';

export function createHospitalRouter(
  emitPatientUpdated?: EmitPatientUpdatedFn,
  emitCareMessage?: (message: CareMessage) => void
): Router {
  const router = Router();

router.use(requireAuth, requireHospitalStaff);

router.param('hospitalId', (req, res, next, hospitalId: string) => {
  if (!req.auth?.hospitalId || req.auth.hospitalId !== hospitalId) {
    res.status(403).json({ error: 'Forbidden: cross-hospital access denied' });
    return;
  }
  next();
});

function matchesQuery(profile: UserProfile, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const digitsQuery = q.replace(/[^0-9]/g, '');

  const fields = [
    profile.name,
    profile.nameAr,
    profile.mrn,
    profile.nationalId,
    profile.idType,
    profile.email,
    profile.city,
    profile.phone,
    profile.whatsapp,
    ...profile.conditions,
    ...profile.emergencyContacts.flatMap((c) => [c.name, c.phone, c.whatsapp || '']),
  ]
    .filter(Boolean)
    .map((v) => String(v).toLowerCase());

  if (fields.some((f) => f.includes(q))) return true;
  if (digitsQuery.length >= 3) {
    const phoneDigits = [
      profile.phone,
      profile.whatsapp,
      profile.nationalId,
      ...profile.emergencyContacts.flatMap((c) => [c.phone, c.whatsapp]),
    ]
      .filter(Boolean)
      .map((v) => String(v).replace(/[^0-9]/g, ''));
    if (phoneDigits.some((d) => d.includes(digitsQuery))) return true;
  }
  return false;
}

function buildTimeline(
  readings: HealthReading[],
  sleeps: SleepSession[],
  predictions: DailyPrediction[]
): TimelinePoint[] {
  const sleepByDate = new Map<string, SleepSession>();
  for (const s of sleeps) {
    sleepByDate.set(s.endTime.slice(0, 10), s);
  }

  const predByDate = new Map<string, DailyPrediction>();
  for (const p of predictions) {
    predByDate.set(p.predictedFor.slice(0, 10), p);
    predByDate.set(p.createdAt.slice(0, 10), p);
  }

  const fallbackSleepHours = sleeps.length
    ? Number((sleeps[sleeps.length - 1].durationMinutes / 60).toFixed(1))
    : 7.0;
  const fallbackRiskPct = predictions.length
    ? Math.round(predictions[predictions.length - 1].overallRiskScore * 100)
    : 20;

  return readings.slice(-14).map((r) => {
    const dateKey = r.timestamp.slice(0, 10);
    const matchedSleep = sleepByDate.get(dateKey);
    const matchedPred = predByDate.get(dateKey);

    const parsedDate = new Date(r.timestamp);
    const dayLabel = Number.isNaN(parsedDate.getTime())
      ? dateKey
      : parsedDate.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          timeZone: 'UTC',
        });

    return {
      day: dayLabel,
      timestamp: r.timestamp,
      bpSystolic: r.bpSystolic ?? 120,
      bpDiastolic: r.bpDiastolic ?? 80,
      glucose: r.glucoseMgDl ?? 95,
      restingBpm: r.restingBpm ?? r.bpm ?? 72,
      sleepHours: matchedSleep
        ? Number((matchedSleep.durationMinutes / 60).toFixed(1))
        : fallbackSleepHours,
      steps: r.steps ?? 0,
      activeCaloriesKcal: r.activeCaloriesKcal,
      distanceKm: r.distanceKm,
      riskPercent: matchedPred
        ? Math.round(matchedPred.overallRiskScore * 100)
        : fallbackRiskPct,
    };
  });
}

function buildSummary(hospitalId: string, profile: UserProfile): PatientRiskSummary {
  const store = getStore();
  const features = store.getOrInitFeatures(profile.id);
  const readings = store.listReadings(profile.id);
  const sleeps = store.listSleepSessions(profile.id);
  const foods = store.listFoodLogs(profile.id);
  const predictions = store.listPredictions(profile.id);
  const alerts = store.listAlerts(profile.id).filter((a) => !a.acknowledgedAt);
  const ramadan = store.getRamadanSettings(profile.id);
  const notes = store.listPhysicianNotes(hospitalId, profile.id);
  const checkInConfig = store.getOrInitCheckInConfig(profile.id);
  const checkInEvents = store.listCheckInEvents(profile.id);
  const link = store.getHospitalLink(hospitalId, profile.id);
  const primaryPhysician = link?.physicianId
    ? store.getStaffById(link.physicianId)?.name
    : undefined;
  const externalNutritionApp = store.getExternalNutritionApp(profile.id);

  const lastPrediction = predictions[predictions.length - 1];
  const latestReading = readings[readings.length - 1];
  const sleepingNow = isUserInSleepWindow(checkInConfig, new Date(), sleeps);
  const latestResponded = [...checkInEvents].reverse().find((e) => e.respondedAt);
  const pendingEvent = [...checkInEvents]
    .reverse()
    .find((e) => !e.respondedAt && !e.pausedForSleep && !e.alertSent);
  const hasUnackedMiss = checkInEvents.some((e) => e.missed && !e.respondedAt);

  const checkInStatusValue: 'responded' | 'paused_sleeping' | 'missed' = sleepingNow
    ? 'paused_sleeping'
    : hasUnackedMiss
      ? 'missed'
      : 'responded';

  return {
    userId: profile.id,
    mrn: profile.mrn,
    nationalId: profile.nationalId,
    idType: profile.idType,
    email: profile.email,
    phone: profile.phone,
    whatsapp: profile.whatsapp,
    name: profile.name,
    nameAr: profile.nameAr,
    age: profile.age,
    gender: profile.gender,
    dateOfBirth: profile.dateOfBirth,
    bloodType: profile.bloodType,
    city: profile.city,
    weight: profile.weight,
    height: profile.height,
    insuranceProvider: profile.insuranceProvider,
    primaryPhysician,
    activityLevel: resolveEffectiveActivityLevel(profile, latestReading),
    allergies: profile.allergies,
    medications: profile.medications,
    emergencyContacts: profile.emergencyContacts,
    conditions: profile.conditions,
    diabetesType: profile.diabetesType,
    currentRiskScore: lastPrediction?.overallRiskScore ?? 0.2,
    healthScore: lastPrediction?.healthScore ?? 80,
    lastReading: latestReading,
    lastSleep: sleeps[sleeps.length - 1],
    lastPrediction,
    foodLogs: foods.slice(-10),
    sleepSessions: sleeps.slice(-14),
    activeAlerts: alerts,
    ramadanMode: Boolean(features.ramadanMode && ramadan?.enabled),
    fastingRecommended: ramadan?.fastingRecommendation?.recommended,
    ramadanReasoning: ramadan?.fastingRecommendation?.reasoning,
    ramadanReasoningAr: ramadan?.fastingRecommendation?.reasoningAr,
    ramadanPrecautions: ramadan?.fastingRecommendation?.precautions,
    ramadanPrecautionsAr: ramadan?.fastingRecommendation?.precautionsAr,
    externalNutritionApp,
    checkInStatus: {
      enabled: Boolean(features.emergencyCheckin && checkInConfig.enabled),
      emergencyCheckinFeatureEnabled: features.emergencyCheckin,
      intervalHours: checkInConfig.intervalHours,
      gracePeriodMinutes: checkInConfig.gracePeriodMinutes,
      sleepAwareEnabled: checkInConfig.sleepAware,
      sleepWindow: `${checkInConfig.sleepStart}-${checkInConfig.sleepEnd}`,
      lastRespondedAt: latestResponded?.respondedAt,
      status: checkInStatusValue,
      pendingEventId: pendingEvent?.id,
    },
    timeline: buildTimeline(readings, sleeps, predictions),
    notes: notes.map((n) => ({
      id: n.id,
      author: n.authorName,
      text: n.note,
      ...(n.source ? { source: n.source } : {}),
      ...(n.category ? { category: n.category } : {}),
      createdAt: n.createdAt,
    })),
  };
}

function verifyPatientAccess(hospitalId: string, patientId: string): {
  ok: true;
  profile: UserProfile;
} | {
  ok: false;
  status: number;
  error: string;
} {
  const store = getStore();
  const profile = store.getProfile(patientId);
  if (!profile) {
    return { ok: false, status: 404, error: 'Patient not found' };
  }

  const isLinked = store.isHospitalLinkedToPatient(hospitalId, patientId);
  const features = store.getOrInitFeatures(patientId);
  if (!isLinked || !features.hospitalSharing) {
    return {
      ok: false,
      status: 403,
      error: 'Patient is not actively linked or has disabled hospital sharing',
    };
  }

  return { ok: true, profile };
}

// ─── Staff administration (super_admin only) ─────────────────────────────────

const STAFF_ROLE_VALUES = [
  'super_admin',
  'hospital_admin',
  'physician',
  'care_agent',
] as const;

const STAFF_PERMISSION_VALUES = [
  'manage_staff',
  'edit_patient_clinical',
  'edit_patient_basic',
  'manage_alerts',
  'generate_reports',
  'run_ai_commands',
] as const;

const CreateStaffMemberSchema = z.object({
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
  password: z.string().min(8, 'Password must be at least 8 characters').max(200),
  name: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(120),
  department: z.string().trim().min(1).max(120),
  role: z.enum(STAFF_ROLE_VALUES),
  permissions: z.array(z.enum(STAFF_PERMISSION_VALUES)).optional(),
});

const UpdateStaffMemberSchema = z
  .object({
    email: z.string().trim().email().transform((v) => v.toLowerCase()).optional(),
    password: z.string().min(8, 'Password must be at least 8 characters').max(200).optional(),
    name: z.string().trim().min(1).max(120).optional(),
    title: z.string().trim().min(1).max(120).optional(),
    department: z.string().trim().min(1).max(120).optional(),
    role: z.enum(STAFF_ROLE_VALUES).optional(),
    permissions: z.array(z.enum(STAFF_PERMISSION_VALUES)).optional(),
    active: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one staff field must be provided',
  });

function requirePatientPatchPermission(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const permission = hasClinicalPatientFields(
    (req.body ?? {}) as Record<string, unknown>
  )
    ? 'edit_patient_clinical'
    : 'edit_patient_basic';
  requireStaffPermission(permission)(req, res, next);
}

function staffContextFor(req: Request): HospitalStaffContext {
  const record = getStore().getStaffById(req.auth!.sub);
  return {
    role: record?.role ?? 'care_agent',
    permissions: record?.permissions ?? [],
  };
}

function guardLastSuperAdmin(
  store: ReturnType<typeof getStore>,
  hospitalId: string,
  target: StaffAccountRecord,
  patch: { role?: HospitalStaffRole; active?: boolean }
): void {
  const demoting = patch.role !== undefined && patch.role !== 'super_admin';
  const deactivating = patch.active === false;
  if (target.role !== 'super_admin' || target.active === false) return;
  if (!demoting && !deactivating) return;
  if (store.countActiveSuperAdmins(hospitalId) <= 1) {
    throw new Error('LAST_SUPER_ADMIN');
  }
}

const HospitalWhatsAppSettingsSchema = z.object({
  contactWhatsapp: z.string().trim().max(40),
});

router.get(
  '/:hospitalId/settings/whatsapp',
  requireStaffPermission('manage_staff'),
  (req, res) => {
    const hospital = getStore().getHospital(req.params.hospitalId);
    if (!hospital) {
      res.status(404).json({ error: 'Hospital not found' });
      return;
    }
    res.json({ contactWhatsapp: hospital.contactWhatsapp ?? '' });
  }
);

router.patch(
  '/:hospitalId/settings/whatsapp',
  requireStaffPermission('manage_staff'),
  (req, res) => {
    const parsed = HospitalWhatsAppSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const store = getStore();
    const hospital = store.getHospital(req.params.hospitalId);
    if (!hospital) {
      res.status(404).json({ error: 'Hospital not found' });
      return;
    }

    const rawPhone = parsed.data.contactWhatsapp;
    const normalizedPhone = rawPhone ? normalizePhoneE164(rawPhone) : '';
    if (rawPhone && !isValidE164(normalizedPhone)) {
      res.status(400).json({ error: 'Enter a valid international WhatsApp number' });
      return;
    }

    const updated = store.saveHospital({
      ...hospital,
      contactWhatsapp: normalizedPhone || undefined,
    });
    res.json({ contactWhatsapp: updated.contactWhatsapp ?? '' });
  }
);

router.get('/:hospitalId/staff', requireStaffPermission('manage_staff'), (req, res) => {
  const staff = getStore().listStaffAccountsForHospital(req.params.hospitalId);
  res.json({ staff: staff.map((record) => toStaffSession(record)) });
});

router.post('/:hospitalId/staff', requireStaffPermission('manage_staff'), (req, res) => {
  const { hospitalId } = req.params;
  const parsed = CreateStaffMemberSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const store = getStore();
  const hospital = store.getHospital(hospitalId);
  if (!hospital) {
    res.status(404).json({ error: 'Hospital not found' });
    return;
  }

  const email = parsed.data.email;
  if (store.getStaffByEmail(email)) {
    res.status(409).json({ error: 'A staff account with this email already exists' });
    return;
  }

  const created = store.createStaffAccount({
    email,
    passwordHash: hashPassword(parsed.data.password),
    name: parsed.data.name,
    title: parsed.data.title,
    department: parsed.data.department,
    hospitalId,
    hospitalName: hospital.name,
    role: parsed.data.role,
    permissions: parsed.data.permissions,
    active: true,
    createdBy: req.auth!.sub,
  });

  res.status(201).json({ staff: toStaffSession(created) });
});

router.patch(
  '/:hospitalId/staff/:staffId',
  requireStaffPermission('manage_staff'),
  (req, res) => {
    const { hospitalId, staffId } = req.params;
    const parsed = UpdateStaffMemberSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const store = getStore();
    const target = store.getStaffById(staffId);
    if (!target || target.hospitalId !== hospitalId) {
      res.status(404).json({ error: 'Staff member not found in this hospital' });
      return;
    }

    if (parsed.data.active === false && staffId === req.auth!.sub) {
      res.status(409).json({ error: 'You cannot deactivate your own account' });
      return;
    }

    try {
      guardLastSuperAdmin(store, hospitalId, target, parsed.data);
    } catch {
      res.status(409).json({
        error: 'Cannot demote or deactivate the last active super admin in this hospital',
      });
      return;
    }

    if (parsed.data.email && parsed.data.email !== target.email.toLowerCase()) {
      const conflict = store.getStaffByEmail(parsed.data.email);
      if (conflict && conflict.id !== target.id) {
        res.status(409).json({ error: 'A staff account with this email already exists' });
        return;
      }
    }

    const { password, ...patch } = parsed.data;
    const updated = store.updateStaffAccount(staffId, patch);
    if (!updated) {
      res.status(404).json({ error: 'Staff member not found in this hospital' });
      return;
    }
    if (password) {
      store.updateStaffPassword(staffId, hashPassword(password));
    }

    res.json({ staff: toStaffSession(store.getStaffById(staffId) ?? updated) });
  }
);

router.delete(
  '/:hospitalId/staff/:staffId',
  requireStaffPermission('manage_staff'),
  (req, res) => {
    const { hospitalId, staffId } = req.params;
    const store = getStore();
    const target = store.getStaffById(staffId);
    if (!target || target.hospitalId !== hospitalId) {
      res.status(404).json({ error: 'Staff member not found in this hospital' });
      return;
    }

    if (staffId === req.auth!.sub) {
      res.status(409).json({ error: 'You cannot deactivate your own account' });
      return;
    }

    try {
      guardLastSuperAdmin(store, hospitalId, target, { active: false });
    } catch {
      res.status(409).json({
        error: 'Cannot demote or deactivate the last active super admin in this hospital',
      });
      return;
    }

    const updated = store.updateStaffAccount(staffId, { active: false });
    res.json({ staff: updated ? toStaffSession(updated) : null, deactivated: true });
  }
);

const CareMessageSchema = z.object({
  content: z.string().trim().min(1).max(2000),
});

router.get('/:hospitalId/care-threads', (req, res) => {
  const { hospitalId } = req.params;
  const store = getStore();
  const links = store.listHospitalLinksForHospital(hospitalId, true);
  const threads: CareThreadSummary[] = [];

  for (const link of links) {
    const profile = store.getProfile(link.patientId);
    if (!profile) continue;
    if (!store.getOrInitFeatures(link.patientId).hospitalSharing) continue;
    threads.push({
      hospitalId,
      hospitalName: store.getHospital(hospitalId)?.name || 'Hospital',
      patientId: link.patientId,
      patientName: profile.name,
      ...(profile.nameAr ? { patientNameAr: profile.nameAr } : {}),
      lastMessage: store.listLatestCareMessageForHospital(hospitalId, link.patientId),
      unreadCount: store.countUnreadCareMessages(hospitalId, link.patientId, 'clinician'),
    });
  }

  threads.sort((a, b) => {
    const aTime = a.lastMessage?.createdAt || '';
    const bTime = b.lastMessage?.createdAt || '';
    if (aTime !== bTime) return bTime.localeCompare(aTime);
    return a.patientName.localeCompare(b.patientName);
  });

  res.json({ threads });
});

router.get('/:hospitalId/patients/:patientId/care-messages', (req, res) => {
  const { hospitalId, patientId } = req.params;
  const access = verifyPatientAccess(hospitalId, patientId);
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }

  const store = getStore();
  store.markCareMessagesRead(hospitalId, patientId, 'clinician');
  res.json({
    hospitalId,
    patientId,
    messages: store.listCareMessagesForHospitalPatient(hospitalId, patientId),
    unreadCount: store.countUnreadCareMessages(hospitalId, patientId, 'clinician'),
  });
});

router.post('/:hospitalId/patients/:patientId/care-messages', (req, res) => {
  const { hospitalId, patientId } = req.params;
  const access = verifyPatientAccess(hospitalId, patientId);
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }

  const parsed = CareMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const store = getStore();
  const staff = store.getStaffById(req.auth!.sub);
  const message: CareMessage = {
    id: randomUUID(),
    hospitalId,
    patientId,
    senderId: req.auth!.sub,
    senderRole: 'clinician',
    senderName: staff?.name || req.auth!.email,
    content: parsed.data.content,
    createdAt: new Date().toISOString(),
  };
  store.addCareMessage(message);
  emitCareMessage?.(message);
  res.status(201).json({ message });
});

const CareDraftSchema = z.object({
  instruction: z.string().trim().max(400).optional(),
  locale: z.enum(['en', 'ar']).optional(),
});

router.post(
  '/:hospitalId/patients/:patientId/care-messages/ai-draft',
  requireStaffPermission('run_ai_commands'),
  async (req, res) => {
    const { hospitalId, patientId } = req.params;
    const access = verifyPatientAccess(hospitalId, patientId);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }

    const parsed = CareDraftSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const store = getStore();
    const staff = store.getStaffById(req.auth!.sub);
    const locale: 'en' | 'ar' =
      parsed.data.locale ?? access.profile.language ?? 'en';

    const result = await draftCareMessage({
      store,
      hospitalId,
      patientId,
      profile: access.profile,
      clinicianName: staff?.name || req.auth!.email,
      staffRole: staff?.role || 'physician',
      instruction: parsed.data.instruction,
      locale,
    });

    res.json(result);
  }
);

router.get('/:hospitalId/patients', (req, res) => {
  const { hospitalId } = req.params;
  const query = String(req.query.q || '');
  const store = getStore();
  const links = store.listHospitalLinksForHospital(hospitalId, true);

  const summaries: PatientRiskSummary[] = [];
  for (const link of links) {
    const features = store.getOrInitFeatures(link.patientId);
    if (!features.hospitalSharing) continue;
    const profile = store.getProfile(link.patientId);
    if (!profile) continue;
    if (!matchesQuery(profile, query)) continue;
    summaries.push(buildSummary(hospitalId, profile));
  }

  summaries.sort((a, b) => b.currentRiskScore - a.currentRiskScore);
  res.json({ patients: summaries });
});

const IntakeContactSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1),
  relation: z.string().min(1),
  phone: z.string().trim().min(6).optional(),
  whatsapp: z.string().trim().min(6).optional(),
  email: z.string().trim().email().optional(),
  notifyOn: z
    .array(z.enum(['info', 'warning', 'high', 'critical', 'emergency']))
    .default(['high', 'critical', 'emergency']),
}).refine((contact) => Boolean(contact.phone || contact.whatsapp || contact.email), {
  message: 'A phone number, WhatsApp number, or email is required',
});

const IntakePatientSchema = z.object({
  id: z.string().optional(),
  email: z.string().email(),
  password: z.string().min(8).optional(),
  name: z.string().min(1),
  nameAr: z.string().optional(),
  phone: z.string().optional(),
  whatsapp: z.string().optional(),
  mrn: z.string().optional(),
  nationalId: NationalIdPatchSchema,
  idType: NationalIdTypePatchSchema,
  gender: z.enum(['male', 'female']).optional(),
  dateOfBirth: z.string().optional(),
  bloodType: z.string().optional(),
  city: z.string().optional(),
  timezone: z.string().optional(),
  timezoneOffsetMinutes: z.number().int().min(-720).max(840).optional(),
  age: z.number().int().min(1).max(129),
  weight: z.number().positive(),
  height: z.number().positive(),
  activityLevel: ActivityLevelPatchSchema,
  conditions: z.array(z.enum(['hypertension', 'diabetes', 'heart_disease'])).default([]),
  diabetesType: z.enum(['type_1', 'type_2', 'gestational', 'prediabetes']).optional(),
  allergies: z.array(z.string()).default([]),
  insuranceProvider: z.string().optional(),
  language: z.enum(['en', 'ar']).default('en'),
  medications: z.array(MedicationSchema).default([]),
  emergencyContacts: z.array(IntakeContactSchema).default([]),
  initialReading: z
    .object({
      bpSystolic: z.number().int().min(40).max(300).optional(),
      bpDiastolic: z.number().int().min(20).max(200).optional(),
      bpm: z.number().int().min(25).max(250).optional(),
      restingBpm: z.number().int().min(25).max(220).optional(),
      glucoseMgDl: z.number().min(20).max(900).optional(),
      spo2: z.number().min(50).max(100).optional(),
      steps: z.number().int().min(0).optional(),
      activityLevel: ActivityLevelPatchSchema,
      activeCaloriesKcal: z.number().nonnegative().max(25000).optional(),
      totalCaloriesKcal: z.number().nonnegative().max(35000).optional(),
      distanceKm: z.number().nonnegative().max(1000).optional(),
      fastingStatus: z.enum(['fasting', 'not_fasting', 'ramadan_fasting']).default('not_fasting'),
      notes: z.string().optional(),
    })
    .optional(),
  initialSleep: z
    .object({
      startTime: z.string(),
      endTime: z.string(),
      durationMinutes: z.number().int().min(0),
      efficiencyPercent: z.number().min(0).max(100).optional(),
      score: z.number().int().min(0).max(100).optional(),
    })
    .optional(),
  ramadan: z
    .object({
      enabled: z.boolean(),
      suhoorTime: z.string().default('04:30'),
      iftarTime: z.string().default('18:35'),
      recommended: z.boolean().optional(),
      reasoning: z.string().optional(),
    })
    .optional(),
});

function computeBaselineRisk(
  reading?: z.infer<typeof IntakePatientSchema>['initialReading'],
  conditions: UserProfile['conditions'] = []
): number {
  let risk = 0.18 + conditions.length * 0.05;
  if (reading?.bpSystolic && reading.bpSystolic >= 160) risk += 0.35;
  else if (reading?.bpSystolic && reading.bpSystolic >= 140) risk += 0.18;
  if (reading?.glucoseMgDl && (reading.glucoseMgDl >= 220 || reading.glucoseMgDl < 70)) risk += 0.25;
  if (reading?.spo2 && reading.spo2 < 93) risk += 0.3;
  return Number(Math.min(0.95, Math.max(0.1, risk)).toFixed(2));
}

router.post(
  '/:hospitalId/patients',
  requireStaffPermission('edit_patient_basic'),
  (req, res) => {
  const { hospitalId } = req.params;
  const parsed = IntakePatientSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const store = getStore();
  if (!store.getHospital(hospitalId)) {
    res.status(404).json({ error: 'Hospital not found' });
    return;
  }

  const d = parsed.data;
  const email = d.email.trim().toLowerCase();
  if (store.getProfileByEmail(email)) {
    res.status(409).json({ error: 'A patient with this email already exists' });
    return;
  }

  const patientId = d.id?.trim() || `p-${randomUUID().slice(0, 8)}`;
  if (store.getProfile(patientId)) {
    res.status(409).json({ error: 'Patient ID already exists' });
    return;
  }

  const now = new Date().toISOString();
  const normalizedPhone = d.phone ? normalizePhoneE164(d.phone) || d.phone.trim() : undefined;
  const normalizedWa = d.whatsapp
    ? normalizePhoneE164(d.whatsapp) || d.whatsapp.trim()
    : normalizedPhone;

  const nationalIdRes = resolveNationalIdFields({
    incomingNationalId: d.nationalId,
    incomingIdType: d.idType,
  });
  if (!nationalIdRes.ok) {
    res.status(400).json({ error: nationalIdRes.error });
    return;
  }

  const profile: UserProfile = {
    id: patientId,
    email,
    role: 'patient',
    name: d.name.trim(),
    nameAr: d.nameAr,
    phone: normalizedPhone,
    whatsapp: normalizedWa,
    mrn: d.mrn || `MRN-${new Date().getFullYear()}-${patientId.slice(0, 4).toUpperCase()}`,
    nationalId: nationalIdRes.nationalId,
    idType: nationalIdRes.idType,
    gender: d.gender,
    dateOfBirth: d.dateOfBirth,
    bloodType: d.bloodType,
    city: d.city,
    timezone: d.timezone || 'Asia/Riyadh',
    timezoneOffsetMinutes: d.timezoneOffsetMinutes ?? 180,
    age: d.age,
    weight: d.weight,
    height: d.height,
    activityLevel: d.activityLevel ?? undefined,
    conditions: d.conditions,
    diabetesType: d.diabetesType,
    allergies: d.allergies,
    insuranceProvider: d.insuranceProvider,
    medications: d.medications.map((m) => ({ ...m, id: m.id || randomUUID() })),
    emergencyContacts: d.emergencyContacts.map((c) => {
      const phone = c.phone ? normalizePhoneE164(c.phone) || c.phone.trim() : undefined;
      return {
        id: c.id || randomUUID(),
        name: c.name.trim(),
        relation: c.relation.trim(),
        phone,
        whatsapp: c.whatsapp ? normalizePhoneE164(c.whatsapp) || c.whatsapp.trim() : phone,
        email: c.email?.trim().toLowerCase() || undefined,
        notifyOn: c.notifyOn,
      };
    }),
    language: d.language,
    onboardingCompleted: true,
    createdAt: now,
  };

  const passwordHash = d.password ? hashPassword(d.password) : undefined;
  const riskScore = computeBaselineRisk(d.initialReading, d.conditions);

  store.runInTransaction(() => {
    store.saveProfile(profile, passwordHash);

    const features = store.getOrInitFeatures(patientId);
    if (d.ramadan) {
      store.saveFeatureToggles({ ...features, ramadanMode: d.ramadan.enabled });
    }

    const checkInConfig = store.getOrInitCheckInConfig(patientId);
    if (d.timezone || d.timezoneOffsetMinutes !== undefined) {
      store.saveCheckInConfig({
        ...checkInConfig,
        timezone: d.timezone || checkInConfig.timezone,
        timezoneOffsetMinutes: d.timezoneOffsetMinutes ?? checkInConfig.timezoneOffsetMinutes,
      });
    }

    store.linkHospitalPatient({
      hospitalId,
      patientId,
      physicianId: req.auth!.sub,
      assignedAt: now,
      active: true,
    });

    if (d.initialReading) {
      const { activityLevel: initialActivityLevel, ...restInitialReading } = d.initialReading;
      store.addReading({
        id: randomUUID(),
        userId: patientId,
        timestamp: now,
        source: 'manual',
        ...restInitialReading,
        ...(initialActivityLevel ? { activityLevel: initialActivityLevel } : {}),
      });
    }

    if (d.initialSleep) {
      store.addSleepSession({
        id: randomUUID(),
        userId: patientId,
        startTime: d.initialSleep.startTime,
        endTime: d.initialSleep.endTime,
        durationMinutes: d.initialSleep.durationMinutes,
        efficiencyPercent: d.initialSleep.efficiencyPercent,
        score: d.initialSleep.score,
        stages: [],
        source: 'manual',
      });
    }

    if (d.ramadan) {
      const recommended = d.ramadan.recommended ?? riskScore < 0.6;
      store.saveRamadanSettings({
        userId: patientId,
        enabled: d.ramadan.enabled,
        suhoorTime: d.ramadan.suhoorTime,
        iftarTime: d.ramadan.iftarTime,
        hydrationReminderEnabled: true,
        medicationRemindersAdjusted: true,
        fastingRecommendation: {
          recommended,
          riskLevel: riskScore >= 0.7 ? 'high' : riskScore >= 0.4 ? 'moderate' : 'low',
          reasoning:
            d.ramadan.reasoning ||
            (recommended
              ? 'Clinician intake supports monitored Ramadan fasting.'
              : 'Baseline clinical risk advises against fasting until stabilized.'),
          reasoningAr: recommended
            ? 'التقييم السريري الأولي يدعم الصيام في رمضان مع المتابعة المنتظمة.'
            : 'درجة الخطورة الأساسية تستدعي تجنّب الصيام حتى استقرار المؤشرات الحيوية.',
          precautions: ['Monitor vitals closely between Suhoor and Iftar.'],
          precautionsAr: ['مراقبة المؤشرات الحيوية بانتظام بين السحور والإفطار.'],
          conditions: d.conditions,
          generatedAt: now,
        },
      });
    }

    store.addPrediction({
      id: randomUUID(),
      userId: patientId,
      predictedFor: now.slice(0, 10),
      phase: 'baseline_gemini',
      trainingDaysCount: d.initialReading ? 1 : 0,
      overallRiskScore: riskScore,
      healthScore: Math.round((1 - riskScore) * 100),
      metricScores: {},
      geminiNarrative: `Hospital intake completed for ${profile.name} (${profile.conditions.join(', ') || 'general monitoring'}).`,
      geminiNarrativeAr: `اكتمل تسجيل الدخول السريري للمريض ${profile.nameAr || profile.name}.`,
      recommendedActions: ['Continue scheduled vitals & check-in monitoring.'],
      recommendedActionsAr: ['الاستمرار في تسجيل القياسات الحيوية المجدولة وفحوصات الاطمئنان.'],
      createdAt: now,
    });
  });

  emitPatientUpdated?.(patientId, 'patient_intake');
  res.status(201).json({ patient: buildSummary(hospitalId, profile) });
});

router.get('/:hospitalId/patients/:patientId', (req, res) => {
  const { hospitalId, patientId } = req.params;
  const access = verifyPatientAccess(hospitalId, patientId);
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }

  const store = getStore();
  const summary = buildSummary(hospitalId, access.profile);
  const readings = store.listReadings(patientId);
  const sleepSessions = store.listSleepSessions(patientId);
  const foodLogs = store.listFoodLogs(patientId);
  const alerts = store.listAlerts(patientId);
  const notes = store.listPhysicianNotes(hospitalId, patientId);
  res.json({ patient: summary, readings, sleepSessions, foodLogs, alerts, notes });
});

const HospitalPatientPatchSchema = z.object({
  ...SharedPatientProfilePatchShape,
  ramadanMode: z.boolean().optional(),
});

router.patch(
  '/:hospitalId/patients/:patientId',
  requirePatientPatchPermission,
  (req, res) => {
  const { hospitalId, patientId } = req.params;
  if (!req.auth?.hospitalId || req.auth.hospitalId !== hospitalId) {
    res.status(403).json({ error: 'Forbidden: cross-hospital access denied' });
    return;
  }

  const access = verifyPatientAccess(hospitalId, patientId);
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }

  const parsed = HospitalPatientPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const store = getStore();
  const existing = store.getProfileWithAuth(patientId);
  if (!existing) {
    res.status(404).json({ error: 'Patient not found' });
    return;
  }

  const patched = buildPatchedPatientProfile(store, existing, parsed.data);
  if (!patched.ok) {
    res.status(patched.status).json({ error: patched.error });
    return;
  }

  const updatedProfile = store.runInTransaction(() => {
    const savedProfile = store.saveProfile(patched.profile, {
      passwordHash: existing.passwordHash,
      fallbackWhatsappToPhone: false,
    });

    if (parsed.data.ramadanMode !== undefined) {
      const existingRamadan = store.getRamadanSettings(patientId);
      store.saveRamadanSettings({
        userId: patientId,
        enabled: parsed.data.ramadanMode,
        suhoorTime: existingRamadan?.suhoorTime ?? '04:30',
        iftarTime: existingRamadan?.iftarTime ?? '18:30',
        hydrationReminderEnabled: existingRamadan?.hydrationReminderEnabled ?? true,
        medicationRemindersAdjusted: existingRamadan?.medicationRemindersAdjusted ?? true,
        fastingRecommendation: existingRamadan?.fastingRecommendation,
      });

      const features = store.getOrInitFeatures(patientId);
      store.saveFeatureToggles({
        ...features,
        ramadanMode: parsed.data.ramadanMode,
      });
    }

    return savedProfile;
  });

  emitPatientUpdated?.(patientId, 'profile');
  res.json({
    patient: buildSummary(hospitalId, updatedProfile),
    profile: updatedProfile,
  });
});

router.delete(
  '/:hospitalId/patients/:patientId/link',
  requireStaffPermission('edit_patient_basic'),
  (req, res) => {
    const { hospitalId, patientId } = req.params;
    const store = getStore();
    const actor = store.getStaffById(req.auth!.sub);
    if (!actor || (actor.role !== 'hospital_admin' && actor.role !== 'super_admin')) {
      res.status(403).json({
        error: 'Only hospital admins can remove a patient from the care panel',
      });
      return;
    }

    const link = store.getHospitalLink(hospitalId, patientId);
    if (!link || link.active === false) {
      res.status(404).json({ error: 'Patient is not linked to this hospital' });
      return;
    }

    store.linkHospitalPatient({ ...link, active: false });
    emitPatientUpdated?.(patientId, 'unlinked');
    res.json({ ok: true, patientId });
  }
);

router.post(
  '/:hospitalId/patients/:patientId/contacts',
  requireStaffPermission('edit_patient_basic'),
  (req, res) => {
  const { hospitalId, patientId } = req.params;
  const access = verifyPatientAccess(hospitalId, patientId);
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }

  const parsed = IntakeContactSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const phone = parsed.data.phone
    ? normalizePhoneE164(parsed.data.phone) || parsed.data.phone.trim()
    : undefined;
  const whatsapp = parsed.data.whatsapp
    ? normalizePhoneE164(parsed.data.whatsapp) || parsed.data.whatsapp.trim()
    : phone;
  const contact: EmergencyContact = {
    id: parsed.data.id || randomUUID(),
    name: parsed.data.name.trim(),
    relation: parsed.data.relation.trim(),
    phone,
    whatsapp,
    email: parsed.data.email?.trim().toLowerCase() || undefined,
    notifyOn: parsed.data.notifyOn,
  };

  const updatedContacts = [...access.profile.emergencyContacts, contact];
  getStore().saveProfile({ ...access.profile, emergencyContacts: updatedContacts });
  emitPatientUpdated?.(patientId, 'contacts');

  res.status(201).json({ contact, emergencyContacts: updatedContacts });
});

const PingFamilySchema = z.object({
  message: z.string().min(1).optional(),
  contactId: z.string().optional(),
  alertId: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().trim().min(1).optional()
  ),
  markManualDispatched: z.boolean().optional(),
  level: z.enum(['info', 'warning', 'high', 'critical', 'emergency']).optional(),
});

router.post(
  '/:hospitalId/patients/:patientId/ping-family',
  requireStaffPermission('manage_alerts'),
  async (req, res) => {
  const { hospitalId, patientId } = req.params;
  const access = verifyPatientAccess(hospitalId, patientId);
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }

  const parsed = PingFamilySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const store = getStore();
  const staff = store.getStaffById(req.auth!.sub);
  const staffName = staff?.name || req.auth!.email;

  const outcome = await notifyFamilyForPatient({
    store,
    hospitalId,
    patientId,
    profile: access.profile,
    actorName: staffName,
    alertId: parsed.data.alertId,
    contactId: parsed.data.contactId,
    message: parsed.data.message,
    level: parsed.data.level,
    markManualDispatched: parsed.data.markManualDispatched,
  });

  if (!outcome.ok) {
    res.status(outcome.status).json({ error: outcome.error });
    return;
  }

  if (outcome.result.updatedAlert) {
    emitPatientUpdated?.(patientId, 'alert_family_notified');
  }

  res.json(outcome.result);
});

const HospitalAiChatRequestSchema = z.object({
  message: z.string().trim().min(1),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string(),
      })
    )
    .default([]),
  locale: z.enum(['en', 'ar']).default('en'),
});

router.get('/:hospitalId/ai/chat', requireHospitalStaff, (req, res) => {
  const { hospitalId } = req.params;
  if (!req.auth?.hospitalId || req.auth.hospitalId !== hospitalId) {
    res.status(403).json({ error: 'Forbidden: cross-hospital access denied' });
    return;
  }

  const sessionKey = buildHospitalGlobalSessionKey(hospitalId, req.auth.sub);
  const messages = toPersistedHospitalChatMessages(
    getStore().listChatMessages(sessionKey, 60),
    staffContextFor(req)
  );
  const payload: HospitalAiChatHistoryResponse = {
    sessionKey,
    mode: 'global',
    messages,
  };
  res.json(payload);
});

router.delete('/:hospitalId/ai/chat', requireHospitalStaff, (req, res) => {
  const { hospitalId } = req.params;
  if (!req.auth?.hospitalId || req.auth.hospitalId !== hospitalId) {
    res.status(403).json({ error: 'Forbidden: cross-hospital access denied' });
    return;
  }

  const sessionKey = buildHospitalGlobalSessionKey(hospitalId, req.auth.sub);
  getStore().clearChatSession(sessionKey);
  res.json({ cleared: true });
});

router.post('/:hospitalId/ai/chat', requireHospitalStaff, async (req, res) => {
  const { hospitalId } = req.params;
  if (!req.auth?.hospitalId || req.auth.hospitalId !== hospitalId) {
    res.status(403).json({ error: 'Forbidden: cross-hospital access denied' });
    return;
  }

  const parsed = HospitalAiChatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const sessionKey = buildHospitalGlobalSessionKey(hospitalId, req.auth.sub);
  const response = await runHospitalGlobalAiChat({
    store: getStore(),
    hospitalId,
    sessionKey,
    message: parsed.data.message,
    history: parsed.data.history,
    locale: parsed.data.locale,
    staff: staffContextFor(req),
  });

  res.json(response);
});

router.get('/:hospitalId/patients/:patientId/ai/chat', requireHospitalStaff, (req, res) => {
  const { hospitalId, patientId } = req.params;
  const access = verifyPatientAccess(hospitalId, patientId);
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }

  const sessionKey = buildHospitalPatientSessionKey(hospitalId, req.auth!.sub, patientId);
  const messages = toPersistedHospitalChatMessages(
    getStore().listChatMessages(sessionKey, 60),
    staffContextFor(req)
  );
  const payload: HospitalAiChatHistoryResponse = {
    sessionKey,
    mode: 'patient',
    patientId,
    messages,
  };
  res.json(payload);
});

router.delete('/:hospitalId/patients/:patientId/ai/chat', requireHospitalStaff, (req, res) => {
  const { hospitalId, patientId } = req.params;
  const access = verifyPatientAccess(hospitalId, patientId);
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }

  const sessionKey = buildHospitalPatientSessionKey(hospitalId, req.auth!.sub, patientId);
  getStore().clearChatSession(sessionKey);
  res.json({ cleared: true });
});

router.post('/:hospitalId/patients/:patientId/ai/chat', requireHospitalStaff, async (req, res) => {
  const { hospitalId, patientId } = req.params;
  const access = verifyPatientAccess(hospitalId, patientId);
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }

  const parsed = HospitalAiChatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const sessionKey = buildHospitalPatientSessionKey(hospitalId, req.auth!.sub, patientId);
  const response = await runHospitalPatientAiChat({
    store: getStore(),
    hospitalId,
    sessionKey,
    profile: access.profile,
    message: parsed.data.message,
    history: parsed.data.history,
    locale: parsed.data.locale,
    staff: staffContextFor(req),
  });

  res.json(response);
});

const ExecuteAiCommandSchema = z.object({
  type: z.enum([
    'open_patient_tab',
    'open_report_tab',
    'open_alerts_view',
    'select_patient_spotlight',
    'set_chart_mode',
    'acknowledge_alert',
    'notify_family',
    'add_physician_note',
    'update_patient_fields',
    'generate_report',
    'create_staff_member',
  ]),
  params: z.record(z.unknown()).default({}),
  commandId: z.string().trim().max(80).optional(),
  messageId: z.string().trim().max(120).optional(),
  mode: z.enum(['global', 'patient']).optional(),
  patientId: z.string().trim().max(120).optional(),
});

router.post(
  '/:hospitalId/ai/commands/execute',
  requireStaffPermission('run_ai_commands'),
  async (req, res) => {
    const { hospitalId } = req.params;
    const parsed = ExecuteAiCommandSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const store = getStore();
    const record = store.getStaffById(req.auth!.sub);
    if (!record) {
      res.status(403).json({ error: 'Staff account not found' });
      return;
    }

    const result = await executeHospitalCommand({
      store,
      hospitalId,
      staff: {
        id: record.id,
        name: record.name,
        role: record.role,
        permissions: record.permissions ?? [],
      },
      type: parsed.data.type,
      params: parsed.data.params,
      emitPatientUpdated,
    });

    if (result.status < 300 && parsed.data.messageId) {
      const mode =
        parsed.data.mode ??
        (parsed.data.patientId ? 'patient' : 'global');
      const patientId =
        parsed.data.patientId ||
        (typeof parsed.data.params.patientId === 'string'
          ? parsed.data.params.patientId
          : undefined);
      const sessionKey =
        mode === 'patient' && patientId
          ? buildHospitalPatientSessionKey(hospitalId, req.auth!.sub, patientId)
          : buildHospitalGlobalSessionKey(hospitalId, req.auth!.sub);
      const message = store.getChatMessageBySessionAndId(
        sessionKey,
        parsed.data.messageId
      );
      if (message?.proposedCommands?.length) {
        const executedAt = new Date().toISOString();
        const nextCommands = message.proposedCommands.map((command) =>
          command.id === parsed.data.commandId || command.type === parsed.data.type
            ? {
                ...command,
                executed: true,
                executedAt,
                executionResult:
                  typeof result.body === 'object' && result.body
                    ? JSON.stringify(result.body).slice(0, 500)
                    : 'Executed',
              }
            : command
        );
        store.updateChatMessageProposedCommands(sessionKey, parsed.data.messageId, nextCommands);
      }
    }

    res.status(result.status).json(result.body);
  }
);

router.post(
  '/:hospitalId/patients/:patientId/report',
  requireStaffPermission('generate_reports'),
  async (req, res) => {
  const { hospitalId, patientId } = req.params;
  const access = verifyPatientAccess(hospitalId, patientId);
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }

  const store = getStore();
  const profile = access.profile;
  const staff = store.getStaffById(req.auth!.sub);
  const scopeRaw = req.body?.scope;
  const scope: ClinicalReport['scope'] =
    scopeRaw === 'executive' || scopeRaw === 'ramadan_nutrition' ? scopeRaw : 'full';
  const locale: 'en' | 'ar' =
    req.body?.locale === 'ar' || req.body?.locale === 'en' ? req.body.locale : profile.language;
  const author = staff?.name || String(req.body?.generatedBy || req.auth!.email);

  const { report, liveAi } = await generateClinicalReport({
    store,
    hospitalId,
    patientId,
    profile,
    author,
    scope,
    locale,
  });

  res.json({ report, liveAi });
});

router.get('/:hospitalId/alerts', (req, res) => {
  const { hospitalId } = req.params;
  const store = getStore();
  const links = store.listHospitalLinksForHospital(hospitalId, true);

  const feed = [];
  for (const link of links) {
    if (!store.getOrInitFeatures(link.patientId).hospitalSharing) continue;
    const alerts = store.listAlerts(link.patientId);
    const patientName = store.getProfile(link.patientId)?.name || 'Patient';
    for (const a of alerts) {
      feed.push({ ...a, patientName });
    }
  }
  feed.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ alerts: feed });
});

router.post(
  '/alerts/:alertId/acknowledge',
  requireStaffPermission('manage_alerts'),
  (req, res) => {
  const { alertId } = req.params;
  const store = getStore();
  const existing = store.getAlertById(alertId);
  if (!existing) {
    res.status(404).json({ error: 'Alert not found' });
    return;
  }

  const staffHospitalId = req.auth!.hospitalId!;
  if (!store.isHospitalLinkedToPatient(staffHospitalId, existing.userId)) {
    res.status(403).json({ error: 'Alert does not belong to a patient linked to your hospital' });
    return;
  }

  const staff = store.getStaffById(req.auth!.sub);
  const acknowledgedBy = staff?.name || req.auth!.email;
  const updated = store.acknowledgeAlert(alertId, acknowledgedBy);
  if (updated) {
    emitPatientUpdated?.(existing.userId, 'alert_acknowledged');
  }
  res.json({ alert: updated });
});

router.post(
  '/:hospitalId/patients/:patientId/notes',
  requireStaffPermission('edit_patient_clinical'),
  (req, res) => {
  const { hospitalId, patientId } = req.params;
  const access = verifyPatientAccess(hospitalId, patientId);
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }

  const noteText = String(req.body?.note || req.body?.text || '').trim();
  if (!noteText) {
    res.status(400).json({ error: 'Note text is required' });
    return;
  }

  const store = getStore();
  const staff = store.getStaffById(req.auth!.sub);
  const authorName = staff?.name || req.auth!.email;

  const noteRecord: PhysicianNote = {
    id: randomUUID(),
    hospitalId,
    patientId,
    authorId: req.auth!.sub,
    authorName,
    note: noteText,
    source: 'clinician',
    createdAt: new Date().toISOString(),
  };

  store.addPhysicianNote(noteRecord);
  emitPatientUpdated?.(patientId, 'note');
  const uiNote = {
    id: noteRecord.id,
    author: noteRecord.authorName,
    text: noteRecord.note,
    source: noteRecord.source,
    createdAt: noteRecord.createdAt,
  };

  res.status(201).json({ ...uiNote, note: uiNote });
});

router.get('/:hospitalId/patients/:patientId/notes', (req, res) => {
  const { hospitalId, patientId } = req.params;
  const access = verifyPatientAccess(hospitalId, patientId);
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }

  const notes = getStore()
    .listPhysicianNotes(hospitalId, patientId)
    .map((n) => ({
      id: n.id,
      author: n.authorName,
      text: n.note,
      ...(n.source ? { source: n.source } : {}),
      ...(n.category ? { category: n.category } : {}),
      createdAt: n.createdAt,
    }));

  res.json({ notes });
});

  return router;
}

export const hospitalRouter = createHospitalRouter();
