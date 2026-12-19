import {
  formatDateWithYear,
  todayIn,
  utcToZoned,
  type OwnerSalonDTO,
  type PlanDTO,
  type SalonPlanDTO,
  type SalonSettings,
  type UpdateSalonBody,
} from '@salonos/shared';
import { bpsToPercentInput, parsePercentToBps } from './forms';

/* Pure helpers for the Settings screen (tabs, booking rules form, plan text). */

export const SETTINGS_TABS = ['profile', 'hours', 'holidays', 'rules', 'plan'] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

export const SETTINGS_TAB_LABELS: Record<SettingsTab, string> = {
  profile: 'Profile',
  hours: 'Hours',
  holidays: 'Holidays',
  rules: 'Booking rules',
  plan: 'Plan',
};

/** "?tab=plan" → 'plan'. Unknown or missing → 'profile'. Accepts a few friendly aliases. */
export function parseSettingsTab(raw: string | null | undefined): SettingsTab {
  const v = (raw ?? '').trim().toLowerCase();
  if ((SETTINGS_TABS as readonly string[]).includes(v)) return v as SettingsTab;
  if (v === 'booking-rules' || v === 'booking' || v === 'settings') return 'rules';
  if (v === 'opening-hours') return 'hours';
  if (v === 'holiday') return 'holidays';
  return 'profile';
}

// ------------------------------------------------------------------ option lists

export interface Option {
  value: number;
  label: string;
}

/** 0 → "0 min", 45 → "45 min", 60 → "1 hour", 90 → "1 hr 30 min", 1440 → "1 day", 2880 → "2 days". */
export function minutesText(min: number): string {
  if (min > 0 && min % 1440 === 0) {
    const d = min / 1440;
    return `${d} ${d === 1 ? 'day' : 'days'}`;
  }
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (m === 0) return `${h} ${h === 1 ? 'hour' : 'hours'}`;
  return `${h} hr ${m} min`;
}

/** Preset values plus the current one (so a value set elsewhere is never lost), sorted, no repeats. */
export function optionsWithCurrent(presets: readonly number[], current: number | null | undefined, label: (n: number) => string): Option[] {
  const values = new Set(presets);
  if (typeof current === 'number' && Number.isFinite(current)) values.add(current);
  return [...values].sort((a, b) => a - b).map((value) => ({ value, label: label(value) }));
}

export const APPROVAL_TIMEOUT_PRESETS = [15, 30, 60, 120, 240, 720, 1440] as const;
export const LEAD_TIME_PRESETS = [0, 15, 30, 60, 120, 240, 1440] as const;
export const ADVANCE_DAYS_PRESETS = [7, 14, 30, 60, 90] as const;
export const BUFFER_PRESETS = [0, 5, 10, 15, 30, 45, 60] as const;
export const CANCEL_WINDOW_PRESETS = [0, 60, 120, 240, 720, 1440, 2880] as const;

export const leadTimeLabel = (n: number) => (n === 0 ? 'Any time (no wait)' : minutesText(n));
export const advanceDaysLabel = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
export const bufferLabel = (n: number) => (n === 0 ? 'No clean-up time' : minutesText(n));
export const cancelWindowLabel = (n: number) => (n === 0 ? 'The start time' : `${minutesText(n)} before`);

// ------------------------------------------------------------------ booking rules form

export interface RulesForm {
  autoConfirmOnline: boolean;
  approvalTimeoutMin: number;
  minLeadTimeMin: number;
  maxAdvanceDays: number;
  bufferAfterMin: number;
  cancellationWindowMin: number;
  /** GST rate as typed, in percent ("18", "5", "0") */
  gstPercent: string;
}

export function rulesFormFrom(s: SalonSettings): RulesForm {
  return {
    autoConfirmOnline: s.autoConfirmOnline,
    approvalTimeoutMin: s.approvalTimeoutMin,
    minLeadTimeMin: s.minLeadTimeMin,
    maxAdvanceDays: s.maxAdvanceDays,
    bufferAfterMin: s.bufferAfterMin,
    cancellationWindowMin: s.cancellationWindowMin,
    gstPercent: bpsToPercentInput(s.gstRateBps),
  };
}

export const MAX_GST_BPS = 2800;

/**
 * Checks the form and returns only the settings that changed (the API merges settings key by key).
 * GST is typed in percent and sent in basis points (18% → 1800).
 */
export function buildRulesPatch(
  form: RulesForm,
  current: SalonSettings,
): { settings: NonNullable<UpdateSalonBody['settings']> | null; errors: Partial<Record<'gstPercent', string>> } {
  const errors: Partial<Record<'gstPercent', string>> = {};
  const gstRateBps = parsePercentToBps(form.gstPercent);
  if (gstRateBps === null) errors.gstPercent = 'Enter a number like 0, 5, 12 or 18';
  else if (gstRateBps > MAX_GST_BPS) errors.gstPercent = 'GST can be at most 28%';
  if (gstRateBps === null || errors.gstPercent) return { settings: null, errors };

  const next: SalonSettings = {
    autoConfirmOnline: form.autoConfirmOnline,
    approvalTimeoutMin: form.approvalTimeoutMin,
    minLeadTimeMin: form.minLeadTimeMin,
    maxAdvanceDays: form.maxAdvanceDays,
    bufferAfterMin: form.bufferAfterMin,
    cancellationWindowMin: form.cancellationWindowMin,
    gstRateBps,
  };
  const changed: Partial<SalonSettings> = {};
  for (const key of Object.keys(next) as Array<keyof SalonSettings>) {
    if (next[key] !== current[key]) (changed as Record<string, unknown>)[key] = next[key];
  }
  return { settings: changed, errors };
}

