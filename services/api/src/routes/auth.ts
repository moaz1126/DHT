import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type {
  EmergencyContact,
  Hospital,
  UserProfile,
} from '@dht/types';
import { env } from '../config/env';
import type { EmitPatientUpdatedFn } from '../index';
import {
  optionalAuth,
  requireAuth,
  requirePatientOrLinkedDoctor,
} from '../middleware/auth';
import { hashPassword, signAuthToken, verifyPassword } from '../services/authService';
import { isHospitalStaffRole } from '../services/permissions';
import { normalizePhoneE164 } from '../services/notifications';
import {
  ActivityLevelPatchSchema,
  buildPatchedPatientProfile,
  ChangePasswordSchema,
  MedicationSchema,
  NationalIdPatchSchema,
  NationalIdTypePatchSchema,
  PatientSelfProfilePatchSchema,
  resolveNationalIdFields,
} from '../services/profileHelpers';
import { getStore, toStaffSession, type StaffAccountRecord } from '../store/sqliteStore';

export function createAuthRouter(emitPatientUpdated?: EmitPatientUpdatedFn): Router {
  const router = Router();
  const demoPatientIdSchema = z.enum([
    'p-101',
    'p-102',
    'p-103',
    'p-104',
    'p-105',
    'p-106',
  ]);

router.post('/refresh', requireAuth, (req, res) => {
  if (req.auth?.role !== 'patient') {
    res.status(403).json({ error: 'Patient authentication is required' });
    return;
  }
  const profile = getStore().getProfile(req.auth.sub);
  if (!profile) {
    res.status(401).json({ error: 'Patient account is unavailable' });
    return;
  }
  const token = signAuthToken({
    sub: profile.id,
    role: 'patient',
    email: profile.email,
  });
  res.json({ token });
});

function signStaffToken(record: StaffAccountRecord): string {
  const staff = toStaffSession(record);
  return signAuthToken({
    sub: staff.id,
    role: staff.role,
    hospitalId: staff.hospitalId,
    email: staff.email,
    permissions: staff.permissions,
  });
}

const StaffLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post('/staff/login', (req, res) => {
  const parsed = StaffLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const store = getStore();
  const account = store.getStaffByEmail(parsed.data.email);
  if (!account || !verifyPassword(parsed.data.password, account.passwordHash)) {
    res.status(401).json({ error: 'Invalid hospital credentials' });
    return;
  }

  if (account.active === false) {
    res.status(403).json({ error: 'This staff account has been deactivated' });
    return;
  }

  const staff = toStaffSession(account);
  const token = signStaffToken(account);

  res.json({ staff, token });
});

router.post('/staff/demo-login', (req, res) => {
  if (!env.enableDemoAuth) {
    res.status(403).json({ error: 'Demo authentication is disabled in this environment' });
    return;
  }

  const store = getStore();
  const requestedEmail = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
  const requestedStaffId = typeof req.body?.staffId === 'string' ? req.body.staffId.trim() : '';

  let account: StaffAccountRecord | undefined;
  if (requestedStaffId) {
    account = store.getStaffById(requestedStaffId);
  } else if (requestedEmail) {
    account = store.getStaffByEmail(requestedEmail);
  } else {
    account =
      store.getStaffByEmail('director@example.invalid') ||
      store.getStaffByEmail('physician1@example.invalid') ||
      store.listStaffAccounts()[0];
  }

  if (!account) {
    res.status(404).json({ error: 'Demo staff account not found' });
    return;
  }

  if (account.active === false) {
    res.status(403).json({ error: 'This staff account has been deactivated' });
    return;
  }

  const staff = toStaffSession(account);
  const token = signStaffToken(account);

  res.json({ staff, token });
});

const StaffProfilePatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  title: z.string().trim().min(1).max(120).optional(),
  department: z.string().trim().min(1).max(120).optional(),
  email: z
    .string()
    .trim()
    .email()
    .transform((v) => v.toLowerCase())
    .optional(),
});

router.get('/staff/me', requireAuth, (req, res) => {
  if (!isHospitalStaffRole(req.auth?.role)) {
    res.status(403).json({ error: 'Hospital staff credentials required' });
    return;
  }

  const record = getStore().getStaffById(req.auth.sub);
  if (!record) {
    res.status(404).json({ error: 'Staff account not found' });
    return;
  }

  res.json({ staff: toStaffSession(record) });
});

