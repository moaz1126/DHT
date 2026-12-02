import type {
  Alert,
  AlertLevel,
  AlertTriggerSource,
  NationalIdType,
  PatientRiskSummary,
} from '@dht/types';
import { MESSAGES, type Locale } from '@/i18n/messages';

const VALID_TRIGGER_SOURCES: ReadonlySet<AlertTriggerSource> = new Set([
  'manual_sos_button',
  'auto_missed_checkin',
  'clinical_ai',
  'manual_hospital_ping',
]);

export const ALERT_SEVERITY_RANK: Record<AlertLevel, number> = {
  emergency: 5,
  critical: 4,
  high: 3,
  warning: 2,
  info: 1,
};

/**
 * Infers Saudi National ID ('1...') vs Iqama ('2...') from an ID number string.
 */
export function inferIdTypeFromNumber(value?: string | null): NationalIdType | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('2')) return 'iqama';
  if (trimmed.startsWith('1')) return 'national_id';
  return undefined;
}

/**
 * Resolves a patient's effective ID type, preferring explicit `idType` and falling back
 * to prefix inference when only `nationalId` is present.
 */
export function resolvePatientIdType(patient: {
  idType?: NationalIdType;
  nationalId?: string;
}): NationalIdType {
  if (patient.idType === 'iqama' || patient.idType === 'national_id') {
    return patient.idType;
  }
  return inferIdTypeFromNumber(patient.nationalId) ?? 'national_id';
}

/**
 * Resolves an alert's trigger source with safe fallback mapping from `alert.type`.
 */
export function getAlertTriggerSource(
  alert: Pick<Alert, 'triggerSource' | 'type'>
): AlertTriggerSource {
  if (alert.triggerSource && VALID_TRIGGER_SOURCES.has(alert.triggerSource)) {
    return alert.triggerSource;
  }
  switch (alert.type) {
    case 'emergency':
      return 'manual_sos_button';
    case 'missed_checkin':
      return 'auto_missed_checkin';
    default:
      return 'clinical_ai';
  }
}

export interface CheckInBadgeDetails {
  enabled: boolean;
  intervalHours?: number;
  gracePeriodMinutes?: number;
}

/**
 * Extracts normalized SOS check-in configuration fields while handling legacy mocks safely.
 */
export function getCheckInBadgeDetails(
  checkInStatus?: PatientRiskSummary['checkInStatus']
): CheckInBadgeDetails {
  const enabled =
    Boolean(checkInStatus?.enabled) && checkInStatus?.emergencyCheckinFeatureEnabled !== false;
  const intervalHours =
    typeof checkInStatus?.intervalHours === 'number' && checkInStatus.intervalHours > 0
      ? checkInStatus.intervalHours
      : undefined;
  const gracePeriodMinutes =
    typeof checkInStatus?.gracePeriodMinutes === 'number' &&
    checkInStatus.gracePeriodMinutes >= 0
      ? checkInStatus.gracePeriodMinutes
      : undefined;

  return { enabled, intervalHours, gracePeriodMinutes };
}

/**
 * Formats a concise bilingual SOS check-in badge label including interval and grace period.
 */
export function formatCheckInBadgeText(
  checkInStatus: PatientRiskSummary['checkInStatus'] | undefined,
  locale: Locale
): string {
  const t = MESSAGES[locale];
  const { enabled, intervalHours, gracePeriodMinutes } = getCheckInBadgeDetails(checkInStatus);
  if (!enabled) {
    return t.checkIn.sosOff;
  }

  const parts: string[] = [];
  if (intervalHours !== undefined) {
    parts.push(`${t.checkIn.everyPrefix} ${intervalHours}${t.common.hoursUnit}`);
  }
  if (gracePeriodMinutes !== undefined) {
    parts.push(`${gracePeriodMinutes}${t.checkIn.minShort} ${t.checkIn.graceSuffix}`);
  }

  return parts.length > 0 ? `${t.checkIn.sosOn} (${parts.join(' • ')})` : t.checkIn.sosOn;
}
