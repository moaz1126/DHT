import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { ActivityLevel, HealthReading, NationalIdType, UserProfile } from '@dht/types';
import { normalizePhoneE164 } from './notifications';
import type { ProfileAuthRecord, SqliteStore } from '../store/sqliteStore';

export const ActivityLevelPatchSchema = z.preprocess(
  (val) => (val === '' ? null : val),
  z.enum(['low', 'moderate', 'high']).nullable().optional()
);

export const NationalIdPatchSchema = z.string().trim().max(24).nullable().optional();

export const NationalIdTypePatchSchema = z.preprocess(
  (val) => (val === '' ? null : val),
  z.enum(['national_id', 'iqama']).nullable().optional()
);

export const MedicationSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1),
  dosage: z.string().trim().min(1),
  frequency: z.enum(['once_daily', 'twice_daily', 'three_times_daily', 'as_needed']),
  timings: z.array(z.string()).default([]),
});

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

export const SharedPatientProfilePatchShape = {
  name: z.string().trim().min(1).max(120).optional(),
  nameAr: z.string().trim().max(120).nullable().optional(),
  phone: z.string().trim().max(32).nullable().optional(),
  whatsapp: z.string().trim().max(32).nullable().optional(),
  nationalId: NationalIdPatchSchema,
  idType: NationalIdTypePatchSchema,
  age: z.number().int().min(1).max(120).optional(),
  weight: z.number().positive().max(500).optional(),
  height: z.number().min(30).max(280).optional(),
  activityLevel: ActivityLevelPatchSchema,
  gender: z.preprocess(
    (val) => (val === '' ? null : val),
    z.enum(['male', 'female']).nullable().optional()
  ),
  dateOfBirth: z.string().trim().max(32).nullable().optional(),
  bloodType: z.string().trim().max(16).nullable().optional(),
  city: z.string().trim().max(100).nullable().optional(),
  conditions: z.array(z.enum(['hypertension', 'diabetes', 'heart_disease'])).optional(),
  diabetesType: z.preprocess(
    (val) => (val === '' ? null : val),
    z.enum(['type_1', 'type_2', 'gestational', 'prediabetes']).nullable().optional()
  ),
  allergies: z
    .array(z.string().trim().max(120))
    .transform((arr) => arr.map((s) => s.trim()).filter(Boolean))
    .optional(),
  insuranceProvider: z.string().trim().max(120).nullable().optional(),
  medications: z.array(MedicationSchema).optional(),
};

export const PatientSelfProfilePatchSchema = z.object({
  ...SharedPatientProfilePatchShape,
  timezone: z.string().trim().min(1).max(100).optional(),
  timezoneOffsetMinutes: z.number().int().min(-720).max(840).optional(),
  language: z.enum(['en', 'ar']).optional(),
});

export type PatientPatchInput = z.infer<typeof PatientSelfProfilePatchSchema>;

/**
 * Resolves an optional string field from a PATCH payload: `undefined` preserves
 * the existing value, while `null` or empty string clears it to `undefined`.
 */
export function resolveOptionalStringField(
  incoming: string | null | undefined,
  existing: string | undefined
): string | undefined {
  if (incoming === undefined) return existing;
  if (incoming === null) return undefined;
  const trimmed = incoming.trim();
  return trimmed || undefined;
}

/**
 * Normalizes an optional phone/WhatsApp PATCH field with E.164 normalization,
 * allowing `null` or empty string to clear the field cleanly.
 */
export function resolveOptionalPhoneField(
  incoming: string | null | undefined,
  existing: string | undefined
): { ok: true; value: string | undefined } | { ok: false; error: string } {
  if (incoming === undefined) return { ok: true, value: existing };
  if (incoming === null) return { ok: true, value: undefined };
  const trimmed = incoming.trim();
  if (!trimmed) return { ok: true, value: undefined };
  const normalized = normalizePhoneE164(trimmed);
  if (!normalized) {
    return { ok: false, error: 'Invalid phone number format' };
  }
  return { ok: true, value: normalized };
}

