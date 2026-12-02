import type { Alert, EmergencyContact, NotificationDeliveryResult } from '@dht/types';
import { env } from '../config/env';

export interface ChannelDispatchResult extends NotificationDeliveryResult {
  delivered: boolean;
}

function isConfiguredCredential(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  return !trimmed.startsWith('your_');
}

/**
 * Normalize phone numbers into strict E.164 format (defaults local Saudi 05x/01x numbers to +966).
 */
export function normalizePhoneE164(raw: string, defaultCountryCode = '+966'): string {
  const strippedPrefix = raw.trim().replace(/^whatsapp:/i, '');
  let cleaned = strippedPrefix.replace(/[\s().-]+/g, '');
  if (!cleaned) return '';

  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  }

  if (cleaned.startsWith('+')) {
    const digits = cleaned.slice(1).replace(/\D/g, '');
    return digits ? `+${digits}` : '';
  }

  const digitsOnly = cleaned.replace(/\D/g, '');
  if (!digitsOnly) return '';

  const ccDigits = defaultCountryCode.replace(/\D/g, '') || '966';

  // Local Saudi/GCC format: 0501234567 -> +966501234567
  if (digitsOnly.startsWith('0') && digitsOnly.length >= 9) {
    return `+${ccDigits}${digitsOnly.slice(1)}`;
  }

  // Country code without '+': 966501234567 -> +966501234567
  if (digitsOnly.startsWith(ccDigits) && digitsOnly.length >= ccDigits.length + 7) {
    return `+${digitsOnly}`;
  }

  // 9-digit local mobile without leading zero: 501234567 -> +966501234567
  if (digitsOnly.length === 9 && digitsOnly.startsWith('5')) {
    return `+${ccDigits}${digitsOnly}`;
  }

  return `+${digitsOnly}`;
}

export function isValidE164(phone: string): boolean {
  return /^\+[1-9]\d{6,14}$/.test(phone);
}

