import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { env } from '../config/env';

export const PUSH_NOTIFICATION_QUEUE = 'dht-push-notifications';

export type PushNotificationJob =
  | { kind: 'checkin_due'; userId: string; eventId: string }
  | { kind: 'checkin_missed'; userId: string; alertId: string }
  | { kind: 'care_message'; userId: string; hospitalId: string; messageId: string };

let queue: Queue<PushNotificationJob> | undefined;

function getQueue(): Queue<PushNotificationJob> {
  if (!env.pushNotificationsEnabled) {
    throw new Error('Push notifications are disabled');
  }
  if (!queue) {
    const connection = new IORedis(env.redisUrl, { maxRetriesPerRequest: null });
    queue = new Queue<PushNotificationJob>(PUSH_NOTIFICATION_QUEUE, { connection });
  }
  return queue;
}

export async function enqueuePushNotification(
  job: PushNotificationJob,
  dedupeId: string
): Promise<void> {
  if (!env.pushNotificationsEnabled) return;

  await getQueue().add(job.kind, job, {
    jobId: `push-${job.kind}-${dedupeId}`,
    attempts: 5,
    backoff: { type: 'exponential', delay: 2_000 },
    removeOnComplete: 1_000,
    removeOnFail: false,
  });
}

export async function closePushNotificationQueue(): Promise<void> {
  if (!queue) return;
  const activeQueue = queue;
  queue = undefined;
  await activeQueue.close();
}
