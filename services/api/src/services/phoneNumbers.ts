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

  if (digitsOnly.startsWith('0') && digitsOnly.length >= 9) {
    return `+${ccDigits}${digitsOnly.slice(1)}`;
  }

  if (digitsOnly.startsWith(ccDigits) && digitsOnly.length >= ccDigits.length + 7) {
    return `+${digitsOnly}`;
  }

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
