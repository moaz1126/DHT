import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging, type Message } from 'firebase-admin/messaging';
import type { UserProfile } from '@dht/types';
import { env } from '../config/env';
import { getStore } from '../store/sqliteStore';
import type { PushNotificationJob } from './pushNotificationQueue';

export function getFirebaseMessaging() {
  if (!env.firebaseProjectId) {
    throw new Error('FIREBASE_PROJECT_ID is required when push notifications are enabled');
  }

  const app =
    getApps().find((candidate) => candidate.name === 'dht-push') ??
    initializeApp(
      {
        credential: applicationDefault(),
        projectId: env.firebaseProjectId,
      },
      'dht-push'
    );
  return getMessaging(app);
}

function buildLocalizedNotification(
  kind: PushNotificationJob['kind'],
  profile?: UserProfile
): { title: string; body: string } {
  const isArabic = profile?.language === 'ar';
  if (kind === 'care_message') {
    return isArabic
      ? { title: 'رسالة جديدة من فريق الرعاية', body: 'لديك رسالة جديدة. افتح التطبيق لعرضها.' }
      : { title: 'Message from your care team', body: 'You have a new message. Open DHT to view it.' };
  }
  if (kind === 'checkin_missed') {
    return isArabic
      ? { title: 'لم يتم تأكيد فحص الاطمئنان', body: 'يرجى فتح التطبيق والتواصل مع فريق الرعاية.' }
      : { title: 'Safety check-in missed', body: 'Open DHT and contact your care team.' };
  }
  return isArabic
    ? { title: 'حان وقت الاطمئنان عليك', body: 'افتح التطبيق وأكد أنك بخير.' }
    : { title: 'Time for a safety check-in', body: 'Open DHT and confirm that you are okay.' };
}

export function buildPushMessage(
  job: PushNotificationJob,
  token: string,
  profile?: UserProfile
): Message {
  const notification = buildLocalizedNotification(job.kind, profile);
  const data: Record<string, string> = {
    kind: job.kind,
    userId: job.userId,
  };
  if (job.kind === 'checkin_due') data.eventId = job.eventId;
  if (job.kind === 'checkin_missed') data.alertId = job.alertId;
  if (job.kind === 'care_message') {
    data.hospitalId = job.hospitalId;
    data.messageId = job.messageId;
  }

  const stableId =
    job.kind === 'checkin_due'
      ? job.eventId
      : job.kind === 'checkin_missed'
        ? job.alertId
        : job.messageId;

  return {
    token,
    notification,
    data,
    android: {
      priority: 'high',
      ttl: 60 * 60 * 1000,
      notification: {
        channelId: job.kind === 'care_message' ? 'dht_care' : 'dht_safety',
        clickAction: 'DHT_OPEN_NOTIFICATION',
        tag: `dht-${job.kind}-${stableId}`,
      },
    },
  };
}

export async function deliverPushNotification(
  job: PushNotificationJob,
  send: (message: Message) => Promise<string> = (message) =>
    getFirebaseMessaging().send(message)
): Promise<void> {
  const store = getStore();
  if (job.kind === 'checkin_due') {
    const event = store.listCheckInEvents(job.userId).find((candidate) => candidate.id === job.eventId);
    if (!event || event.respondedAt || event.alertSent || event.pausedForSleep) {
      console.info(`[push] Skipping inactive check-in notification ${job.eventId}`);
      return;
    }
  }

  const devices = store.listPushDevices(job.userId);
  if (devices.length === 0) {
    console.info(`[push] No registered Android devices for user ${job.userId}`);
    return;
  }

  const profile = store.getProfile(job.userId);
  const failures: string[] = [];
  for (const device of devices) {
    try {
      await send(buildPushMessage(job, device.token, profile));
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String(error.code)
          : '';
      if (
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-registration-token'
      ) {
        store.removePushDeviceByToken(device.token);
        continue;
      }
      failures.push(`${device.token.slice(0, 8)}…: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (failures.length > 0) {
    throw new Error(`FCM delivery failed for ${failures.length} device(s): ${failures.join('; ')}`);
  }
}
