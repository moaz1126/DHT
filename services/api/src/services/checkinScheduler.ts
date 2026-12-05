import { randomUUID } from 'node:crypto';
import type { Alert, CheckInConfig, CheckInEvent, NotificationChannel, SleepSession } from '@dht/types';
import { getStore } from '../store/sqliteStore';
import { notifyFamilyContacts, sendWhatsAppMessage } from './notifications';
import { enqueuePushNotification } from './pushNotificationQueue';

export type EmitHospitalAlertFn = (hospitalId: string, alert: Alert) => number | void;
export type EmitPatientCheckInFn = (userId: string, event: CheckInEvent) => void;

function timeStringToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function getLocalMinutesOfDay(config: CheckInConfig, now: Date): number {
  if (typeof config.timezoneOffsetMinutes === 'number' && Number.isFinite(config.timezoneOffsetMinutes)) {
    const shifted = new Date(now.getTime() + config.timezoneOffsetMinutes * 60_000);
    return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  }

  if (config.timezone) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: config.timezone,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(now);
      const hourPart = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
      const minPart = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
      if (!Number.isNaN(hourPart) && !Number.isNaN(minPart)) {
        return hourPart * 60 + minPart;
      }
    } catch {
      // Fallback if timezone string is invalid
    }
  }

  return now.getHours() * 60 + now.getMinutes();
}

/**
 * Determine whether `now` falls inside the user's configured sleep window (in user's timezone)
 * OR overlaps an active Health Connect sleep session.
 */
export function isUserInSleepWindow(
  config: CheckInConfig,
  now: Date = new Date(),
  recentSleepSessions: SleepSession[] = []
): boolean {
  if (!config.sleepAware) return false;

  const nowMs = now.getTime();
  for (const session of recentSleepSessions) {
    const start = Date.parse(session.startTime);
    const end = Date.parse(session.endTime);
    if (!Number.isNaN(start) && !Number.isNaN(end) && nowMs >= start && nowMs <= end) {
      return true;
    }
  }

  const startMin = timeStringToMinutes(config.sleepStart);
  const endMin = timeStringToMinutes(config.sleepEnd);
  const currentMin = getLocalMinutesOfDay(config, now);

  if (startMin > endMin) {
    return currentMin >= startMin || currentMin < endMin;
  }
  return currentMin >= startMin && currentMin < endMin;
}

export function scheduleCheckIn(
  userId: string,
  triggerReason: CheckInEvent['triggerReason'],
  now: Date = new Date()
): CheckInEvent {
  const store = getStore();
  const config = store.getOrInitCheckInConfig(userId);
  const sleeps = store.listSleepSessions(userId);
  const sleeping =
    triggerReason === 'critical_reading'
      ? false
      : isUserInSleepWindow(config, now, sleeps);

  const event: CheckInEvent = {
    id: randomUUID(),
    userId,
    triggerReason,
    scheduledAt: now.toISOString(),
    pausedForSleep: sleeping,
    missed: false,
    alertSent: false,
  };

  return store.addCheckInEvent(event);
}

export function respondToCheckIn(
  userId: string,
  eventId?: string,
  now: Date = new Date()
): CheckInEvent | null {
  const store = getStore();
  const list = store.listCheckInEvents(userId);
  const target = eventId
    ? list.find((e) => e.id === eventId)
    : [...list].reverse().find((e) => !e.respondedAt && !e.pausedForSleep);

  if (!target) return null;
  const updated: CheckInEvent = {
    ...target,
    respondedAt: now.toISOString(),
    missed: false,
  };
  return store.updateCheckInEvent(updated);
}

export function getPendingCheckIns(userId: string, now: Date = new Date()) {
  const store = getStore();
  const config = store.getOrInitCheckInConfig(userId);
  const sleeps = store.listSleepSessions(userId);
  const events = store.listCheckInEvents(userId);
  const pending = events.filter((e) => !e.respondedAt && !e.pausedForSleep && !e.alertSent);
  return {
    pending,
    currentlySleeping: isUserInSleepWindow(config, now, sleeps),
    config,
  };
}

/**
 * Evaluate unacknowledged check-ins past the grace period and escalate to family & hospitals
 * unless paused for sleep or disabled via feature toggles.
 */
