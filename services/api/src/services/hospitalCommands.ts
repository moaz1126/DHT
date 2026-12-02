import { randomBytes, randomUUID } from 'node:crypto';
import type {
  AlertLevel,
  ClinicalReport,
  HospitalAiCommandType,
  HospitalStaffSession,
  PhysicianNote,
  StaffPermission,
  UserProfile,
} from '@dht/types';
import type { SqliteStore } from '../store/sqliteStore';
import { hashPassword } from './authService';
import { generateClinicalReport } from './clinicalReport';
import { notifyFamilyForPatient } from './familyOutreach';
import { getCommandRequiredPermission, hasStaffPermission } from './permissions';
import { buildPatchedPatientProfile } from './profileHelpers';

const NAVIGATION_COMMANDS = new Set<HospitalAiCommandType>([
  'open_patient_tab',
  'open_report_tab',
  'open_alerts_view',
  'select_patient_spotlight',
  'set_chart_mode',
]);

export interface ExecuteCommandStaff {
  id: string;
  name: string;
  role: HospitalStaffSession['role'];
  permissions: StaffPermission[];
}

export interface ExecuteCommandParams {
  store: SqliteStore;
  hospitalId: string;
  staff: ExecuteCommandStaff;
  type: HospitalAiCommandType;
  params: Record<string, unknown>;
  emitPatientUpdated?: (patientId: string, kind: string) => void;
}

export interface ExecuteCommandResult {
  status: number;
  body: Record<string, unknown>;
}

function fail(status: number, error: string): ExecuteCommandResult {
  return { status, body: { error } };
}

function resolvePatient(
  store: SqliteStore,
  hospitalId: string,
  patientId: string
): { ok: true; profile: UserProfile } | { ok: false; status: number; error: string } {
  const profile = store.getProfile(patientId);
  if (!profile) return { ok: false, status: 404, error: 'Patient not found' };
  if (!store.isHospitalLinkedToPatient(hospitalId, patientId)) {
    return { ok: false, status: 403, error: 'Patient is not linked to this hospital' };
  }
  if (!store.getOrInitFeatures(patientId).hospitalSharing) {
    return { ok: false, status: 403, error: 'Patient has disabled hospital sharing' };
  }
  return { ok: true, profile };
}

function parseLevel(value: unknown): AlertLevel | undefined {
  return value === 'info' ||
    value === 'warning' ||
    value === 'high' ||
    value === 'critical' ||
    value === 'emergency'
    ? value
    : undefined;
}

function temporaryPassword(): string {
  return `Dht-${randomBytes(9).toString('base64url')}`;
}

/**
 * Executes a hospital AI command after the caller has already enforced
 * `run_ai_commands`. Per-command permissions are re-checked here against the
 * stored staff record's effective permissions.
 */