// ------------------------------------------------------------------ profile

/** True when two plain JSON-like values are the same (used for "nothing changed" on Save buttons). */
export function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Only the profile parts that differ from the saved salon (empty object = nothing to save). */
export function buildProfilePatch(
  salon: Pick<OwnerSalonDTO, 'name' | 'phone' | 'description' | 'categories' | 'address' | 'location'>,
  form: {
    name: string;
    phone: string;
    description: string;
    categories: OwnerSalonDTO['categories'];
    address: OwnerSalonDTO['address'];
    location: { lat: number; lng: number } | null;
  },
): UpdateSalonBody {
  const body: UpdateSalonBody = {};
  const name = form.name.trim();
  const phone = form.phone.trim();
  const description = form.description.trim();
  if (name !== salon.name) body.name = name;
  if (phone !== salon.phone) body.phone = phone;
  if (description !== (salon.description ?? '')) body.description = description;
  if (!sameValue([...form.categories].sort(), [...salon.categories].sort())) body.categories = form.categories;
  const address = {
    line1: form.address.line1.trim(),
    area: form.address.area.trim(),
    city: form.address.city.trim(),
    state: form.address.state.trim(),
    pincode: form.address.pincode.trim(),
  };
  if (!sameValue(address, salon.address)) body.address = address;
  if (form.location && !sameValue(form.location, salon.location)) body.location = form.location;
  return body;
}

// ------------------------------------------------------------------ plan

const STATUS_WORDS: Record<SalonPlanDTO['subscription']['status'], string> = {
  trial: 'Free trial',
  active: 'Active',
  past_due: 'Payment due',
  cancelled: 'Cancelled',
};

/** "2027-01-02T13:33:03Z" → "Sat, 2 Jan 2027" in salon time. */
export function dateOfInstant(iso: string, tz: string): string {
  return formatDateWithYear(utcToZoned(iso, tz).date);
}

/**
 * Plain words for the subscription: "Free trial until Sat, 2 Jan 2027", "Active, renews on …",
 * "Payment due since …", "Cancelled, ends on …". Past end dates read "ended on".
 */
export function planStatusText(sub: SalonPlanDTO['subscription'], tz: string, now: Date = new Date()): string {
  const words = STATUS_WORDS[sub.status] ?? sub.status;
  if (!sub.currentPeriodEnd) return words;
  const when = dateOfInstant(sub.currentPeriodEnd, tz);
  const ended = utcToZoned(sub.currentPeriodEnd, tz).date < todayIn(tz, now);
  switch (sub.status) {
    case 'trial':
      return ended ? `Free trial ended on ${when}` : `Free trial until ${when}`;
    case 'active':
      return ended ? `Active, period ended on ${when}` : `Active, renews on ${when}`;
    case 'past_due':
      return `Payment due since ${when}`;
    case 'cancelled':
      return ended ? `Cancelled, ended on ${when}` : `Cancelled, ends on ${when}`;
    default:
      return words;
  }
}

/** "₹999 / month", "Free". */
export function planPriceText(plan: Pick<PlanDTO, 'pricePaise' | 'period'>, format: (paise: number) => string): string {
  if (plan.pricePaise === 0) return 'No monthly fee';
  return `${format(plan.pricePaise)} / ${plan.period === 'yearly' ? 'year' : 'month'}`;
}

/** Rows of the plan comparison table. A negative limit means "no limit". */
export const PLAN_FEATURE_ROWS: ReadonlyArray<{ key: keyof PlanDTO['features']; label: string; format: (v: number | boolean) => string }> = [
  { key: 'maxStaff', label: 'Stylists', format: (v) => limitText(v) },
  { key: 'maxServices', label: 'Services', format: (v) => limitText(v) },
  { key: 'onlineBooking', label: 'Online booking', format: (v) => yesNo(v) },
  { key: 'whatsappReminders', label: 'WhatsApp reminders', format: (v) => yesNo(v) },
  { key: 'premiumAnalytics', label: 'Sales reports', format: (v) => yesNo(v) },
  { key: 'featuredSlots', label: 'Featured listing', format: (v) => (typeof v === 'number' && v > 0 ? `${v} slot${v === 1 ? '' : 's'}` : 'No') },
];

function limitText(v: number | boolean): string {
  if (typeof v !== 'number') return String(v);
  return v < 0 ? 'No limit' : `Up to ${v}`;
}

function yesNo(v: number | boolean): string {
  return v ? 'Yes' : 'No';
}

/** Plans to compare: active ones by sort order, plus the current plan even if it is no longer offered. */
export function plansToCompare(data: Pick<SalonPlanDTO, 'plans' | 'current'>): PlanDTO[] {
  const list = data.plans.filter((p) => p.active || p.id === data.current?.id);
  if (data.current && !list.some((p) => p.id === data.current!.id)) list.push(data.current);
  return list.sort((a, b) => a.sortOrder - b.sortOrder || a.pricePaise - b.pricePaise);
}