router.patch('/staff/me', requireAuth, (req, res) => {
  if (!isHospitalStaffRole(req.auth?.role)) {
    res.status(403).json({ error: 'Hospital staff credentials required' });
    return;
  }

  const parsed = StaffProfilePatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const store = getStore();
  const existing = store.getStaffById(req.auth.sub);
  if (!existing) {
    res.status(404).json({ error: 'Staff account not found' });
    return;
  }

  if (parsed.data.email && parsed.data.email !== existing.email.toLowerCase()) {
    const conflict = store.getStaffByEmail(parsed.data.email);
    if (conflict && conflict.id !== existing.id) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }
  }

  const updated = store.updateStaffAccount(existing.id, parsed.data);
  if (!updated) {
    res.status(404).json({ error: 'Staff account not found' });
    return;
  }

  const staff = toStaffSession(updated);
  const token = signStaffToken(updated);

  res.json({ staff, token });
});

router.post('/staff/change-password', requireAuth, (req, res) => {
  if (!isHospitalStaffRole(req.auth?.role)) {
    res.status(403).json({ error: 'Hospital staff credentials required' });
    return;
  }

  const parsed = ChangePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const store = getStore();
  const record = store.getStaffById(req.auth.sub);
  if (!record) {
    res.status(404).json({ error: 'Staff account not found' });
    return;
  }

  if (!verifyPassword(parsed.data.currentPassword, record.passwordHash)) {
    res.status(401).json({ error: 'Current password is incorrect' });
    return;
  }

  store.updateStaffPassword(record.id, hashPassword(parsed.data.newPassword));
  res.json({ updated: true });
});

const EmergencyContactSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1),
  relation: z.string().min(1),
  phone: z.string().trim().min(6).optional(),
  whatsapp: z.string().trim().min(6).optional(),
  email: z.string().trim().email().optional(),
  notifyOn: z
    .array(z.enum(['info', 'warning', 'high', 'critical', 'emergency']))
    .default(['critical', 'emergency']),
}).refine((contact) => Boolean(contact.phone || contact.whatsapp || contact.email), {
  message: 'A phone number, WhatsApp number, or email is required',
});

function normalizeContact(input: z.infer<typeof EmergencyContactSchema>): EmergencyContact {
  const normalizedPhone = input.phone
    ? normalizePhoneE164(input.phone) || input.phone.trim()
    : undefined;
  const normalizedWa = input.whatsapp
    ? normalizePhoneE164(input.whatsapp) || input.whatsapp.trim()
    : normalizedPhone;
  return {
    id: input.id || randomUUID(),
    name: input.name.trim(),
    relation: input.relation.trim(),
    phone: normalizedPhone,
    whatsapp: normalizedWa,
    email: input.email?.trim().toLowerCase() || undefined,
    notifyOn: input.notifyOn,
  };
}

const PatientRegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  name: z.string().min(1),
  nameAr: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  whatsapp: z.string().nullable().optional(),
  nationalId: NationalIdPatchSchema,
  idType: NationalIdTypePatchSchema,
  gender: z.preprocess(
    (val) => (val === '' ? null : val),
    z.enum(['male', 'female']).nullable().optional()
  ),
  dateOfBirth: z.string().nullable().optional(),
  bloodType: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  timezone: z.string().optional(),
  timezoneOffsetMinutes: z.number().int().min(-720).max(840).optional(),
  age: z.number().int().min(1).max(129).default(35),
  weight: z.number().positive().default(75),
  height: z.number().positive().default(170),
  activityLevel: ActivityLevelPatchSchema,
  conditions: z.array(z.enum(['hypertension', 'diabetes', 'heart_disease'])).default([]),
  diabetesType: z.preprocess(
    (val) => (val === '' ? null : val),
    z.enum(['type_1', 'type_2', 'gestational', 'prediabetes']).nullable().optional()
  ),
  allergies: z
    .array(z.string())
    .default([])
    .transform((arr) => arr.map((s) => s.trim()).filter(Boolean)),
  insuranceProvider: z.string().nullable().optional(),
  language: z.enum(['en', 'ar']).default('en'),
  medications: z.array(MedicationSchema).default([]),
  emergencyContacts: z.array(EmergencyContactSchema).default([]),
  pairCode: z.string().optional(),
  hospitalId: z.string().optional(),
});

