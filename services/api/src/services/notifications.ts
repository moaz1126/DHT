import type { Alert, EmergencyContact, NotificationDeliveryResult } from '@dht/types';
import { env } from '../config/env';
import { getStore } from '../store/sqliteStore';
import { isGmailConfigured, isValidEmailAddress, sendGmailEmail } from './gmailDelivery';
import { buildWaMeLink, isValidE164, normalizePhoneE164 } from './phoneNumbers';
import { getTwilioStatusCallbackUrl } from './twilioDelivery';

export { buildWaMeLink, isValidE164, normalizePhoneE164 } from './phoneNumbers';

export interface ChannelDispatchResult extends NotificationDeliveryResult {
  delivered: boolean;
}

interface NotificationMeta {
  contactId?: string;
  recipientName?: string;
  userId?: string;
  alertId?: string;
  familyContact?: boolean;
  includeAlertInTemplate?: boolean;
}

function isConfiguredCredential(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  return !trimmed.startsWith('your_');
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
    delivered: result.delivered,
  };
  if (result.contactId) dto.contactId = result.contactId;
  if (result.providerId) dto.providerId = result.providerId;
  if (result.email) dto.email = result.email;
  if (result.error) dto.error = result.error;
  if (result.waMeLink) dto.waMeLink = result.waMeLink;
  return dto;
}

function getTwilioStatus(status: unknown): NotificationDeliveryResult['status'] {
  if (
    status === 'accepted' ||
    status === 'queued' ||
    status === 'sending' ||
    status === 'sent' ||
    status === 'delivered' ||
    status === 'read' ||
    status === 'failed' ||
    status === 'undelivered' ||
    status === 'canceled'
  ) {
    return status;
  }
  return 'queued';
}

function isConfirmedDelivery(status: NotificationDeliveryResult['status']): boolean {
  return status === 'delivered' || status === 'read';
}

function isProviderAccepted(status: NotificationDeliveryResult['status']): boolean {
  return (
    status === 'accepted' ||
    status === 'queued' ||
    status === 'sending' ||
    status === 'sent' ||
    status === 'delivered' ||
    status === 'read'
  );
}

function persistTwilioDelivery(
  providerId: string,
  channel: 'whatsapp' | 'sms',
  status: NotificationDeliveryResult['status'],
  meta: NotificationMeta,
  errorCode?: string
): void {
  getStore().saveNotificationDelivery({
    providerId,
    channel,
    status,
    userId: meta.userId,
    alertId: meta.alertId,
    contactId: meta.contactId,
    familyContact: meta.familyContact,
    errorCode,
  });
}

function callbackConfigurationError(): string | undefined {
  return getTwilioStatusCallbackUrl()
    ? undefined
    : 'Message accepted by Twilio; configure PUBLIC_API_BASE_URL with a public HTTPS URL to receive delivery confirmations.';
}

const ALERT_LEVEL_ARABIC: Record<Alert['level'], string> = {
  info: 'معلومات',
  warning: 'تحذير',
  high: 'مرتفع',
  critical: 'حرج',
  emergency: 'طارئ',
};

function formatBilingualAlert(alert: Alert): string {
  const arabicMessage =
    alert.messageAr?.trim() || 'يرجى مراجعة تفاصيل التنبيه باللغة الإنجليزية أدناه.';
  return [
    `🫀 تنبيه DHT (${ALERT_LEVEL_ARABIC[alert.level]}):`,
    arabicMessage,
    '',
    'English:',
    `🫀 DHT Alert (${alert.level.toUpperCase()}): ${alert.message}`,
  ].join('\n');
}