/**
 * Infers National ID vs Iqama from the Saudi ID prefix (`1...` -> `national_id`,
 * `2...` -> `iqama`) when `idType` is not explicitly provided.
 */
export function inferNationalIdType(nationalId?: string): NationalIdType | undefined {
  if (!nationalId) return undefined;
  if (nationalId.startsWith('2')) return 'iqama';
  if (nationalId.startsWith('1')) return 'national_id';
  return undefined;
}

/**
 * Validates and resolves optional `nationalId` (6–24 alphanumeric chars when non-empty)
 * and `idType` across registration, intake, and profile PATCH endpoints.
 */
export function resolveNationalIdFields(params: {
  incomingNationalId: string | null | undefined;
  incomingIdType: NationalIdType | null | undefined;
  existingNationalId?: string;
  existingIdType?: NationalIdType;
}):
  | { ok: true; nationalId: string | undefined; idType: NationalIdType | undefined }
  | { ok: false; error: string } {
  const { incomingNationalId, incomingIdType, existingNationalId, existingIdType } = params;

  let nationalId: string | undefined;
  if (incomingNationalId === undefined) {
    nationalId = existingNationalId;
  } else if (incomingNationalId === null) {
    nationalId = undefined;
  } else {
    const trimmed = incomingNationalId.trim();
    if (!trimmed) {
      nationalId = undefined;
    } else if (!/^[A-Za-z0-9]{6,24}$/.test(trimmed)) {
      return {
        ok: false,
        error: 'National ID / Iqama must be 6 to 24 alphanumeric characters',
      };
    } else {
      nationalId = trimmed;
    }
  }

  let idType: NationalIdType | undefined;
  const nationalIdCleared = incomingNationalId !== undefined && !nationalId;
  if (nationalIdCleared) {
    idType = undefined;
  } else if (incomingIdType === 'national_id' || incomingIdType === 'iqama') {
    idType = incomingIdType;
  } else if (incomingIdType === null) {
    idType = inferNationalIdType(nationalId);
  } else if (incomingNationalId !== undefined) {
    idType =
      nationalId === existingNationalId
        ? (existingIdType ?? inferNationalIdType(nationalId))
        : inferNationalIdType(nationalId);
  } else {
    idType = existingIdType;
  }

  return { ok: true, nationalId, idType };
}

/**
 * Builds an updated patient `UserProfile` from a validated PATCH payload while
 * strictly preserving immutable identity fields and checking phone uniqueness.
 */
