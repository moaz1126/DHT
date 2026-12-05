import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env';

export const TWILIO_STATUS_CALLBACK_PATH = '/api/notifications/twilio/status';

export function getTwilioStatusCallbackUrl(): string | undefined {
  if (!env.publicApiBaseUrl) return undefined;

  try {
    const url = new URL(
      `${env.publicApiBaseUrl.replace(/\/+$/, '')}${TWILIO_STATUS_CALLBACK_PATH}`
    );
    return url.protocol === 'https:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function verifyTwilioSignature(
  url: string,
  parameters: Record<string, string | string[]>,
  signature: string,
  authToken: string
): boolean {
  if (!signature || !authToken) return false;

  let signedPayload = url;
  for (const key of Object.keys(parameters).sort()) {
    const values = Array.isArray(parameters[key])
      ? [...parameters[key] as string[]].sort()
      : [parameters[key] as string];
    for (const value of values) {
      signedPayload += key + value;
    }
  }

  const expected = createHmac('sha1', authToken).update(signedPayload).digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(signature, 'base64');
  } catch {
    return false;
  }
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
