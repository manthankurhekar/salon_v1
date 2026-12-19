import type { AuthUser } from '@salonos/shared';
import { needsOnboarding, safeNext } from '@/auth/guards';

/**
 * Where to send an owner/staff user right after they log in (or when they open /biz/login while signed in).
 * - must change password first → /biz/change-password?next=<where they wanted to go>
 * - owner without a salon → /biz/onboarding
 * - otherwise → the safe `next` path, or /biz
 */
export function afterLoginPath(user: Pick<AuthUser, 'role' | 'salonId' | 'mustChangePassword'>, next: string | null | undefined): string {
  const target = safeNext(next, '/biz');
  // A login page as the target would loop back here.
  const dest = target.startsWith('/biz/login') ? '/biz' : target;
  if (user.mustChangePassword) {
    return dest === '/biz' ? '/biz/change-password' : `/biz/change-password?next=${encodeURIComponent(dest)}`;
  }
  if (needsOnboarding(user as AuthUser)) return '/biz/onboarding';
  return dest;
}

/** "0:27" for a resend countdown. */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export interface PasswordPairErrors {
  newPassword?: string;
  confirm?: string;
}

/** New password ≥ 8 characters and typed the same twice. */
export function checkNewPassword(newPassword: string, confirm: string): PasswordPairErrors {
  const e: PasswordPairErrors = {};
  if (newPassword.length < 8) e.newPassword = 'Use at least 8 characters';
  else if (newPassword.length > 128) e.newPassword = 'Use 128 characters or fewer';
  if (!e.newPassword && confirm !== newPassword) e.confirm = 'The two passwords are not the same';
  return e;
}

/** Error codes that belong under the 6-digit code boxes. */
export const OTP_ERROR_CODES = ['OTP_INVALID', 'OTP_EXPIRED', 'OTP_TOO_MANY_ATTEMPTS'] as const;
