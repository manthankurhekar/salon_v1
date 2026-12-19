import { describe, expect, it } from 'vitest';
import { afterLoginPath, checkNewPassword, formatCountdown } from './authFlow';

const owner = { role: 'owner' as const, salonId: 'abc', mustChangePassword: false };

describe('afterLoginPath', () => {
  it('goes to /biz by default', () => {
    expect(afterLoginPath(owner, null)).toBe('/biz');
  });

  it('keeps a safe next path', () => {
    expect(afterLoginPath(owner, '/biz/calendar?date=2026-12-20')).toBe('/biz/calendar?date=2026-12-20');
  });

  it('ignores unsafe next paths', () => {
    expect(afterLoginPath(owner, '//evil.com')).toBe('/biz');
    expect(afterLoginPath(owner, 'https://evil.com')).toBe('/biz');
  });

  it('never sends back to the login page', () => {
    expect(afterLoginPath(owner, '/biz/login?next=%2Fbiz')).toBe('/biz');
  });

  it('sends an owner without a salon to onboarding', () => {
    expect(afterLoginPath({ ...owner, salonId: null }, '/biz/calendar')).toBe('/biz/onboarding');
  });

  it('does not send staff without a salon to onboarding', () => {
    expect(afterLoginPath({ role: 'staff', salonId: null, mustChangePassword: false }, null)).toBe('/biz');
  });

  it('asks for a new password first, keeping where they wanted to go', () => {
    const staff = { role: 'staff' as const, salonId: 's1', mustChangePassword: true };
    expect(afterLoginPath(staff, null)).toBe('/biz/change-password');
    expect(afterLoginPath(staff, '/biz/calendar')).toBe('/biz/change-password?next=%2Fbiz%2Fcalendar');
  });
});

describe('formatCountdown', () => {
  it('shows minutes and two-digit seconds', () => {
    expect(formatCountdown(27)).toBe('0:27');
    expect(formatCountdown(5)).toBe('0:05');
    expect(formatCountdown(65)).toBe('1:05');
    expect(formatCountdown(0)).toBe('0:00');
    expect(formatCountdown(-3)).toBe('0:00');
  });
});

describe('checkNewPassword', () => {
  it('needs at least 8 characters', () => {
    expect(checkNewPassword('short', 'short')).toEqual({ newPassword: 'Use at least 8 characters' });
  });
  it('needs both boxes to match', () => {
    expect(checkNewPassword('longenough', 'longenougX')).toEqual({ confirm: 'The two passwords are not the same' });
  });
  it('passes a good pair', () => {
    expect(checkNewPassword('longenough', 'longenough')).toEqual({});
  });
});
