import 'dotenv/config';
import { Worker } from 'bullmq';
import IORedis from 'ioredis';
import { env } from '../config/env';
import { deliverPushNotification, getFirebaseMessaging } from '../services/pushNotificationDelivery';
import {
  PUSH_NOTIFICATION_QUEUE,
  type PushNotificationJob,
} from '../services/pushNotificationQueue';
import { getStore } from '../store/sqliteStore';

if (!env.pushNotificationsEnabled) {
  throw new Error('Set PUSH_NOTIFICATIONS_ENABLED=true before starting the push worker');
}

getStore();
getFirebaseMessaging();

const connection = new IORedis(env.redisUrl, { maxRetriesPerRequest: null });
const worker = new Worker<PushNotificationJob>(
  PUSH_NOTIFICATION_QUEUE,
  async (job) => deliverPushNotification(job.data),
  { connection, concurrency: 8 }
);

worker.on('completed', (job) => {
  console.info(`[push-worker] Delivered ${job.name} job ${job.id}`);
});
worker.on('failed', (job, error) => {
  console.error(`[push-worker] Job ${job?.id ?? 'unknown'} failed`, error);
});
worker.on('error', (error) => {
  console.error('[push-worker] Worker error', error);
});

console.info(`[push-worker] Listening on queue ${PUSH_NOTIFICATION_QUEUE}`);

async function shutdown(signal: string): Promise<void> {
  console.info(`[push-worker] Received ${signal}; shutting down`);
  await worker.close();
  await connection.quit();
  process.exit(0);
}

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