router.post('/patient/register', (req, res) => {
  const parsed = PatientRegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const store = getStore();
  const d = parsed.data;
  const email = d.email.trim().toLowerCase();

  if (store.getProfileByEmail(email)) {
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  const normalizedPhone = d.phone?.trim()
    ? normalizePhoneE164(d.phone) || d.phone.trim()
    : undefined;
  const normalizedWa = d.whatsapp?.trim()
    ? normalizePhoneE164(d.whatsapp) || d.whatsapp.trim()
    : normalizedPhone;

  if (normalizedPhone && store.getProfileByPhone(normalizedPhone)) {
    res.status(409).json({ error: 'An account with this phone number already exists' });
    return;
  }

  const nationalIdRes = resolveNationalIdFields({
    incomingNationalId: d.nationalId,
    incomingIdType: d.idType,
  });
  if (!nationalIdRes.ok) {
    res.status(400).json({ error: nationalIdRes.error });
    return;
  }

  let targetHospitalId: string | undefined;
  if (d.pairCode && d.pairCode.trim()) {
    const hospital = store.getHospitalByPairCode(d.pairCode);
    if (!hospital) {
      res.status(400).json({ error: 'Invalid hospital pair code' });
      return;
    }
    targetHospitalId = hospital.id;
  } else if (d.hospitalId && d.hospitalId.trim()) {
    const hospital = store.getHospital(d.hospitalId.trim());
    if (!hospital) {
      res.status(400).json({ error: 'Specified hospital does not exist' });
      return;
    }
    targetHospitalId = hospital.id;
  }

  const userId = randomUUID();
  const now = new Date().toISOString();
  const passwordHash = hashPassword(d.password);

  const profile: UserProfile = {
    id: userId,
    email,
    role: 'patient', // Strictly enforce patient role on self-registration
    name: d.name.trim(),
    nameAr: d.nameAr?.trim() || undefined,
    phone: normalizedPhone,
    whatsapp: normalizedWa,
    mrn: `MRN-${new Date().getFullYear()}-${userId.slice(0, 4).toUpperCase()}`,
    nationalId: nationalIdRes.nationalId,
    idType: nationalIdRes.idType,
    gender: d.gender ?? undefined,
    dateOfBirth: d.dateOfBirth?.trim() || undefined,
    bloodType: d.bloodType?.trim() || undefined,
    city: d.city?.trim() || undefined,
    timezone: d.timezone || 'Asia/Riyadh',
    timezoneOffsetMinutes: d.timezoneOffsetMinutes ?? 180,
    age: d.age,
    weight: d.weight,
    height: d.height,
    activityLevel: d.activityLevel ?? undefined,
    conditions: d.conditions,
    diabetesType: d.diabetesType ?? undefined,
    allergies: d.allergies,
    insuranceProvider: d.insuranceProvider?.trim() || undefined,
    language: d.language,
    medications: d.medications.map((m) => ({ ...m, id: m.id || randomUUID() })),
    emergencyContacts: d.emergencyContacts.map(normalizeContact),
    onboardingCompleted: true,
    createdAt: now,
  };

  store.runInTransaction(() => {
    store.saveProfile(profile, passwordHash);
    store.getOrInitFeatures(userId);
    const checkInConfig = store.getOrInitCheckInConfig(userId);
    if (d.timezone || d.timezoneOffsetMinutes !== undefined) {
      store.saveCheckInConfig({
        ...checkInConfig,
        timezone: d.timezone || checkInConfig.timezone,
        timezoneOffsetMinutes:
          d.timezoneOffsetMinutes !== undefined
            ? d.timezoneOffsetMinutes
            : checkInConfig.timezoneOffsetMinutes,
      });
    }
    if (targetHospitalId) {
      store.linkHospitalPatient({
        hospitalId: targetHospitalId,
        patientId: userId,
        assignedAt: now,
        active: true,
      });
    }
  });

  if (targetHospitalId) {
    emitPatientUpdated?.(userId, 'profile');
  }

  const token = signAuthToken({
    sub: profile.id,
    role: 'patient',
    email: profile.email,
  });

  res.status(201).json({
    profile,
    token,
    ...(targetHospitalId ? { linkedHospitalId: targetHospitalId } : {}),
  });
});

const PatientLoginSchema = z.object({
  identifier: z.string().optional(),
  email: z.string().optional(),
  phone: z.string().optional(),
  password: z.string().min(1),
});

router.post('/patient/login', (req, res) => {
  const parsed = PatientLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const rawIdentifier = (
    parsed.data.identifier ||
    parsed.data.email ||
    parsed.data.phone ||
    ''
  ).trim();
  if (!rawIdentifier) {
    res.status(400).json({ error: 'Email or phone number is required' });
    return;
  }

  const store = getStore();
  const record = rawIdentifier.includes('@')
    ? store.getProfileByEmail(rawIdentifier)
    : store.getProfileByPhone(rawIdentifier);

  if (
    !record ||
    record.profile.role !== 'patient' ||
    !record.passwordHash ||
    !verifyPassword(parsed.data.password, record.passwordHash)
  ) {
    res.status(401).json({ error: 'Invalid patient credentials' });
    return;
  }

  const token = signAuthToken({
    sub: record.profile.id,
    role: record.profile.role,
    email: record.profile.email,
  });

  res.json({ profile: record.profile, token });
});

router.post('/patient/demo-login', (req, res) => {
  if (!env.enableDemoAuth) {
    res.status(403).json({ error: 'Demo authentication is disabled in this environment' });
    return;
  }

  const parsedPatientId = demoPatientIdSchema.safeParse(req.body?.patientId ?? 'p-101');
  if (!parsedPatientId.success) {
    res.status(400).json({ error: 'Unknown demo patient' });
    return;
  }

  const record = getStore().getProfileWithAuth(parsedPatientId.data);
  if (!record || record.profile.role !== 'patient' || !record.passwordHash) {
    res.status(404).json({ error: 'Demo patient account not found' });
    return;
  }

  const token = signAuthToken({
    sub: record.profile.id,
    role: record.profile.role,
    email: record.profile.email,
  });
  res.json({ profile: record.profile, token });
});

const ProfileSchema = z.object({
  id: z.string().optional(),
  email: z.string().email(),
  password: z.string().min(8).optional(),
  role: z.enum(['patient', 'physician', 'hospital_admin', 'health_authority']).optional(),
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
  allergies: z.array(z.string()).optional(),
  insuranceProvider: z.string().optional(),
  language: z.enum(['en', 'ar']).default('en'),
  pairCode: z.string().optional(),
  medications: z.array(MedicationSchema).default([]),
  emergencyContacts: z.array(EmergencyContactSchema).default([]),
});

router.post('/profile', optionalAuth, (req, res) => {
  const parsed = ProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const d = parsed.data;
  if (d.role && d.role !== 'patient') {
    res.status(403).json({ error: 'Role escalation is not permitted on profile endpoint' });
    return;
  }

  const store = getStore();
  const normalizedEmail = d.email.trim().toLowerCase();
  const targetUserId = d.id?.trim() || (req.auth?.role === 'patient' ? req.auth.sub : randomUUID());
  const existingById = store.getProfile(targetUserId);
  const existingByEmail = store.getProfileByEmail(normalizedEmail);

  if (existingByEmail && existingByEmail.profile.id !== targetUserId) {
    res.status(409).json({ error: 'Email is already associated with another profile' });
    return;
  }

  if (!req.auth) {
    if (existingById) {
      res.status(409).json({ error: 'Profile already exists; authenticate to update it' });
      return;
    }
  } else if (req.auth.role === 'patient') {
    if (req.auth.sub !== targetUserId) {
      res.status(403).json({ error: 'Cannot create or modify another patient profile' });
      return;
    }
  } else if (req.auth.role === 'physician' || req.auth.role === 'hospital_admin') {
    if (
      existingById &&
      (!req.auth.hospitalId || !store.isHospitalLinkedToPatient(req.auth.hospitalId, targetUserId))
    ) {
      res.status(403).json({ error: 'Patient is not actively linked to your hospital' });
      return;
    }
  } else {
    res.status(403).json({ error: 'Insufficient permissions' });
    return;
  }

  let pairHospitalId: string | undefined;
  if (d.pairCode && d.pairCode.trim()) {
    const hospital = store.getHospitalByPairCode(d.pairCode);
    if (!hospital) {
      res.status(400).json({ error: 'Invalid hospital pair code' });
      return;
    }
    pairHospitalId = hospital.id;
  }

  const normalizedPhone = d.phone?.trim()
    ? normalizePhoneE164(d.phone) || d.phone.trim()
    : undefined;
  const normalizedWa = d.whatsapp?.trim()
    ? normalizePhoneE164(d.whatsapp) || d.whatsapp.trim()
    : normalizedPhone;

  const nationalIdRes = resolveNationalIdFields({
    incomingNationalId: d.nationalId,
    incomingIdType: d.idType,
    existingNationalId: existingById?.nationalId,
    existingIdType: existingById?.idType,
  });
  if (!nationalIdRes.ok) {
    res.status(400).json({ error: nationalIdRes.error });
    return;
  }

  const now = new Date().toISOString();
  const profile: UserProfile = {
    id: targetUserId,
    email: normalizedEmail,
    role: 'patient',
    name: d.name.trim(),
    nameAr: d.nameAr,
    phone: normalizedPhone,
    whatsapp: normalizedWa,
    mrn:
      d.mrn ||
      existingById?.mrn ||
      `MRN-${new Date().getFullYear()}-${targetUserId.slice(0, 4).toUpperCase()}`,
    nationalId: nationalIdRes.nationalId,
    idType: nationalIdRes.idType,
    gender: d.gender,
    dateOfBirth: d.dateOfBirth,
    bloodType: d.bloodType,
    city: d.city,
    timezone: d.timezone ?? existingById?.timezone ?? 'Asia/Riyadh',
    timezoneOffsetMinutes:
      d.timezoneOffsetMinutes ?? existingById?.timezoneOffsetMinutes ?? 180,
    age: d.age,
    weight: d.weight,
    height: d.height,
    activityLevel:
      d.activityLevel === null ? undefined : (d.activityLevel ?? existingById?.activityLevel),
    conditions: d.conditions,
    diabetesType: d.diabetesType,
    allergies: d.allergies ?? existingById?.allergies ?? [],
    insuranceProvider: d.insuranceProvider,
    language: d.language,
    medications: d.medications.map((m) => ({ ...m, id: m.id || randomUUID() })),
    emergencyContacts: d.emergencyContacts.map(normalizeContact),
    onboardingCompleted: true,
    createdAt: existingById?.createdAt || now,
  };

  const passwordHash = d.password ? hashPassword(d.password) : undefined;
  const saved = store.runInTransaction(() => {
    const p = store.saveProfile(profile, passwordHash);
    store.getOrInitFeatures(targetUserId);
    store.getOrInitCheckInConfig(targetUserId);
    if (pairHospitalId) {
      store.linkHospitalPatient({
        hospitalId: pairHospitalId,
        patientId: targetUserId,
        assignedAt: now,
        active: true,
      });
    }
    return p;
  });

  const shouldIssueToken = !req.auth || req.auth.sub === saved.id;
  const token = shouldIssueToken
    ? signAuthToken({ sub: saved.id, role: saved.role, email: saved.email })
    : undefined;

  emitPatientUpdated?.(saved.id, 'profile');

  res.status(existingById ? 200 : 201).json({
    profile: saved,
    ...(token ? { token } : {}),
  });
});

router.get('/profile/:userId', requireAuth, requirePatientOrLinkedDoctor, (req, res) => {
  const profile = getStore().getProfile(req.params.userId);
  if (!profile) {
    res.status(404).json({ error: 'Profile not found' });
    return;
  }
  res.json({ profile });
});

router.patch('/profile/:userId', requireAuth, (req, res) => {
  const { userId } = req.params;
  if (req.auth?.role !== 'patient' || req.auth.sub !== userId) {
    res.status(403).json({ error: 'Forbidden: only the patient may edit their own profile' });
    return;
  }

  const parsed = PatientSelfProfilePatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const store = getStore();
  const existing = store.getProfileWithAuth(userId);
  if (!existing) {
    res.status(404).json({ error: 'Profile not found' });
    return;
  }

  const patched = buildPatchedPatientProfile(store, existing, parsed.data);
  if (!patched.ok) {
    res.status(patched.status).json({ error: patched.error });
    return;
  }

  const saved = store.runInTransaction(() => {
    const updatedProfile = store.saveProfile(patched.profile, {
      passwordHash: existing.passwordHash,
      fallbackWhatsappToPhone: false,
    });
    if (
      parsed.data.timezone !== undefined ||
      parsed.data.timezoneOffsetMinutes !== undefined
    ) {
      const checkInConfig = store.getOrInitCheckInConfig(userId);
      store.saveCheckInConfig({
        ...checkInConfig,
        timezone: updatedProfile.timezone ?? checkInConfig.timezone,
        timezoneOffsetMinutes:
          updatedProfile.timezoneOffsetMinutes ?? checkInConfig.timezoneOffsetMinutes,
      });
    }
    return updatedProfile;
  });

  emitPatientUpdated?.(userId, 'profile');
  res.json({ profile: saved });
});

router.post('/patient/change-password', requireAuth, (req, res) => {
  if (req.auth?.role !== 'patient') {
    res.status(403).json({ error: 'Patient credentials required' });
    return;
  }

  const parsed = ChangePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const store = getStore();
  const existing = store.getProfileWithAuth(req.auth.sub);
  if (!existing) {
    res.status(404).json({ error: 'Profile not found' });
    return;
  }

  if (
    existing.passwordHash &&
    !verifyPassword(parsed.data.currentPassword, existing.passwordHash)
  ) {
    res.status(401).json({ error: 'Current password is incorrect' });
    return;
  }

  store.updateProfilePassword(existing.profile.id, hashPassword(parsed.data.newPassword));
  res.json({ updated: true });
});

router.post(
  '/profile/:userId/contacts',
  requireAuth,
  requirePatientOrLinkedDoctor,
  (req, res) => {
    const parsed = EmergencyContactSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const store = getStore();
    const profile = store.getProfile(req.params.userId);
    if (!profile) {
      res.status(404).json({ error: 'Profile not found' });
      return;
    }

    const contact = normalizeContact(parsed.data);
    const updatedContacts = [...profile.emergencyContacts, contact];
    store.saveProfile({ ...profile, emergencyContacts: updatedContacts });
    emitPatientUpdated?.(req.params.userId, 'contacts');

    res.status(201).json({ contact, emergencyContacts: updatedContacts });
  }
);

router.delete(
  '/profile/:userId/contacts/:contactId',
  requireAuth,
  requirePatientOrLinkedDoctor,
  (req, res) => {
    const store = getStore();
    const profile = store.getProfile(req.params.userId);
    if (!profile) {
      res.status(404).json({ error: 'Profile not found' });
      return;
    }

    const beforeLen = profile.emergencyContacts.length;
    const updatedContacts = profile.emergencyContacts.filter(
      (c) => c.id !== req.params.contactId
    );
    if (updatedContacts.length === beforeLen) {
      res.status(404).json({ error: 'Emergency contact not found' });
      return;
    }

    store.saveProfile({ ...profile, emergencyContacts: updatedContacts });
    emitPatientUpdated?.(req.params.userId, 'contacts');
    res.json({ removed: true, emergencyContacts: updatedContacts });
  }
);

const HospitalSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1),
  nameAr: z.string().optional(),
  type: z.enum(['hospital', 'clinic', 'health_authority']).default('hospital'),
  country: z.string().min(1),
  city: z.string().min(1),
  contactEmail: z.string().email(),
  contactWhatsapp: z.string().optional(),
  pairCode: z.string().optional(),
});