export function buildWaMeLink(phone: string, text: string): string {
  const normalized = normalizePhoneE164(phone);
  const digits = normalized.replace(/^\+/, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

function normalizeWhatsappAddress(phone: string): string {
  const normalized = normalizePhoneE164(phone) || phone.trim();
  return normalized.startsWith('whatsapp:') ? normalized : `whatsapp:${normalized}`;
}

export function toNotificationDeliveryResult(
  result: ChannelDispatchResult
): NotificationDeliveryResult {
  const dto: NotificationDeliveryResult = {
    recipientName: result.recipientName,
    phone: result.phone,
    channel: result.channel,
    status: result.status,
  };
  if (result.contactId) dto.contactId = result.contactId;
  if (result.providerId) dto.providerId = result.providerId;
  if (result.error) dto.error = result.error;
  if (result.waMeLink) dto.waMeLink = result.waMeLink;
  return dto;
}

export async function sendWhatsAppMessage(
  toPhone: string,
  body: string,
  meta: { contactId?: string; recipientName?: string } = {}
): Promise<ChannelDispatchResult> {
  const normalizedPhone = normalizePhoneE164(toPhone) || toPhone.trim();
  const recipientName = meta.recipientName || normalizedPhone;
  const waMeLink = normalizedPhone ? buildWaMeLink(normalizedPhone, body) : undefined;

  if (!isValidE164(normalizedPhone)) {
    return {
      contactId: meta.contactId,
      recipientName,
      phone: normalizedPhone,
      channel: 'whatsapp',
      status: 'failed',
      delivered: false,
      error: `Invalid E.164 phone number: ${toPhone}`,
      waMeLink,
    };
  }

  // Option 1: Meta WhatsApp Cloud API
  if (
    isConfiguredCredential(env.whatsappCloudToken) &&
    isConfiguredCredential(env.whatsappPhoneNumberId)
  ) {
    try {
      const res = await fetch(
        `https://graph.facebook.com/v20.0/${env.whatsappPhoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.whatsappCloudToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: normalizedPhone.replace(/^\+/, ''),
            type: 'text',
            text: { body },
          }),
        }
      );

      const json = (await res.json().catch(() => ({}))) as {
        messages?: { id?: string }[];
        error?: { code?: number; message?: string };
      };
      const providerId = json.messages?.[0]?.id;

      if (res.ok && providerId) {
        return {
          contactId: meta.contactId,
          recipientName,
          phone: normalizedPhone,
          channel: 'whatsapp',
          status: 'sent',
          providerId,
          delivered: true,
          waMeLink,
        };
      }

      const metaCode = json.error?.code;
      const metaMessage = json.error?.message || `Meta API HTTP ${res.status}`;
      const isTemplateWindowError =
        metaCode === 131047 ||
        metaCode === 131026 ||
        /24\s*hour|re-?engagement|template/i.test(metaMessage);

      if (isTemplateWindowError) {
        console.warn(
          `[WhatsApp:META_TEMPLATE_REQUIRED] ${normalizedPhone}: ${metaMessage}. Configure an approved Meta template or rely on SMS fallback.`
        );
      }

      return {
        contactId: meta.contactId,
        recipientName,
        phone: normalizedPhone,
        channel: 'whatsapp',
        status: 'failed',
        delivered: false,
        error: isTemplateWindowError
          ? `Meta 24h window requires approved WhatsApp template (${metaMessage})`
          : metaMessage,
        waMeLink,
      };
    } catch (err) {
      return {
        contactId: meta.contactId,
        recipientName,
        phone: normalizedPhone,
        channel: 'whatsapp',
        status: 'failed',
        delivered: false,
        error: err instanceof Error ? err.message : 'WhatsApp dispatch failed',
        waMeLink,
      };
    }
  }

  // Option 2: Twilio WhatsApp API
  if (isConfiguredCredential(env.twilioAccountSid) && isConfiguredCredential(env.twilioAuthToken)) {
    try {
      const params = new URLSearchParams({
        From: normalizeWhatsappAddress(env.twilioWhatsappFrom),
        To: normalizeWhatsappAddress(normalizedPhone),
        Body: body,
      });
      const auth = Buffer.from(`${env.twilioAccountSid}:${env.twilioAuthToken}`).toString('base64');
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${env.twilioAccountSid}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
        }
      );

      const json = (await res.json().catch(() => ({}))) as {
        sid?: string;
        message?: string;
      };

      if (res.ok && json.sid) {
        return {
          contactId: meta.contactId,
          recipientName,
          phone: normalizedPhone,
          channel: 'whatsapp',
          status: 'sent',
          providerId: json.sid,
          delivered: true,
          waMeLink,
        };
      }

      return {
        contactId: meta.contactId,
        recipientName,
        phone: normalizedPhone,
        channel: 'whatsapp',
        status: 'failed',
        delivered: false,
        error: json.message || `Twilio WhatsApp HTTP ${res.status}`,
        waMeLink,
      };
    } catch (err) {
      return {
        contactId: meta.contactId,
        recipientName,
        phone: normalizedPhone,
        channel: 'whatsapp',
        status: 'failed',
        delivered: false,
        error: err instanceof Error ? err.message : 'Twilio WhatsApp failed',
        waMeLink,
      };
    }
  }

  // Honest unconfigured telemetry: never report simulated local delivery as sent
  console.log(`[WhatsApp:UNCONFIGURED_SIMULATED] -> ${normalizedPhone}: ${body}`);
  return {
    contactId: meta.contactId,
    recipientName,
    phone: normalizedPhone,
    channel: 'whatsapp',
    status: 'unconfigured_simulated',
    delivered: false,
    error: 'WhatsApp provider credentials not configured',
    waMeLink,
  };
}

export async function sendSmsMessage(
  toPhone: string,
  body: string,
  meta: { contactId?: string; recipientName?: string } = {}
): Promise<ChannelDispatchResult> {
  const normalizedPhone = normalizePhoneE164(toPhone) || toPhone.trim();
  const recipientName = meta.recipientName || normalizedPhone;

  if (!isValidE164(normalizedPhone)) {
    return {
      contactId: meta.contactId,
      recipientName,
      phone: normalizedPhone,
      channel: 'sms',
      status: 'failed',
      delivered: false,
      error: `Invalid E.164 phone number: ${toPhone}`,
    };
  }

  if (
    isConfiguredCredential(env.twilioAccountSid) &&
    isConfiguredCredential(env.twilioAuthToken) &&
    isConfiguredCredential(env.twilioSmsFrom)
  ) {
    try {
      const fromNumber = normalizePhoneE164(env.twilioSmsFrom) || env.twilioSmsFrom.trim();
      const params = new URLSearchParams({
        From: fromNumber,
        To: normalizedPhone,
        Body: body,
      });
      const auth = Buffer.from(`${env.twilioAccountSid}:${env.twilioAuthToken}`).toString('base64');
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${env.twilioAccountSid}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
        }
      );

      const json = (await res.json().catch(() => ({}))) as {
        sid?: string;
        message?: string;
      };

      if (res.ok && json.sid) {
        return {
          contactId: meta.contactId,
          recipientName,
          phone: normalizedPhone,
          channel: 'sms',
          status: 'sent',
          providerId: json.sid,
          delivered: true,
        };
      }

      return {
        contactId: meta.contactId,
        recipientName,
        phone: normalizedPhone,
        channel: 'sms',
        status: 'failed',
        delivered: false,
        error: json.message || `Twilio SMS HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        contactId: meta.contactId,
        recipientName,
        phone: normalizedPhone,
        channel: 'sms',
        status: 'failed',
        delivered: false,
        error: err instanceof Error ? err.message : 'SMS failed',
      };
    }
  }

  console.log(`[SMS:UNCONFIGURED_SIMULATED] -> ${normalizedPhone}: ${body}`);
  return {
    contactId: meta.contactId,
    recipientName,
    phone: normalizedPhone,
    channel: 'sms',
    status: 'unconfigured_simulated',
    delivered: false,
    error: 'Twilio SMS credentials not configured',
  };
}

/**
 * Notify family contacts via WhatsApp first; fall back to SMS only if WhatsApp
 * failed/unconfigured AND smsEnabled is true.
 */
export async function notifyFamilyContacts(
  contacts: EmergencyContact[],
  alert: Alert,
  options: { whatsappEnabled: boolean; smsEnabled: boolean; bypassNotifyOnFilter?: boolean }
): Promise<ChannelDispatchResult[]> {
  const results: ChannelDispatchResult[] = [];

  for (const contact of contacts) {
    if (!options.bypassNotifyOnFilter && !contact.notifyOn.includes(alert.level)) continue;

    const text = `🫀 DHT Alert (${alert.level.toUpperCase()}): ${alert.message}`;
    const meta = { contactId: contact.id, recipientName: contact.name };
    const whatsappTarget = contact.whatsapp || contact.phone;
    const smsTarget = contact.phone || contact.whatsapp;

    let whatsappSent = false;
    if (options.whatsappEnabled && whatsappTarget) {
      const waResult = await sendWhatsAppMessage(whatsappTarget, text, meta);
      results.push(waResult);
      whatsappSent = waResult.status === 'sent';
    }

    if (!whatsappSent && options.smsEnabled && smsTarget) {
      results.push(await sendSmsMessage(smsTarget, text, meta));
    }
  }

  return results;
}
