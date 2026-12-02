import type {
  HospitalAiCommandType,
  HospitalStaffRole,
  StaffPermission,
} from '@dht/types';

export const ALL_STAFF_ROLES: readonly HospitalStaffRole[] = [
  'super_admin',
  'hospital_admin',
  'physician',
  'care_agent',
] as const;

export const ALL_STAFF_PERMISSIONS: readonly StaffPermission[] = [
  'manage_staff',
  'edit_patient_clinical',
  'edit_patient_basic',
  'manage_alerts',
  'generate_reports',
  'run_ai_commands',
] as const;

const STAFF_ROLE_SET = new Set<string>(ALL_STAFF_ROLES);
const STAFF_PERMISSION_SET = new Set<string>(ALL_STAFF_PERMISSIONS);

export const DEFAULT_ROLE_PERMISSIONS: Record<HospitalStaffRole, StaffPermission[]> = {
  super_admin: [
    'manage_staff',
    'edit_patient_clinical',
    'edit_patient_basic',
    'manage_alerts',
    'generate_reports',
    'run_ai_commands',
  ],
  hospital_admin: [
    'edit_patient_clinical',
    'edit_patient_basic',
    'manage_alerts',
    'generate_reports',
    'run_ai_commands',
  ],
  physician: [
    'edit_patient_clinical',
    'edit_patient_basic',
    'manage_alerts',
    'generate_reports',
    'run_ai_commands',
  ],
  care_agent: [
    'edit_patient_basic',
    'manage_alerts',
    'generate_reports',
    'run_ai_commands',
  ],
};

export const CLINICAL_PATIENT_PATCH_FIELDS = [
  'conditions',
  'diabetesType',
  'medications',
  'ramadanMode',
  'allergies',
  'bloodType',
] as const;

export function isHospitalStaffRole(role?: string): role is HospitalStaffRole {
  return typeof role === 'string' && STAFF_ROLE_SET.has(role);
}

export function isValidStaffPermission(perm?: string): perm is StaffPermission {
  return typeof perm === 'string' && STAFF_PERMISSION_SET.has(perm);
}

/**
 * Resolves effective permissions for a hospital staff role.
 * Strictly locks `'manage_staff'` ONLY to `role === 'super_admin'`.
 */
export function resolveStaffPermissions(
  role: HospitalStaffRole,
  custom?: readonly StaffPermission[] | null
): StaffPermission[] {
  const source = Array.isArray(custom) ? custom : DEFAULT_ROLE_PERMISSIONS[role];
  const deduped: StaffPermission[] = [];
  const seen = new Set<StaffPermission>();

  for (const perm of source) {
    if (!isValidStaffPermission(perm)) continue;
    if (perm === 'manage_staff' && role !== 'super_admin') continue;
    if (!seen.has(perm)) {
      seen.add(perm);
      deduped.push(perm);
    }
  }

  if (role === 'super_admin' && !seen.has('manage_staff')) {
    deduped.unshift('manage_staff');
  }

  return deduped;
}

export function hasStaffPermission(
  staff: { role?: string; permissions?: readonly StaffPermission[] } | null | undefined,
  perm: StaffPermission
): boolean {
  if (!staff || !isHospitalStaffRole(staff.role)) return false;
  if (perm === 'manage_staff' && staff.role !== 'super_admin') return false;
  const effective = resolveStaffPermissions(staff.role, staff.permissions);
  return effective.includes(perm);
}

/**
 * Checks whether a patient PATCH payload or command params modifies any protected clinical fields.
 */
export function hasClinicalPatientFields(payload: Record<string, unknown> | undefined): boolean {
  if (!payload || typeof payload !== 'object') return false;
  return CLINICAL_PATIENT_PATCH_FIELDS.some((field) => payload[field] !== undefined);
}

/**
 * Determines the required staff permission for executing a Hospital AI Copilot command.
 */
export function getCommandRequiredPermission(
  type: HospitalAiCommandType,
  params: Record<string, unknown> = {}
): StaffPermission | undefined {
  switch (type) {
    case 'open_patient_tab':
    case 'open_report_tab':
    case 'open_alerts_view':
    case 'select_patient_spotlight':
    case 'set_chart_mode':
      return undefined;
    case 'acknowledge_alert':
    case 'notify_family':
      return 'manage_alerts';
    case 'add_physician_note':
      return 'edit_patient_clinical';
    case 'update_patient_fields': {
      const nestedFields =
        params.fields && typeof params.fields === 'object' && !Array.isArray(params.fields)
          ? (params.fields as Record<string, unknown>)
          : undefined;
      return hasClinicalPatientFields(nestedFields ?? params)
        ? 'edit_patient_clinical'
        : 'edit_patient_basic';
    }
    case 'generate_report':
      return 'generate_reports';
    case 'create_staff_member':
      return 'manage_staff';
    default:
      return undefined;
  }
}