export async function executeHospitalCommand(
  input: ExecuteCommandParams
): Promise<ExecuteCommandResult> {
  const { store, hospitalId, staff, type, params, emitPatientUpdated } = input;

  if (NAVIGATION_COMMANDS.has(type)) {
    return fail(400, 'Navigation commands are executed by the hospital UI, not the API');
  }

  const requiredPermission = getCommandRequiredPermission(type, params);
  if (requiredPermission && !hasStaffPermission(staff, requiredPermission)) {
    return fail(
      403,
      `Permission denied: '${requiredPermission}' is required for this action`
    );
  }

  switch (type) {
    case 'acknowledge_alert': {
      const alertId = String(params.alertId ?? params.id ?? '').trim();
      if (!alertId) return fail(400, 'alertId is required');
      const existing = store.getAlertById(alertId);
      if (!existing) return fail(404, 'Alert not found');
      if (!store.isHospitalLinkedToPatient(hospitalId, existing.userId)) {
        return fail(403, 'Alert does not belong to a patient linked to your hospital');
      }
      const updated = store.acknowledgeAlert(alertId, staff.name);
      emitPatientUpdated?.(existing.userId, 'alert_acknowledged');
      return { status: 200, body: { alert: updated } };
    }

    case 'notify_family': {
      const patientId = String(params.patientId ?? params.userId ?? '').trim();
      if (!patientId) return fail(400, 'patientId is required');
      const access = resolvePatient(store, hospitalId, patientId);
      if (!access.ok) return fail(access.status, access.error);

      const outcome = await notifyFamilyForPatient({
        store,
        hospitalId,
        patientId,
        profile: access.profile,
        actorName: staff.name,
        alertId: typeof params.alertId === 'string' ? params.alertId : undefined,
        contactId: typeof params.contactId === 'string' ? params.contactId : undefined,
        message: typeof params.message === 'string' ? params.message : undefined,
        level: parseLevel(params.level),
        markManualDispatched: params.markManualDispatched === true,
      });
      if (!outcome.ok) return fail(outcome.status, outcome.error);
      if (outcome.result.updatedAlert) {
        emitPatientUpdated?.(patientId, 'alert_family_notified');
      }
      return { status: 200, body: { ...outcome.result } };
    }

    case 'add_physician_note': {
      const patientId = String(params.patientId ?? params.userId ?? '').trim();
      const noteText = String(params.note ?? params.text ?? '').trim();
      if (!patientId) return fail(400, 'patientId is required');
      if (!noteText) return fail(400, 'note is required');
      const access = resolvePatient(store, hospitalId, patientId);
      if (!access.ok) return fail(access.status, access.error);

      const note: PhysicianNote = {
        id: randomUUID(),
        hospitalId,
        patientId,
        authorId: staff.id,
        authorName: staff.name,
        note: noteText,
        source: 'clinician',
        category: 'general',
        createdAt: new Date().toISOString(),
      };
      store.addPhysicianNote(note);
      emitPatientUpdated?.(patientId, 'note');
      return {
        status: 200,
        body: {
          note: {
            id: note.id,
            author: note.authorName,
            text: note.note,
            source: note.source,
            createdAt: note.createdAt,
          },
        },
      };
    }

    case 'update_patient_fields': {
      const patientId = String(params.patientId ?? params.userId ?? '').trim();
      if (!patientId) return fail(400, 'patientId is required');
      const access = resolvePatient(store, hospitalId, patientId);
      if (!access.ok) return fail(access.status, access.error);

      const nested =
        params.fields && typeof params.fields === 'object' && !Array.isArray(params.fields)
          ? (params.fields as Record<string, unknown>)
          : undefined;
      const fields = nested ?? { ...params, patientId: undefined, userId: undefined };
      if (Object.keys(fields).length === 0) return fail(400, 'No patient fields supplied');

      const existing = store.getProfileWithAuth(patientId);
      if (!existing) return fail(404, 'Patient not found');

      const patched = buildPatchedPatientProfile(
        store,
        existing,
        fields as unknown as Parameters<typeof buildPatchedPatientProfile>[2]
      );
      if (!patched.ok) return fail(patched.status, patched.error);

      const saved = store.runInTransaction(() => {
        const savedProfile = store.saveProfile(patched.profile, {
          passwordHash: existing.passwordHash,
          fallbackWhatsappToPhone: false,
        });

        if (fields.ramadanMode !== undefined) {
          const existingRamadan = store.getRamadanSettings(patientId);
          store.saveRamadanSettings({
            userId: patientId,
            enabled: Boolean(fields.ramadanMode),
            suhoorTime: existingRamadan?.suhoorTime ?? '04:30',
            iftarTime: existingRamadan?.iftarTime ?? '18:30',
            hydrationReminderEnabled: existingRamadan?.hydrationReminderEnabled ?? true,
            medicationRemindersAdjusted: existingRamadan?.medicationRemindersAdjusted ?? true,
            fastingRecommendation: existingRamadan?.fastingRecommendation,
          });
          const features = store.getOrInitFeatures(patientId);
          store.saveFeatureToggles({
            ...features,
            ramadanMode: Boolean(fields.ramadanMode),
          });
        }

        return savedProfile;
      });

      emitPatientUpdated?.(patientId, 'profile');
      return { status: 200, body: { profile: saved } };
    }

    case 'generate_report': {
      const patientId = String(params.patientId ?? params.userId ?? '').trim();
      if (!patientId) return fail(400, 'patientId is required');
      const access = resolvePatient(store, hospitalId, patientId);
      if (!access.ok) return fail(access.status, access.error);

      const rawScope = params.scope;
      const scope: ClinicalReport['scope'] =
        rawScope === 'executive' || rawScope === 'ramadan_nutrition' ? rawScope : 'full';
      const locale: 'en' | 'ar' =
        params.locale === 'ar' || params.locale === 'en'
          ? params.locale
          : access.profile.language;

      const { report, liveAi } = await generateClinicalReport({
        store,
        hospitalId,
        patientId,
        profile: access.profile,
        author: staff.name,
        scope,
        locale,
      });

      return {
        status: 200,
        body: {
          report,
          liveAi,
          openPath: `/reports/${encodeURIComponent(patientId)}?scope=${scope}`,
        },
      };
    }

    case 'create_staff_member': {
      const name = String(params.name ?? '').trim();
      const email = String(params.email ?? '').trim().toLowerCase();
      const role = params.role;
      if (!name || !email || !email.includes('@')) {
        return fail(400, 'name and a valid email are required');
      }
      if (
        role !== 'super_admin' &&
        role !== 'hospital_admin' &&
        role !== 'physician' &&
        role !== 'care_agent'
      ) {
        return fail(400, 'A valid staff role is required');
      }
      if (store.getStaffByEmail(email)) {
        return fail(409, 'A staff account with this email already exists');
      }
      const hospital = store.getHospital(hospitalId);
      if (!hospital) return fail(404, 'Hospital not found');

      const password = temporaryPassword();
      const created = store.createStaffAccount({
        email,
        passwordHash: hashPassword(password),
        name,
        title: String(params.title ?? 'Care Team Member').trim() || 'Care Team Member',
        department: String(params.department ?? 'Care Delivery').trim() || 'Care Delivery',
        hospitalId,
        hospitalName: hospital.name,
        role,
        active: true,
        createdBy: staff.id,
      });

      return {
        status: 201,
        body: {
          staff: {
            id: created.id,
            email: created.email,
            name: created.name,
            title: created.title,
            department: created.department,
            hospitalId: created.hospitalId,
            hospitalName: created.hospitalName,
            role: created.role,
            permissions: created.permissions,
            active: created.active,
          },
          temporaryPassword: password,
        },
      };
    }

    default:
      return fail(400, 'Unsupported command type');
  }
}