export async function sendWhatsAppMessage(
  toPhone: string,
  body: string,
  meta: NotificationMeta = {}
): Promise<ChannelDispatchResult> {
  const normalizedPhone = normalizePhoneE164(toPhone) || toPhone.trim();
  const recipientName = meta.recipientName || normalizedPhone;
  const waMeLink = normalizedPhone ? buildWaMeLink(normalizedPhone, body) : undefined;
  const twilioConfigured =
    isConfiguredCredential(env.twilioAccountSid) && isConfiguredCredential(env.twilioAuthToken);

  if (!isValidE164(normalizedPhone)) {
    return {
      contactId: meta.contactId,
      recipientName,
      phone: normalizedPhone,
      channel: 'whatsapp',
      status: 'failed',
      delivered: false,
      error: 'Invalid E.164 phone number',
      waMeLink,
    };
  }

  // Option 1: Meta WhatsApp Cloud API
  if (
    isConfiguredCredential(env.whatsappCloudToken) &&
    isConfiguredCredential(env.whatsappPhoneNumberId) &&
    !twilioConfigured
  ) {
    try {
      const templateName = env.whatsappTemplateName.trim();
      const includeAlertInTemplate =
        meta.includeAlertInTemplate ?? env.whatsappTemplateIncludeAlert;
      const payload = templateName
        ? {
            messaging_product: 'whatsapp',
            to: normalizedPhone.replace(/^\+/, ''),
            type: 'template',
            template: {
              name: templateName,
              language: { code: env.whatsappTemplateLanguage },
              ...(includeAlertInTemplate
                ? {
                    components: [
                      {
                        type: 'body',
                        parameters: [{ type: 'text', text: body }],
                      },
                    ],
                  }
                : {}),
            },
          }
        : {
            messaging_product: 'whatsapp',
            to: normalizedPhone.replace(/^\+/, ''),
            type: 'text',
            text: { body },
          };
      const res = await fetch(
        `https://graph.facebook.com/v25.0/${env.whatsappPhoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.whatsappCloudToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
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
          status: 'accepted',
          providerId,
          delivered: false,
          error:
            'Meta accepted the message; delivery receipts are not configured. Use Twilio for confirmed delivery status.',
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
            `[WhatsApp:META_TEMPLATE_REQUIRED] ${normalizedPhone}: ${metaMessage}. Configure an approved Meta template or rely on email fallback.`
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
  if (twilioConfigured) {
    try {
      const params = new URLSearchParams({
        From: normalizeWhatsappAddress(env.twilioWhatsappFrom),
        To: normalizeWhatsappAddress(normalizedPhone),
        Body: body,
      });
      const callbackUrl = getTwilioStatusCallbackUrl();
      if (callbackUrl) params.set('StatusCallback', callbackUrl);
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
        status?: string;
        message?: string;
      };

      if (res.ok && json.sid) {
        const status = getTwilioStatus(json.status);
        persistTwilioDelivery(json.sid, 'whatsapp', status, meta);
        return {
          contactId: meta.contactId,
          recipientName,
          phone: normalizedPhone,
          channel: 'whatsapp',
          status,
          providerId: json.sid,
          delivered: isConfirmedDelivery(status),
          error: callbackConfigurationError(),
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
  console.log('[WhatsApp:UNCONFIGURED_SIMULATED] Provider credentials are not configured.');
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

export async function sendEmailMessage(
  toEmail: string,
  body: string,
  meta: NotificationMeta = {}
): Promise<ChannelDispatchResult> {
  const email = toEmail.trim().toLowerCase();
  const recipientName = meta.recipientName || email;

  if (!isValidEmailAddress(email)) {
    return {
      contactId: meta.contactId,
      recipientName,
      email,
      channel: 'email',
      status: 'failed',
      delivered: false,
      error: 'Invalid email address',
    };
  }

  if (!isGmailConfigured()) {
    console.log('[Email:UNCONFIGURED_SIMULATED] Gmail API credentials are not configured.');
    return {
      contactId: meta.contactId,
      recipientName,
      email,
      channel: 'email',
      status: 'unconfigured_simulated',
      delivered: false,
      error: 'Gmail API credentials not configured',
    };
  }

  try {
    const providerId = await sendGmailEmail(
      email,
      'تنبيه صحي من DHT | DHT Health Alert',
      body
    );
    return {
      contactId: meta.contactId,
      recipientName,
      email,
      channel: 'email',
      status: 'accepted',
      delivered: false,
      providerId,
    };
  } catch (err) {
    return {
      contactId: meta.contactId,
      recipientName,
      email,
      channel: 'email',
      status: 'failed',
      delivered: false,
      error: err instanceof Error ? err.message : 'Email delivery request failed',
    };
  }
}

/**
 * Notify family contacts via WhatsApp first, then use email if WhatsApp is unavailable.
 */
export async function notifyFamilyContacts(
  contacts: EmergencyContact[],
  alert: Alert,
  options: { whatsappEnabled: boolean; emailEnabled: boolean; bypassNotifyOnFilter?: boolean }
): Promise<ChannelDispatchResult[]> {
  const results: ChannelDispatchResult[] = [];

  for (const contact of contacts) {
    if (!options.bypassNotifyOnFilter && !contact.notifyOn.includes(alert.level)) continue;

    const text = formatBilingualAlert(alert);
    const meta = {
      contactId: contact.id,
      recipientName: contact.name,
      userId: alert.userId,
      alertId: alert.id,
      familyContact: true,
      includeAlertInTemplate: alert.level === 'emergency',
    };
    const whatsappTarget = contact.whatsapp || contact.phone;
    let whatsappAccepted = false;
    if (options.whatsappEnabled && whatsappTarget) {
      const waResult = await sendWhatsAppMessage(whatsappTarget, text, meta);
      results.push(waResult);
      whatsappAccepted = isProviderAccepted(waResult.status);
    }

    if (!whatsappAccepted && options.emailEnabled && contact.email) {
      results.push(await sendEmailMessage(contact.email, text, meta));
    }
  }

  return results;
}