router.post('/hospitals', requireAuth, (req, res) => {
  if (req.auth?.role !== 'hospital_admin' && req.auth?.role !== 'health_authority') {
    res.status(403).json({ error: 'Only hospital administrators may register hospitals' });
    return;
  }

  const parsed = HospitalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const hospitalId = parsed.data.id || randomUUID();
  const hospital: Hospital & { pairCode?: string } = {
    ...parsed.data,
    id: hospitalId,
    contactWhatsapp: parsed.data.contactWhatsapp
      ? normalizePhoneE164(parsed.data.contactWhatsapp) || parsed.data.contactWhatsapp
      : undefined,
    pairCode: parsed.data.pairCode?.trim().toUpperCase(),
  };

  const saved = getStore().saveHospital(hospital);
  res.status(201).json({ hospital: saved });
});

router.post('/hospitals/:hospitalId/link/:patientId', requireAuth, (req, res) => {
  const { hospitalId, patientId } = req.params;
  const auth = req.auth!;

  const isPatientSelf = auth.sub === patientId;
  const isTargetHospitalStaff =
    (auth.role === 'physician' || auth.role === 'hospital_admin') &&
    auth.hospitalId === hospitalId;

  if (!isPatientSelf && !isTargetHospitalStaff) {
    res.status(403).json({ error: 'Forbidden: cannot link patient to this hospital' });
    return;
  }

  const store = getStore();
  if (!store.getHospital(hospitalId) || !store.getProfile(patientId)) {
    res.status(404).json({ error: 'Hospital or patient not found' });
    return;
  }

  const existing = store.getHospitalLink(hospitalId, patientId);
  store.linkHospitalPatient({
    hospitalId,
    patientId,
    physicianId: isTargetHospitalStaff ? auth.sub : existing?.physicianId,
    assignedAt: existing?.assignedAt || new Date().toISOString(),
    active: true,
  });

  emitPatientUpdated?.(patientId, 'hospital_linked');
  res.status(201).json({ linked: true, hospitalId, patientId });
});

  return router;
}

export const authRouter = createAuthRouter();
