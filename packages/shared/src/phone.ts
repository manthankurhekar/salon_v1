/**
 * Indian mobile numbers only. Accepts "9876543210", "09876543210", "+919876543210", "+91 98765 43210".
 * Returns E.164 "+919876543210", or null when it is not a valid Indian mobile (must start with 6-9).
 */
export function normalizeIndianPhone(input: string): string | null {
  const digits = input.replace(/[\s\-()]/g, '');
  const m = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(digits);
  return m ? `+91${m[1]}` : null;
}

/** "+919876543210" → "+91 98765 43210" */
export function formatIndianPhone(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
}

/** "+919876543210" → "+91 ••••• •3210" (for logs/UI where the full number is not needed) */
export function maskPhone(e164: string): string {
  return e164.length > 4 ? `${e164.slice(0, 3)} ••••• •${e164.slice(-4)}` : '••••';
}
