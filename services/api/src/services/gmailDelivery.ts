import { env } from '../config/env';

interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number;
  error_description?: string;
}

interface GmailSendResponse {
  id?: string;
  error?: { message?: string };
}

interface CachedAccessToken {
  key: string;
  value: string;
  expiresAt: number;
}

let cachedAccessToken: CachedAccessToken | undefined;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmailAddress(email: string): boolean {
  return EMAIL_PATTERN.test(email.trim());
}

function isConfigured(value: string): boolean {
  const trimmed = value.trim();
  return Boolean(trimmed && !trimmed.startsWith('your_'));
}

export function isGmailConfigured(): boolean {
  return (
    isConfigured(env.gmailClientId) &&
    isConfigured(env.gmailClientSecret) &&
    isConfigured(env.gmailRefreshToken) &&
    isConfigured(env.gmailFromEmail)
  );
}

function encodeMessageBody(body: string): string {
  return Buffer.from(body, 'utf8')
    .toString('base64')
    .match(/.{1,76}/g)
    ?.join('\r\n') ?? '';
}

function encodeMimeHeader(value: string): string {
  return /[^\x20-\x7e]/.test(value)
    ? `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`
    : value;
}

async function getAccessToken(): Promise<string> {
  const key = `${env.gmailClientId}:${env.gmailClientSecret}:${env.gmailRefreshToken}`;
  if (
    cachedAccessToken?.key === key &&
    cachedAccessToken.expiresAt > Date.now() + 60_000
  ) {
    return cachedAccessToken.value;
  }

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.gmailClientId,
      client_secret: env.gmailClientSecret,
      refresh_token: env.gmailRefreshToken,
      grant_type: 'refresh_token',
    }).toString(),
  });
  const result = (await response.json().catch(() => undefined)) as
    | GoogleTokenResponse
    | undefined;

  if (!response.ok || !result?.access_token) {
    throw new Error(
      result?.error_description || `Gmail OAuth token request failed (HTTP ${response.status})`
    );
  }

  cachedAccessToken = {
    key,
    value: result.access_token,
    expiresAt: Date.now() + (result.expires_in ?? 3600) * 1000,
  };
  return result.access_token;
}

export async function sendGmailEmail(
  recipient: string,
  subject: string,
  body: string
): Promise<string> {
  if (!isGmailConfigured()) {
    throw new Error('Gmail API credentials are not configured');
  }

  const from = env.gmailFromEmail.trim().toLowerCase();
  const to = recipient.trim().toLowerCase();
  if (!isValidEmailAddress(from) || !isValidEmailAddress(to)) {
    throw new Error('A valid Gmail sender and recipient address are required');
  }

  const mimeMessage = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${encodeMimeHeader(subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    encodeMessageBody(body),
  ].join('\r\n');
  const raw = Buffer.from(mimeMessage, 'utf8').toString('base64url');
  const sendWithToken = (accessToken: string) =>
    fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
    });

  let accessToken = await getAccessToken();
  let response = await sendWithToken(accessToken);
  if (response.status === 401) {
    if (cachedAccessToken?.value === accessToken) cachedAccessToken = undefined;
    accessToken = await getAccessToken();
    response = await sendWithToken(accessToken);
  }

  const result = (await response.json().catch(() => undefined)) as GmailSendResponse | undefined;

  if (!response.ok || !result?.id) {
    if (response.status === 401) {
      throw new Error(
        'Gmail API returned HTTP 401 after refreshing the access token. Reauthorize the Gmail account with the gmail.send scope using the same OAuth client.'
      );
    }
    throw new Error(
      `Gmail message send failed (HTTP ${response.status}): ${
        result?.error?.message || 'No provider error details returned'
      }`
    );
  }

  return result.id;
}
