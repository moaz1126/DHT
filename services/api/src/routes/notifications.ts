import express, { Router } from 'express';
import { env } from '../config/env';
import { getTwilioStatusCallbackUrl, verifyTwilioSignature } from '../services/twilioDelivery';
import { getStore } from '../store/sqliteStore';

const TWILIO_STATUSES = [
  'accepted',
  'queued',
  'sending',
  'sent',
  'delivered',
  'read',
  'failed',
  'undelivered',
  'canceled',
] as const;

const TWILIO_STATUS_SET = new Set<string>(TWILIO_STATUSES);
type TwilioDeliveryStatus = (typeof TWILIO_STATUSES)[number];

export function createNotificationsRouter(
  emitPatientUpdated?: (userId: string, kind: string) => void
): Router {
  const router = Router();

  router.post(
    '/twilio/status',
    express.urlencoded({ extended: false }),
    (req, res) => {
      const callbackUrl = getTwilioStatusCallbackUrl();
      if (!callbackUrl || !env.twilioAuthToken) {
        res.status(503).json({ error: 'Twilio status callbacks are not configured' });
        return;
      }

      if (!req.body || typeof req.body !== 'object') {
        res.status(400).json({ error: 'Invalid Twilio status callback payload' });
        return;
      }
      const parameters = req.body as Record<string, string | string[]>;
      const signature = req.header('X-Twilio-Signature') ?? '';
      if (!verifyTwilioSignature(callbackUrl, parameters, signature, env.twilioAuthToken)) {
        res.status(403).json({ error: 'Invalid Twilio signature' });
        return;
      }

      const providerId = typeof parameters.MessageSid === 'string' ? parameters.MessageSid : '';
      const status = typeof parameters.MessageStatus === 'string'
        ? parameters.MessageStatus.toLowerCase()
        : '';
      if (!providerId || !TWILIO_STATUS_SET.has(status)) {
        res.status(400).json({ error: 'Invalid Twilio status callback payload' });
        return;
      }

      const rawErrorCode = parameters.ErrorCode;
      const errorCode = typeof rawErrorCode === 'string' && rawErrorCode
        ? rawErrorCode
        : undefined;
      const delivery = getStore().updateNotificationDeliveryStatus(
        providerId,
        status as TwilioDeliveryStatus,
        errorCode
      );
      if (delivery) emitPatientUpdated?.(delivery.userId, 'notification_delivery');
      res.sendStatus(204);
    }
  );

  return router;
}
