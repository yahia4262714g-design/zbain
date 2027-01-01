import { toLatinDigits } from './digits.ts';

export interface PhoneResult {
  /** Full international number, digits only. Empty when nothing was typed. */
  number: string;
  ok: boolean;
}

// Italy is the well known case where the leading zero belongs to the number itself.
const KEEPS_LEADING_ZERO = new Set(['39']);

/** National numbers have at most 10 digits, so 11 or more without a leading zero already has a country code. */
function looksInternational(digits: string, code: string): boolean {
  return digits.length >= 11 || (code !== '' && digits.startsWith(code) && digits.length >= code.length + 7);
}

/**
 * Turn anything the user pastes into the format wa.me needs:
 * full international number, digits only, no +, no 00 and no local leading zero.
 */
export function normalizePhone(raw: string, defaultCode: string): PhoneResult {
  const text = toLatinDigits(raw).trim();
  const code = toLatinDigits(defaultCode).replace(/\D/g, '').replace(/^0+/, '');

  // Accept a pasted wa.me or api.whatsapp.com link too.
  const link = text.match(/(?:wa\.me\/|[?&]phone=)\+?(\d{6,})/i);
  let digits = (link ? link[1] : text).replace(/\D/g, '');
  if (!digits) return { number: '', ok: false };

  const firstSign = text.replace(/[^\d+]/g, '');
  let international = Boolean(link) || firstSign.startsWith('+');
  if (!international && digits.startsWith('00')) {
    digits = digits.slice(2);
    international = true;
  }

  if (!international) {
    if (digits.startsWith('0')) digits = code + digits.replace(/^0+/, '');
    else if (!looksInternational(digits, code)) digits = code + digits;
  }

  // "+970 (0)59..." keeps a stray local zero right after the country code.
  const known = [code, '970', '972', '962', '966', '971'].find((c) => c && digits.startsWith(c));
  if (known && !KEEPS_LEADING_ZERO.has(known)) {
    digits = known + digits.slice(known.length).replace(/^0+/, '');
  }

  return { number: digits, ok: digits.length >= 9 && digits.length <= 15 };
}

/** Palestinian numbers are registered on WhatsApp with either 970 or 972, so offer the other one. */
export function swapPalestinianCode(number: string): string | null {
  if (number.startsWith('970')) return '972' + number.slice(3);
  if (number.startsWith('972')) return '970' + number.slice(3);
  return null;
}

export function formatPhone(number: string): string {
  if (!number) return '';
  const code = ['970', '972', '962', '966', '971'].find((c) => number.startsWith(c));
  if (!code) return '+' + number;
  const rest = number.slice(code.length);
  return `+${code} ${rest.slice(0, 2)} ${rest.slice(2, 5)} ${rest.slice(5)}`.trim();
}
