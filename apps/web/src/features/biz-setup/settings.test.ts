import type { OwnerSalonDTO, PlanDTO, SalonSettings } from '@salonos/shared';
import { formatINR } from '@salonos/shared';
import { describe, expect, it } from 'vitest';
import {
  APPROVAL_TIMEOUT_PRESETS,
  buildProfilePatch,
  buildRulesPatch,
  cancelWindowLabel,
  minutesText,
  optionsWithCurrent,
  parseSettingsTab,
  planPriceText,
  plansToCompare,
  planStatusText,
  rulesFormFrom,
} from './settings';

const SETTINGS: SalonSettings = {
  bufferAfterMin: 0,
  minLeadTimeMin: 30,
  maxAdvanceDays: 30,
  autoConfirmOnline: true,
  approvalTimeoutMin: 60,
  cancellationWindowMin: 120,
  gstRateBps: 1800,
};

describe('parseSettingsTab', () => {
  it('reads known tabs and falls back to profile', () => {
    expect(parseSettingsTab('plan')).toBe('plan');
    expect(parseSettingsTab('HOURS')).toBe('hours');
    expect(parseSettingsTab('booking-rules')).toBe('rules');
    expect(parseSettingsTab(null)).toBe('profile');
    expect(parseSettingsTab('nope')).toBe('profile');
  });
});

describe('optionsWithCurrent', () => {
  it('keeps a current value that is not a preset, sorted, without repeats', () => {
    const opts = optionsWithCurrent(APPROVAL_TIMEOUT_PRESETS, 45, minutesText);
    expect(opts.map((o) => o.value)).toEqual([15, 30, 45, 60, 120, 240, 720, 1440]);
    expect(opts.find((o) => o.value === 45)?.label).toBe('45 min');
    expect(optionsWithCurrent([0, 60], 60, String).map((o) => o.value)).toEqual([0, 60]);
  });

  it('labels minutes in plain words', () => {
    expect(minutesText(60)).toBe('1 hour');
    expect(minutesText(90)).toBe('1 hr 30 min');
    expect(minutesText(1440)).toBe('1 day');
    expect(minutesText(2880)).toBe('2 days');
    expect(cancelWindowLabel(0)).toBe('The start time');
    expect(cancelWindowLabel(120)).toBe('2 hours before');
  });
});

describe('buildRulesPatch', () => {
  it('sends nothing when nothing changed', () => {
    const r = buildRulesPatch(rulesFormFrom(SETTINGS), SETTINGS);
    expect(r.settings).toEqual({});
    expect(r.errors).toEqual({});
  });

  it('turns GST percent into basis points and sends only changed keys', () => {
    const form = { ...rulesFormFrom(SETTINGS), gstPercent: '5', autoConfirmOnline: false };
    expect(buildRulesPatch(form, SETTINGS).settings).toEqual({ gstRateBps: 500, autoConfirmOnline: false });
    expect(buildRulesPatch({ ...form, gstPercent: '2.5' }, SETTINGS).settings?.gstRateBps).toBe(250);
  });

  it('shows 18% for 1800 bps in the form', () => {
    expect(rulesFormFrom(SETTINGS).gstPercent).toBe('18');
  });

  it('rejects a bad or too-high GST rate', () => {
    expect(buildRulesPatch({ ...rulesFormFrom(SETTINGS), gstPercent: 'abc' }, SETTINGS).settings).toBeNull();
    const high = buildRulesPatch({ ...rulesFormFrom(SETTINGS), gstPercent: '30' }, SETTINGS);
    expect(high.settings).toBeNull();
    expect(high.errors.gstPercent).toMatch(/28%/);
    expect(buildRulesPatch({ ...rulesFormFrom(SETTINGS), gstPercent: '28' }, SETTINGS).settings).toEqual({ gstRateBps: 2800 });
  });
});

describe('buildProfilePatch', () => {
  const salon = {
    name: 'Luxe',
    phone: '+912226000000',
    description: null,
    categories: ['Haircut', 'Beard'],
    address: { line1: 'Hill Road', area: 'Bandra West', city: 'Mumbai', state: 'Maharashtra', pincode: '400050' },
    location: { lat: 19.05, lng: 72.83 },
  } satisfies Pick<OwnerSalonDTO, 'name' | 'phone' | 'description' | 'categories' | 'address' | 'location'>;
  const form = {
    name: 'Luxe',
    phone: '+912226000000',
    description: '',
    categories: ['Beard', 'Haircut'] as OwnerSalonDTO['categories'],
    address: { ...salon.address },
    location: salon.location,
  };

  it('is empty when only the order of categories differs', () => {
    expect(buildProfilePatch(salon, form)).toEqual({});
  });

  it('trims and sends only changed parts', () => {
    const body = buildProfilePatch(salon, {
      ...form,
      name: '  Luxe Studio ',
      address: { ...salon.address, pincode: '400051' },
      location: { lat: 19.06, lng: 72.84 },
    });
    expect(body).toEqual({
      name: 'Luxe Studio',
      address: { ...salon.address, pincode: '400051' },
      location: { lat: 19.06, lng: 72.84 },
    });
  });
});

describe('plan text', () => {
  const tz = 'Asia/Kolkata';
  const now = new Date('2026-12-19T06:00:00Z');

  it('says when the trial ends, in salon time', () => {
    expect(planStatusText({ status: 'trial', currentPeriodEnd: '2027-01-02T13:33:03.703Z' }, tz, now)).toBe('Free trial until Sat, 2 Jan 2027');
    expect(planStatusText({ status: 'trial', currentPeriodEnd: '2026-12-01T00:00:00Z' }, tz, now)).toBe('Free trial ended on Tue, 1 Dec 2026');
    expect(planStatusText({ status: 'active', currentPeriodEnd: null }, tz, now)).toBe('Active');
    expect(planStatusText({ status: 'past_due', currentPeriodEnd: '2026-12-10T00:00:00Z' }, tz, now)).toBe('Payment due since Thu, 10 Dec 2026');
  });

  it('prices plans', () => {
    expect(planPriceText({ pricePaise: 0, period: 'monthly' }, formatINR)).toBe('No monthly fee');
    expect(planPriceText({ pricePaise: 99900, period: 'monthly' }, formatINR)).toBe('₹999 / month');
    expect(planPriceText({ pricePaise: 999900, period: 'yearly' }, formatINR)).toBe('₹9,999 / year');
  });

  it('compares active plans by sort order and keeps a retired current plan', () => {
    const base: PlanDTO = {
      id: 'a',
      code: 'free',
      name: 'Free',
      pricePaise: 0,
      period: 'monthly',
      trialDays: 0,
      features: { maxStaff: 3, maxServices: 20, onlineBooking: true, whatsappReminders: false, premiumAnalytics: false, featuredSlots: 0 },
      active: true,
      sortOrder: 1,
    };
    const pro = { ...base, id: 'b', code: 'pro', name: 'Pro', sortOrder: 2, pricePaise: 99900 };
    const old = { ...base, id: 'c', code: 'old', name: 'Old', sortOrder: 0, active: false };
    expect(plansToCompare({ plans: [pro, base, old], current: null }).map((p) => p.id)).toEqual(['a', 'b']);
    expect(plansToCompare({ plans: [pro, base], current: old }).map((p) => p.id)).toEqual(['c', 'a', 'b']);
  });
});