export async function processOverdueCheckIns(
  userId: string,
  now: Date = new Date(),
  emitHospitalAlert?: EmitHospitalAlertFn
): Promise<{ escalatedAlerts: Alert[] }> {
  const store = getStore();
  const features = store.getOrInitFeatures(userId);
  const config = store.getOrInitCheckInConfig(userId);
  if (!features.emergencyCheckin || !config.enabled) {
    return { escalatedAlerts: [] };
  }

  const events = store.listCheckInEvents(userId);
  const sleeps = store.listSleepSessions(userId);
  const graceMs = config.gracePeriodMinutes * 60_000;
  const escalatedAlerts: Alert[] = [];

  for (const event of events) {
    if (event.respondedAt || event.alertSent || event.pausedForSleep) continue;

    if (event.triggerReason !== 'critical_reading' && isUserInSleepWindow(config, now, sleeps)) {
      store.updateCheckInEvent({ ...event, pausedForSleep: true });
      continue;
    }

    const elapsedMs = now.getTime() - Date.parse(event.scheduledAt);
    if (elapsedMs < graceMs) continue;

    store.updateCheckInEvent({ ...event, missed: true, alertSent: true });

    const patientName = store.getProfile(userId)?.name || 'Patient';
    const channels: NotificationChannel[] = ['push'];
    const alert: Alert = {
      id: randomUUID(),
      userId,
      level: 'emergency',
      type: 'missed_checkin',
      triggerSource: 'auto_missed_checkin',
      message: `${patientName} did not respond to safety check-in within ${config.gracePeriodMinutes} minutes.`,
      messageAr: `لم يستجب ${patientName} لفحص الاطمئنان خلال ${config.gracePeriodMinutes} دقيقة.`,
      channels,
      hospitalNotified: false,
      familyNotified: false,
      createdAt: now.toISOString(),
    };

    if (config.notifyFamilyOnMiss) {
      const contacts = store.getContactsForUser(userId);
      const deliveries = await notifyFamilyContacts(contacts, alert, {
        whatsappEnabled: features.familyAlertsWhatsapp && config.whatsappAlertEnabled,
        emailEnabled: features.familyAlertsEmail,
      });

      const sentChannels = new Set<NotificationChannel>();
      for (const d of deliveries) {
        if (d.delivered) {
          sentChannels.add(d.channel);
        }
      }
      alert.familyNotified = sentChannels.size > 0;
      if (alert.familyNotified) {
        alert.familyNotifiedAt = alert.createdAt;
        alert.familyNotifiedBy = 'Auto Escalation';
      }
      for (const ch of sentChannels) {
        if (!alert.channels.includes(ch)) alert.channels.push(ch);
      }
    }

    if (config.notifyHospitalOnMiss && features.hospitalSharing) {
      const links = store.listHospitalLinksForPatient(userId, true);
      for (const link of links) {
        emitHospitalAlert?.(link.hospitalId, alert);
        const hosp = store.getHospital(link.hospitalId);
        if (features.hospitalAlertsWhatsapp && hosp?.contactWhatsapp) {
          await sendWhatsAppMessage(hosp.contactWhatsapp, `🏥 DHT Emergency: ${alert.message}`, {
            recipientName: hosp.name,
            userId,
            alertId: alert.id,
          });
        }
      }
      alert.hospitalNotified = links.length > 0;
    }

    store.addAlert(alert);
    try {
      await enqueuePushNotification(
        { kind: 'checkin_missed', userId, alertId: alert.id },
        alert.id
      );
    } catch (error) {
      console.error(`[push] Unable to enqueue missed check-in notification ${alert.id}`, error);
    }
    escalatedAlerts.push(alert);
  }

  return { escalatedAlerts };
}

export interface BackgroundSchedulerHandle {
  stop: () => void;
  runTick: (now?: Date) => Promise<void>;
}

/**
 * Periodic background check-in loop that schedules wake-up and interval check-ins
 * and escalates overdue unacknowledged check-ins automatically.
 */
export function startBackgroundScheduler(
  emitters: {
    emitHospitalAlert?: EmitHospitalAlertFn;
    emitPatientCheckIn?: EmitPatientCheckInFn;
  },
  intervalMs = 60_000
): BackgroundSchedulerHandle {
  let running = false;

  const runTick = async (now: Date = new Date()) => {
    if (running) return;
    running = true;
    try {
      const store = getStore();
      const configs = store.listEnabledCheckInConfigs();
      const nowMs = now.getTime();

      for (const config of configs) {
        const userId = config.userId;
        const features = store.getOrInitFeatures(userId);
        if (!features.emergencyCheckin || !config.enabled) continue;

        const sleeps = store.listSleepSessions(userId);
        const sleeping = isUserInSleepWindow(config, now, sleeps);
        const events = store.listCheckInEvents(userId);
        const latestEvent = events[events.length - 1];
        const hasPendingAwake = events.some(
          (e) => !e.respondedAt && !e.pausedForSleep && !e.alertSent
        );

        const intervalHours =
          typeof config.intervalHours === 'number' && config.intervalHours >= 1
            ? config.intervalHours
            : 4;
        const intervalDurationMs = intervalHours * 3_600_000;

        if (!sleeping && !hasPendingAwake) {
          const lastWasPausedSleep = Boolean(latestEvent?.pausedForSleep);
          if (config.wakeUpCheckInEnabled && lastWasPausedSleep) {
            const wakeEvent = scheduleCheckIn(userId, 'wake_up', now);
            if (!wakeEvent.pausedForSleep) {
              emitters.emitPatientCheckIn?.(userId, wakeEvent);
            }
          } else {
            const baselineIso = latestEvent?.scheduledAt || store.getProfile(userId)?.createdAt;
            const baselineMs = baselineIso ? Date.parse(baselineIso) : NaN;
            if (!Number.isNaN(baselineMs) && nowMs - baselineMs >= intervalDurationMs) {
              const scheduled = scheduleCheckIn(userId, 'scheduled', now);
              if (!scheduled.pausedForSleep) {
                emitters.emitPatientCheckIn?.(userId, scheduled);
              }
            }
          }
        }

        await processOverdueCheckIns(userId, now, emitters.emitHospitalAlert);
      }
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => {
    void runTick(new Date());
  }, intervalMs);
  timer.unref?.();

  return {
    stop: () => clearInterval(timer),
    runTick,
  };
}