export function buildPatchedPatientProfile(
  store: SqliteStore,
  existing: ProfileAuthRecord,
  patch: PatientPatchInput
): { ok: true; profile: UserProfile } | { ok: false; status: number; error: string } {
  const phoneRes = resolveOptionalPhoneField(patch.phone, existing.profile.phone);
  if (!phoneRes.ok) {
    return { ok: false, status: 400, error: phoneRes.error };
  }
  if (phoneRes.value && phoneRes.value !== existing.profile.phone) {
    const phoneConflict = store.getProfileByPhone(phoneRes.value);
    if (phoneConflict && phoneConflict.profile.id !== existing.profile.id) {
      return {
        ok: false,
        status: 409,
        error: 'An account with this phone number already exists',
      };
    }
  }

  const whatsappRes = resolveOptionalPhoneField(patch.whatsapp, existing.profile.whatsapp);
  if (!whatsappRes.ok) {
    return { ok: false, status: 400, error: whatsappRes.error };
  }

  const idRes = resolveNationalIdFields({
    incomingNationalId: patch.nationalId,
    incomingIdType: patch.idType,
    existingNationalId: existing.profile.nationalId,
    existingIdType: existing.profile.idType,
  });
  if (!idRes.ok) {
    return { ok: false, status: 400, error: idRes.error };
  }

  const updatedProfile: UserProfile = {
    ...existing.profile,
    id: existing.profile.id,
    email: existing.profile.email,
    role: existing.profile.role,
    mrn: existing.profile.mrn,
    nationalId: idRes.nationalId,
    idType: idRes.idType,
    emergencyContacts: existing.profile.emergencyContacts,
    onboardingCompleted: existing.profile.onboardingCompleted,
    createdAt: existing.profile.createdAt,

    name: patch.name !== undefined ? patch.name : existing.profile.name,
    nameAr: resolveOptionalStringField(patch.nameAr, existing.profile.nameAr),
    phone: phoneRes.value,
    whatsapp: whatsappRes.value,
    age: patch.age !== undefined ? patch.age : existing.profile.age,
    weight: patch.weight !== undefined ? patch.weight : existing.profile.weight,
    height: patch.height !== undefined ? patch.height : existing.profile.height,
    activityLevel:
      patch.activityLevel === null
        ? undefined
        : (patch.activityLevel ?? existing.profile.activityLevel),
    gender: patch.gender === null ? undefined : (patch.gender ?? existing.profile.gender),
    dateOfBirth: resolveOptionalStringField(patch.dateOfBirth, existing.profile.dateOfBirth),
    bloodType: resolveOptionalStringField(patch.bloodType, existing.profile.bloodType),
    city: resolveOptionalStringField(patch.city, existing.profile.city),
    timezone: patch.timezone !== undefined ? patch.timezone : existing.profile.timezone,
    timezoneOffsetMinutes:
      patch.timezoneOffsetMinutes !== undefined
        ? patch.timezoneOffsetMinutes
        : existing.profile.timezoneOffsetMinutes,
    conditions: patch.conditions !== undefined ? patch.conditions : existing.profile.conditions,
    diabetesType:
      patch.diabetesType === null
        ? undefined
        : (patch.diabetesType ?? existing.profile.diabetesType),
    allergies: patch.allergies !== undefined ? patch.allergies : existing.profile.allergies,
    insuranceProvider: resolveOptionalStringField(
      patch.insuranceProvider,
      existing.profile.insuranceProvider
    ),
    medications:
      patch.medications !== undefined
        ? patch.medications.map((m) => ({
            ...m,
            id: m.id || randomUUID(),
            name: m.name.trim(),
            dosage: m.dosage.trim(),
          }))
        : existing.profile.medications,
    language: patch.language !== undefined ? patch.language : existing.profile.language,
  };

  return { ok: true, profile: updatedProfile };
}

/**
 * Infers a movement activity tier from a reading's steps, active minutes,
 * active calories, or logged exercise sessions when no manual override is set.
 */
export function inferActivityLevelFromReading(
  reading?: HealthReading
): ActivityLevel | undefined {
  if (!reading) return undefined;
  const sessions = reading.exerciseSessions ?? [];
  const hasTelemetry =
    reading.steps !== undefined ||
    reading.activeMinutes !== undefined ||
    reading.activeCaloriesKcal !== undefined ||
    sessions.length > 0;
  if (!hasTelemetry) return undefined;

  const hasHighSession = sessions.some(
    (s) => s.intensity === 'high' || (s.intensity === undefined && s.durationMinutes >= 45)
  );
  if (
    (reading.steps ?? 0) >= 7500 ||
    (reading.activeMinutes ?? 0) >= 45 ||
    (reading.activeCaloriesKcal ?? 0) >= 400 ||
    hasHighSession
  ) {
    return 'high';
  }

  const hasModerateSession = sessions.some(
    (s) => s.intensity === 'moderate' || (s.intensity === undefined && s.durationMinutes >= 20)
  );
  if (
    (reading.steps ?? 0) >= 4000 ||
    (reading.activeMinutes ?? 0) >= 25 ||
    (reading.activeCaloriesKcal ?? 0) >= 180 ||
    hasModerateSession
  ) {
    return 'moderate';
  }

  return 'low';
}

/**
 * Resolves the effective patient activity level, prioritizing the latest reading's
 * manual/reported level, then the profile preference, then reading telemetry inference.
 */
export function resolveEffectiveActivityLevel(
  profile: Pick<UserProfile, 'activityLevel'>,
  latestReading?: HealthReading
): ActivityLevel | undefined {
  return (
    latestReading?.activityLevel ??
    profile.activityLevel ??
    inferActivityLevelFromReading(latestReading)
  );
}
