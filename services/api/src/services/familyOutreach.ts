import { randomUUID } from 'node:crypto';
import type { Alert, AlertLevel, NotificationChannel, UserProfile } from '@dht/types';
import type { SqliteStore } from '../store/sqliteStore';
import {
  notifyFamilyContacts,
  toNotificationDeliveryResult,
} from './notifications';

export interface NotifyFamilyParams {
  store: SqliteStore;
  hospitalId: string;
  patientId: string;
  profile: UserProfile;
  actorName: string;
  alertId?: string;
  contactId?: string;
  message?: string;
  level?: AlertLevel;
  markManualDispatched?: boolean;
}

export interface NotifyFamilyOutcome {
  patientId: string;
  deliveries: ReturnType<typeof toNotificationDeliveryResult>[];
  anySent: boolean;
  sentCount: number;
  pendingCount: number;
  simulatedCount: number;
  failedCount: number;
  updatedAlert?: Alert;
}

export type NotifyFamilyResponse =
  | { ok: true; result: NotifyFamilyOutcome }
  | { ok: false; status: number; error: string };

/**
 * Shared family outreach logic used by the manual hospital ping route and the
 * AI `notify_family` command. The caller is responsible for access checks.
 */
export async function notifyFamilyForPatient(
  params: NotifyFamilyParams
): Promise<NotifyFamilyResponse> {
  const {
    store,
    hospitalId,
    patientId,
    profile,
    actorName,
    alertId,
    contactId,
    message,
    level,
    markManualDispatched,
  } = params;

  let targetAlert: Alert | undefined;
  if (alertId) {
    targetAlert = store.getAlertById(alertId);
    if (!targetAlert) {
      return { ok: false, status: 404, error: 'Alert not found' };
    }
    if (targetAlert.userId !== patientId) {
      return { ok: false, status: 403, error: 'Alert does not belong to this patient' };
    }
  }

  const features = store.getOrInitFeatures(patientId);
  const hospital = store.getHospital(hospitalId);

  let contacts = profile.emergencyContacts;
  if (contactId) {
    contacts = contacts.filter((c) => c.id === contactId);
    if (contacts.length === 0) {
      return { ok: false, status: 404, error: 'Emergency contact not found' };
    }
  }
  if (contacts.length === 0) {
    return { ok: false, status: 400, error: 'Patient has no emergency contacts on file' };
  }

  const messageText =
    message ||
    (targetAlert
      ? `${hospital?.name || 'Care Team'} (${actorName}) alert for ${profile.name}: ${targetAlert.message}`
      : `${hospital?.name || 'Care Team'} (${actorName}) requests a family wellness check-in for ${profile.name}.`);

  const syntheticAlert: Alert = {
    id: targetAlert?.id ?? randomUUID(),
    userId: patientId,
    level: level ?? targetAlert?.level ?? 'high',
    type: 'reading_anomaly',
    triggerSource: 'manual_hospital_ping',
    message: messageText,
    messageAr: targetAlert?.messageAr
      ? `تنبيه من فريق الرعاية للمريض ${profile.name}: ${targetAlert.messageAr}`
      : message
        ? 'رسالة من فريق الرعاية. يرجى مراجعة التفاصيل الإنجليزية أدناه.'
        : targetAlert
          ? `تنبيه من فريق الرعاية للمريض ${profile.name}. يرجى مراجعة التفاصيل الإنجليزية أدناه.`
          : `يرجى التواصل مع ${profile.name} للاطمئنان عليه.`,
    channels: ['push'],
    hospitalNotified: true,
    familyNotified: false,
    createdAt: new Date().toISOString(),
  };

  const rawDeliveries = await notifyFamilyContacts(contacts, syntheticAlert, {
    whatsappEnabled: features.familyAlertsWhatsapp,
    emailEnabled: features.familyAlertsEmail,
    bypassNotifyOnFilter: true,
  });

  const deliveries = rawDeliveries.map(toNotificationDeliveryResult);
  const sentCount = deliveries.filter((d) => d.delivered).length;
  const pendingCount = deliveries.filter((d) =>
    ['accepted', 'queued', 'sending', 'sent'].includes(d.status)
  ).length;
  const simulatedCount = deliveries.filter((d) => d.status === 'unconfigured_simulated').length;
  const failedCount = deliveries.filter(
    (d) => d.status === 'failed' || d.status === 'undelivered' || d.status === 'canceled'
  ).length;

  let updatedAlert: Alert | undefined;
  if (targetAlert) {
    const now = new Date().toISOString();
    const channels = new Set<NotificationChannel>(targetAlert.channels ?? ['push']);

    if (sentCount > 0) {
      for (const d of deliveries) {
        if (d.delivered) {
          channels.add(d.channel);
        }
      }
      updatedAlert = store.updateAlert({
        ...targetAlert,
        channels: Array.from(channels),
        familyNotified: true,
        familyNotifiedAt: now,
        familyNotifiedBy: actorName,
      });
    } else if (markManualDispatched === true) {
      channels.add('whatsapp');
      updatedAlert = store.updateAlert({
        ...targetAlert,
        channels: Array.from(channels),
        familyNotified: true,
        familyNotifiedAt: now,
        familyNotifiedBy: `${actorName} (Manual)`,
      });
    }
  }

  return {
    ok: true,
    result: {
      patientId,
      deliveries,
      anySent: sentCount > 0,
      sentCount,
      pendingCount,
      simulatedCount,
      failedCount,
      ...(updatedAlert ? { updatedAlert } : {}),
    },
  };
}
