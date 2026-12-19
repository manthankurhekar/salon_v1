import {
  DEFAULT_TIMEZONE,
  formatDateWithYear,
  formatINR,
  todayIn,
  type ClashWarning,
  type OwnerSalonDTO,
  type PlanDTO,
  type SalonSettings,
  type SalonWithClashes,
} from '@salonos/shared';
import { CalendarOff, Check, ExternalLink, Mail, MapPin, Minus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Page,
  PageHeader,
  PillTabs,
  Skeleton,
  toast,
} from '@/components/ui';
import { AreaPicker, type PickedLocation } from '@/features/biz-setup/AreaPicker';
import { fieldErrorsOf, formErrorMessage, pickFieldErrors } from '@/features/biz-setup/apiErrors';
import { ClashesNotice } from '@/features/biz-setup/ClashesNotice';
import { FormError, SectionCard, SelectBox, Switch } from '@/features/biz-setup/controls';
import { HoursEditor } from '@/features/biz-setup/HoursEditor';
import { fromOpeningHours, hasOpenDay, toOpeningHours, validateWeek, type DayRow } from '@/features/biz-setup/hours';
import {
  useBizUser,
  useOwnerSalon,
  useRefreshSalonData,
  useSalonPlan,
  useSetSalonCache,
} from '@/features/biz-setup/queries';
import {
  AddressFields,
  DetailsFields,
  validateAddress,
  validateDetails,
  type AddressValues,
  type DetailsValues,
} from '@/features/biz-setup/SalonFields';
import {
  ADVANCE_DAYS_PRESETS,
  advanceDaysLabel,
  APPROVAL_TIMEOUT_PRESETS,
  BUFFER_PRESETS,
  bufferLabel,
  buildProfilePatch,
  buildRulesPatch,
  CANCEL_WINDOW_PRESETS,
  cancelWindowLabel,
  dateOfInstant,
  LEAD_TIME_PRESETS,
  leadTimeLabel,
  minutesText,
  optionsWithCurrent,
  parseSettingsTab,
  PLAN_FEATURE_ROWS,
  planPriceText,
  plansToCompare,
  planStatusText,
  rulesFormFrom,
  sameValue,
  SETTINGS_TAB_LABELS,
  SETTINGS_TABS,
  type Option,
  type RulesForm,
  type SettingsTab,
} from '@/features/biz-setup/settings';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useWideScreen } from '@/features/biz-setup/useWideScreen';

const SUPPORT_EMAIL = 'support@salonos.dev';

/** Owner settings: profile, opening hours, holidays, booking rules and plan, one tab at a time (?tab=…). */
export default function SettingsPage() {
  const wide = useWideScreen();
  const { salonId } = useBizUser();
  const [params, setParams] = useSearchParams();
  const tab = parseSettingsTab(params.get('tab'));
  const salonQ = useOwnerSalon(salonId);

  const setTab = (t: SettingsTab) => {
    const next = new URLSearchParams(params);
    if (t === 'profile') next.delete('tab');
    else next.set('tab', t);
    setParams(next, { replace: true });
  };

  return (
    <Page>
      <PageHeader title="Settings" back={wide ? false : '/biz/more'} />
      {salonQ.isPending ? (
        <SettingsSkeleton />
      ) : salonQ.isError ? (
        <ErrorState title="Couldn't load your salon" error={salonQ.error} onRetry={() => void salonQ.refetch()} retrying={salonQ.isFetching} />
      ) : (
        <>
          <StatusCard salon={salonQ.data} />
          <PillTabs
            aria-label="Settings sections"
            size="sm"
            className="-mx-5 mb-5 px-5 md:mx-0 md:px-0"
            items={SETTINGS_TABS.map((t) => ({ value: t, label: SETTINGS_TAB_LABELS[t] }))}
            value={tab}
            onChange={setTab}
          />
          <div role="tabpanel" aria-label={SETTINGS_TAB_LABELS[tab]}>
            {/* key = salon id: a section's form starts from the saved salon and keeps its own edits after that. */}
            {tab === 'profile' && <ProfileSection key={salonQ.data.id} salon={salonQ.data} />}
            {tab === 'hours' && <HoursSection key={salonQ.data.id} salon={salonQ.data} />}
            {tab === 'holidays' && <HolidaysSection key={salonQ.data.id} salon={salonQ.data} />}
            {tab === 'rules' && <RulesSection key={salonQ.data.id} salon={salonQ.data} />}
            {tab === 'plan' && <PlanSection salonId={salonQ.data.id} tz={salonQ.data.timezone || DEFAULT_TIMEZONE} />}
          </div>
        </>
      )}
    </Page>
  );
}

function SettingsSkeleton() {
  return (
    <div role="status" aria-label="Loading settings">
      <Skeleton className="mb-4 h-20 w-full rounded-2xl" />
      <div className="mb-5 flex gap-2">
        {[24, 20, 24, 32, 16].map((w, i) => (
          <Skeleton key={i} className="h-11 rounded-full" style={{ width: `${w * 4}px` }} />
        ))}
      </div>
      <Skeleton className="mb-4 h-72 w-full rounded-2xl" />
      <Skeleton className="h-40 w-full rounded-2xl" />
    </div>
  );
}

function Pill({ tone, children }: { tone: 'live' | 'draft' | 'off'; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-[13px] font-semibold whitespace-nowrap',
        tone === 'live' && 'bg-confirmed-bg text-confirmed-fg',
        tone === 'draft' && 'bg-pending-bg text-pending-fg',
        tone === 'off' && 'bg-declined-bg text-declined-fg',
      )}
    >
      {children}
    </span>
  );
}

function StatusCard({ salon }: { salon: OwnerSalonDTO }) {
  if (salon.status === 'active') {
    return (
      <Card className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Pill tone="live">Live</Pill>
          <p className="min-w-0 truncate text-[15px] font-medium">{salon.name}</p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to={`/salons/${salon.slug}`} target="_blank" rel="noreferrer">
            See your salon page <ExternalLink aria-hidden="true" />
          </Link>
        </Button>
      </Card>
    );
  }
  if (salon.status === 'suspended') {
    return (
      <Card className="mb-4">
        <Pill tone="off">Suspended</Pill>
        <p className="mt-2 text-sm text-muted">
          Customers can't see or book your salon right now. Please email{' '}
          <a className="font-medium text-ink underline underline-offset-4" href={`mailto:${SUPPORT_EMAIL}`}>
            {SUPPORT_EMAIL}
          </a>
          .
        </p>
      </Card>
    );
  }
  return (
    <Card className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <Pill tone="draft">Draft</Pill>
        <p className="mt-1.5 text-sm text-muted">Not visible to customers yet. Finish setup and publish to go live.</p>
      </div>
      <Button asChild size="sm">
        <Link to="/biz/onboarding">Finish and publish</Link>
      </Button>
    </Card>
  );
}

/** Save / Undo row under a long form. It sticks above the tab bar only while there are unsaved changes. */
function SaveBar({ dirty, children }: { dirty: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        'z-10 mt-4 flex justify-end gap-3 rounded-2xl border border-line bg-white/95 p-3 backdrop-blur [&>*]:flex-1 md:[&>*]:flex-none',
        dirty && 'sticky bottom-[calc(var(--bottom-nav-h)+0.75rem)] shadow-[0_4px_16px_rgba(43,42,40,0.08)]',
      )}
    >
      {children}
    </div>
  );
}

// ================================================================== Profile

type ProfileErrors = Partial<Record<keyof DetailsValues, string>> & {
  address?: Partial<Record<keyof AddressValues, string>>;
  location?: string;
};

function detailsOf(s: OwnerSalonDTO): DetailsValues {
  return { name: s.name, phone: s.phone, description: s.description ?? '', categories: [...s.categories] };
}

function ProfileSection({ salon: initial }: { salon: OwnerSalonDTO }) {
  const setSalonCache = useSetSalonCache();
  const refresh = useRefreshSalonData();
  const [saved, setSaved] = useState(initial);
  const [details, setDetails] = useState<DetailsValues>(() => detailsOf(initial));
  const [address, setAddress] = useState<AddressValues>(() => ({ ...initial.address }));
  const [picked, setPicked] = useState<PickedLocation | null>(null);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const location = picked ? { lat: picked.lat, lng: picked.lng } : saved.location;
  const patch = buildProfilePatch(saved, { ...details, address, location });
  const dirty = Object.keys(patch).length > 0;

  const onPick = (p: PickedLocation) => {
    setPicked(p);
    setAddress((a) => ({ ...a, area: p.area || a.area, city: p.city || a.city, state: p.state || a.state }));
    setErrors((e) => ({ ...e, location: undefined }));
  };

  const reset = (s: OwnerSalonDTO) => {
    setSaved(s);
    setDetails(detailsOf(s));
    setAddress({ ...s.address });
    setPicked(null);
  };

  const save = async () => {
    setFormError(null);
    const de = validateDetails(details);
    const ae = validateAddress(address);
    const next: ProfileErrors = { ...de, ...(Object.keys(ae).length ? { address: ae } : {}) };
    if (!location) next.location = 'Set your salon location so customers nearby can find you';
    setErrors(next);
    if (Object.keys(de).length || Object.keys(ae).length || next.location) return;
    if (!dirty) return;
    setSaving(true);
    try {
      const updated = await api<OwnerSalonDTO>(`/biz/salons/${saved.id}`, { method: 'PATCH', body: patch });
      setSalonCache(updated);
      refresh(updated.id);
      reset(updated);
      toast.success('Salon profile saved');
    } catch (err) {
      const fe = fieldErrorsOf(err);
      const mapped: ProfileErrors = {
        name: fe.name,
        phone: fe.phone,
        description: fe.description,
        categories: fe.categories,
        address: pickFieldErrors(fe, 'address.'),
        location: fe['location.lat'] ?? fe['location.lng'] ?? fe.location,
      };
      if (fe.address && !Object.keys(mapped.address ?? {}).length) setFormError(fe.address);
      setErrors(mapped);
      const anyField = [mapped.name, mapped.phone, mapped.description, mapped.categories, mapped.location].some(Boolean) || Object.keys(mapped.address ?? {}).length > 0;
      if (!anyField) setFormError(formErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const saveBar = (
    <>
      {dirty && (
        <Button variant="outline" size="md" onClick={() => reset(saved)} disabled={saving}>
          Undo changes
        </Button>
      )}
      <Button size="md" onClick={() => void save()} loading={saving} disabled={!dirty}>
        Save profile
      </Button>
    </>
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <SectionCard title="Salon details" description="What customers see on your salon page.">
        <DetailsFields value={details} onChange={setDetails} errors={errors} disabled={saving} />
      </SectionCard>
      <SectionCard title="Address and location" description="Your pin decides who sees you in “near me” search.">
        <div className="flex flex-col gap-5">
          <AddressFields value={address} onChange={setAddress} errors={errors.address} disabled={saving} />
          <div className="border-t border-line pt-4">
            {saved.location && !picked && (
              <p className="mb-3 flex items-start gap-2 text-sm text-muted">
                <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>
                  Saved pin: <span className="tabular-nums">{saved.location.lat.toFixed(4)}, {saved.location.lng.toFixed(4)}</span>. Change it
                  below only if your salon moved.
                </span>
              </p>
            )}
            <AreaPicker value={picked} onChange={onPick} error={errors.location} />
          </div>
        </div>
      </SectionCard>
      <FormError>{formError}</FormError>
      <SaveBar dirty={dirty}>{saveBar}</SaveBar>
      <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
    </form>
  );
}

// ================================================================== Hours

function HoursSection({ salon: initial }: { salon: OwnerSalonDTO }) {
  const setSalonCache = useSetSalonCache();
  const refresh = useRefreshSalonData();
  const [saved, setSaved] = useState(initial);
  const [rows, setRows] = useState<DayRow[]>(() => fromOpeningHours(initial.openingHours));
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [clashes, setClashes] = useState<ClashWarning['clashes']>([]);
  const [saving, setSaving] = useState(false);

  const dirty = !sameValue(toOpeningHours(rows), fromOpeningHoursSorted(saved));
  const live = saved.status === 'active';
  const allClosed = !hasOpenDay(rows);

  const save = async () => {
    setFormError(null);
    const e = validateWeek(rows);
    setErrors(e);
    if (Object.keys(e).length) return;
    if (allClosed && live) {
      setFormError('Your salon is live, so keep at least one day open. To close for a few days, add holidays instead.');
      return;
    }
    setSaving(true);
    try {
      const res = await api<SalonWithClashes>(`/biz/salons/${saved.id}/hours`, { method: 'PUT', body: { openingHours: toOpeningHours(rows) } });
      setSalonCache(res.salon);
      refresh(res.salon.id);
      setSaved(res.salon);
      setRows(fromOpeningHours(res.salon.openingHours));
      setClashes(res.clashes);
      if (res.clashes.length) toast.warning(`Hours saved. ${res.clashes.length} booking${res.clashes.length === 1 ? '' : 's'} need${res.clashes.length === 1 ? 's' : ''} a look.`);
      else toast.success('Opening hours saved');
    } catch (err) {
      const fe = fieldErrorsOf(err);
      const perDay: Record<number, string> = {};
      for (const [path, msg] of Object.entries(fe)) {
        const m = /^openingHours\.(\d+)/.exec(path);
        if (m) {
          const day = toOpeningHours(rows)[Number(m[1])]?.day;
          if (day !== undefined) perDay[day] = msg;
        }
      }
      setErrors(perDay);
      if (!Object.keys(perDay).length) setFormError(formErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <ClashesNotice clashes={clashes} what="the new opening hours" tz={saved.timezone} onDismiss={() => setClashes([])} />
      <SectionCard
        title="Opening hours"
        description="Customers can only book inside these hours. Each stylist's own hours are set on the Staff page."
      >
        <HoursEditor value={rows} onChange={setRows} errors={errors} mode="salon" disabled={saving} />
        {allClosed && (
          <p role="alert" className="mt-3 rounded-xl bg-pending-bg px-3.5 py-2.5 text-sm text-pending-fg">
            {live
              ? 'Every day is closed. A live salon needs at least one open day.'
              : 'Every day is closed. You need at least one open day before you can publish.'}
          </p>
        )}
        {formError && (
          <div className="mt-3">
            <FormError>{formError}</FormError>
          </div>
        )}
        <p className="mt-4 text-[13px] text-muted">
          Changing hours never cancels a booking. If a booking falls outside the new hours, we list it so you can move it.
        </p>
      </SectionCard>
      <SaveBar dirty={dirty}>
        {dirty && (
          <Button
            variant="outline"
            size="md"
            onClick={() => {
              setRows(fromOpeningHours(saved.openingHours));
              setErrors({});
              setFormError(null);
            }}
            disabled={saving}
          >
            Undo changes
          </Button>
        )}
        <Button size="md" onClick={() => void save()} loading={saving} disabled={!dirty}>
          Save hours
        </Button>
      </SaveBar>
    </>
  );
}

function fromOpeningHoursSorted(s: OwnerSalonDTO) {
  return toOpeningHours(fromOpeningHours(s.openingHours));
}

// ================================================================== Holidays

function HolidaysSection({ salon: initial }: { salon: OwnerSalonDTO }) {
  const setSalonCache = useSetSalonCache();
  const refresh = useRefreshSalonData();
  const [saved, setSaved] = useState(initial);
  const tz = saved.timezone || DEFAULT_TIMEZONE;
  const today = todayIn(tz);
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<{ date?: string; reason?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [clashes, setClashes] = useState<ClashWarning['clashes']>([]);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  const holidays = [...saved.holidays].sort((a, b) => a.date.localeCompare(b.date));
  const upcoming = holidays.filter((h) => h.date >= today);
  const past = holidays.filter((h) => h.date < today);

  const apply = (s: OwnerSalonDTO) => {
    setSalonCache(s);
    refresh(s.id);
    setSaved(s);
  };

  const add = async () => {
    setFormError(null);
    if (!date) {
      setErrors({ date: 'Pick a date' });
      return;
    }
    if (date < today) {
      setErrors({ date: 'This date is in the past' });
      return;
    }
    setErrors({});
    setAdding(true);
    try {
      const body = { date, ...(reason.trim() ? { reason: reason.trim() } : {}) };
      const res = await api<SalonWithClashes>(`/biz/salons/${saved.id}/holidays`, { method: 'POST', body });
      apply(res.salon);
      setClashes(res.clashes);
      setDate('');
      setReason('');
      if (res.clashes.length) toast.warning(`Holiday added. ${res.clashes.length} booking${res.clashes.length === 1 ? '' : 's'} on that day.`);
      else toast.success(`Closed on ${formatDateWithYear(body.date)}`);
    } catch (err) {
      const fe = fieldErrorsOf(err);
      if (fe.date || fe.reason) setErrors({ date: fe.date, reason: fe.reason });
      else if (err instanceof Error && /already a holiday/i.test(err.message)) setErrors({ date: 'This day is already a holiday' });
      else setFormError(formErrorMessage(err));
    } finally {
      setAdding(false);
    }
  };

  const remove = async (d: string) => {
    setRemoving(d);
    try {
      const s = await api<OwnerSalonDTO>(`/biz/salons/${saved.id}/holidays/${d}`, { method: 'DELETE' });
      apply(s);
      toast.success(`${formatDateWithYear(d)} is a normal day again`);
    } catch (err) {
      toast.error(formErrorMessage(err));
    } finally {
      setRemoving(null);
    }
  };

  return (
    <>
      <ClashesNotice clashes={clashes} what="your open days" tz={tz} onDismiss={() => setClashes([])} />
      <SectionCard title="Add a holiday" description="The salon is closed all day. Customers can't book that day.">
        <form
          className="flex flex-col gap-4 md:flex-row md:items-start"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <Field label="Date" required error={errors.date} className="md:w-52">
            <Input
              type="date"
              value={date}
              min={today}
              onChange={(e) => {
                setDate(e.target.value);
                setErrors((x) => ({ ...x, date: undefined }));
              }}
              disabled={adding}
            />
          </Field>
          <Field label="Reason" error={errors.reason} hint="Optional, e.g. Diwali" className="md:flex-1">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={120} placeholder="e.g. Diwali" disabled={adding} />
          </Field>
          <Button type="submit" size="md" loading={adding} className="md:mt-[26px]">
            Add holiday
          </Button>
        </form>
        {formError && (
          <div className="mt-3">
            <FormError>{formError}</FormError>
          </div>
        )}
      </SectionCard>

      <SectionCard title="Upcoming holidays">
        {upcoming.length === 0 ? (
          <EmptyState icon={<CalendarOff />} title="No holidays planned" text="Add a date above when the salon will be closed." className="py-8" />
        ) : (
          <HolidayList items={upcoming} removing={removing} onRemove={(d) => void remove(d)} />
        )}
      </SectionCard>

      {past.length > 0 && (
        <SectionCard title="Past holidays" description="Kept for your records.">
          <HolidayList items={past} removing={removing} onRemove={(d) => void remove(d)} muted />
        </SectionCard>
      )}
    </>
  );
}

function HolidayList({
  items,
  removing,
  onRemove,
  muted,
}: {
  items: OwnerSalonDTO['holidays'];
  removing: string | null;
  onRemove: (date: string) => void;
  muted?: boolean;
}) {
  return (
    <ul className="-my-2 divide-y divide-line">
      {items.map((h) => (
        <li key={h.date} className="flex min-h-14 items-center justify-between gap-3 py-2">
          <div className={cn('min-w-0', muted && 'text-muted')}>
            <p className="text-[15px] font-medium">{formatDateWithYear(h.date)}</p>
            {h.reason && <p className="truncate text-sm text-muted">{h.reason}</p>}
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onRemove(h.date)}
            loading={removing === h.date}
            disabled={removing !== null && removing !== h.date}
            aria-label={`Remove holiday on ${formatDateWithYear(h.date)}`}
          >
            {removing !== h.date && <Trash2 aria-hidden="true" />} Remove
          </Button>
        </li>
      ))}
    </ul>
  );
}

// ================================================================== Booking rules

function RuleSelect({
  label,
  hint,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  hint: string;
  value: number;
  options: Option[];
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  return (
    <Field label={label} hint={hint}>
      <SelectBox value={String(value)} onChange={(e) => onChange(Number(e.target.value))} disabled={disabled}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </SelectBox>
    </Field>
  );
}

function RulesSection({ salon: initial }: { salon: OwnerSalonDTO }) {
  const setSalonCache = useSetSalonCache();
  const refresh = useRefreshSalonData();
  const [saved, setSaved] = useState<SalonSettings>(initial.settings);
  const [form, setForm] = useState<RulesForm>(() => rulesFormFrom(initial.settings));
  const [errors, setErrors] = useState<Partial<Record<keyof SalonSettings | 'gstPercent', string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof RulesForm>(k: K, v: RulesForm[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const check = buildRulesPatch(form, saved);
  const dirty = check.settings === null || Object.keys(check.settings).length > 0;

  const save = async () => {
    setFormError(null);
    const { settings, errors: localErrors } = buildRulesPatch(form, saved);
    setErrors(localErrors);
    if (!settings || Object.keys(settings).length === 0) return;
    setSaving(true);
    try {
      const updated = await api<OwnerSalonDTO>(`/biz/salons/${initial.id}`, { method: 'PATCH', body: { settings } });
      setSalonCache(updated);
      refresh(updated.id);
      setSaved(updated.settings);
      setForm(rulesFormFrom(updated.settings));
      toast.success('Booking rules saved');
    } catch (err) {
      const fe = pickFieldErrors(fieldErrorsOf(err), 'settings.');
      const mapped = { ...fe, gstPercent: fe.gstRateBps } as Partial<Record<keyof SalonSettings | 'gstPercent', string>>;
      setErrors(mapped);
      if (!Object.keys(fe).length) setFormError(formErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <SectionCard title="Online booking requests">
        <div className="flex flex-col gap-4">
          <Switch
            checked={form.autoConfirmOnline}
            onChange={(on) => set('autoConfirmOnline', on)}
            label="Confirm online bookings automatically"
            hint={
              form.autoConfirmOnline
                ? 'New online bookings are confirmed at once.'
                : 'You accept or reject each new online booking on the Today screen.'
            }
            disabled={saving}
          />
          {!form.autoConfirmOnline && (
            <RuleSelect
              label="If you don't answer a request, reject it after"
              hint="The customer is told, and the time is freed for others."
              value={form.approvalTimeoutMin}
              options={optionsWithCurrent(APPROVAL_TIMEOUT_PRESETS, form.approvalTimeoutMin, minutesText)}
              onChange={(n) => set('approvalTimeoutMin', n)}
              disabled={saving}
            />
          )}
          {errors.approvalTimeoutMin && <p className="text-[13px] font-medium text-danger">{errors.approvalTimeoutMin}</p>}
        </div>
      </SectionCard>

      <SectionCard title="When customers can book">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <RuleSelect
            label="Book at least this long ahead"
            hint="Stops last-minute online bookings you can't prepare for."
            value={form.minLeadTimeMin}
            options={optionsWithCurrent(LEAD_TIME_PRESETS, form.minLeadTimeMin, leadTimeLabel)}
            onChange={(n) => set('minLeadTimeMin', n)}
            disabled={saving}
          />
          <RuleSelect
            label="Book up to this far ahead"
            hint="How many days of your calendar customers can see."
            value={form.maxAdvanceDays}
            options={optionsWithCurrent(ADVANCE_DAYS_PRESETS, form.maxAdvanceDays, advanceDaysLabel)}
            onChange={(n) => set('maxAdvanceDays', n)}
            disabled={saving}
          />
          <RuleSelect
            label="Clean-up time after each booking"
            hint="The stylist stays free for this long after every service."
            value={form.bufferAfterMin}
            options={optionsWithCurrent(BUFFER_PRESETS, form.bufferAfterMin, bufferLabel)}
            onChange={(n) => set('bufferAfterMin', n)}
            disabled={saving}
          />
          <RuleSelect
            label="Customers can cancel or move a booking until"
            hint="After this, only you can cancel or move it."
            value={form.cancellationWindowMin}
            options={optionsWithCurrent(CANCEL_WINDOW_PRESETS, form.cancellationWindowMin, cancelWindowLabel)}
            onChange={(n) => set('cancellationWindowMin', n)}
            disabled={saving}
          />
        </div>
        {(errors.minLeadTimeMin || errors.maxAdvanceDays || errors.bufferAfterMin || errors.cancellationWindowMin) && (
          <p className="mt-3 text-[13px] font-medium text-danger">
            {errors.minLeadTimeMin || errors.maxAdvanceDays || errors.bufferAfterMin || errors.cancellationWindowMin}
          </p>
        )}
      </SectionCard>

      <SectionCard title="Tax">
        <Field label="GST rate" error={errors.gstPercent} hint="Added to every invoice. Use 0 if you don't charge GST.">
          <Input
            value={form.gstPercent}
            onChange={(e) => set('gstPercent', e.target.value)}
            inputMode="decimal"
            suffix="%"
            maxLength={5}
            placeholder="18"
            wrapperClassName="md:max-w-48"
            disabled={saving}
          />
        </Field>
      </SectionCard>

      <FormError>{formError}</FormError>
      <SaveBar dirty={dirty}>
        {dirty && (
          <Button
            variant="outline"
            size="md"
            onClick={() => {
              setForm(rulesFormFrom(saved));
              setErrors({});
            }}
            disabled={saving}
          >
            Undo changes
          </Button>
        )}
        <Button type="submit" size="md" loading={saving} disabled={!dirty}>
          Save rules
        </Button>
      </SaveBar>
    </form>
  );
}

// ================================================================== Plan

function PlanSection({ salonId, tz }: { salonId: string; tz: string }) {
  const planQ = useSalonPlan(salonId);

  if (planQ.isPending) {
    return (
      <div role="status" aria-label="Loading your plan">
        <Skeleton className="mb-4 h-36 w-full rounded-2xl" />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Skeleton className="h-64 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    );
  }
  if (planQ.isError) {
    return <ErrorState title="Couldn't load your plan" error={planQ.error} onRetry={() => void planQ.refetch()} retrying={planQ.isFetching} />;
  }

  const { current, subscription, featuredUntil } = planQ.data;
  const plans = plansToCompare(planQ.data);
  const featuredActive = featuredUntil !== null && new Date(featuredUntil).getTime() > Date.now();

  return (
    <>
      <SectionCard title="Your plan">
        {current ? (
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-2xl font-bold tracking-tight">{current.name}</p>
              <p className="text-lg font-semibold tabular-nums">{planPriceText(current, formatINR)}</p>
            </div>
            <p className="mt-1 text-[15px] text-muted">{planStatusText(subscription, tz)}</p>
            {featuredActive && (
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-confirmed-bg px-3 py-1 text-sm font-medium text-confirmed-fg">
                <Check className="size-4" aria-hidden="true" /> Featured listing until {dateOfInstant(featuredUntil, tz)}
              </p>
            )}
          </div>
        ) : (
          <p className="text-[15px] text-muted">You are not on a plan yet. All basic features work while we set this up.</p>
        )}
        <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-bg px-3.5 py-3 text-sm text-muted">
          <Mail className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            To change your plan, email us at{' '}
            <a className="font-medium text-ink underline underline-offset-4" href={`mailto:${SUPPORT_EMAIL}?subject=Change%20my%20plan`}>
              {SUPPORT_EMAIL}
            </a>
            . Changing plans in the app is coming soon.
          </p>
        </div>
      </SectionCard>

      <h2 className="mt-6 mb-3 text-lg font-semibold tracking-tight">Compare plans</h2>
      {plans.length === 0 ? (
        <EmptyState title="No plans to show" text="Plans will appear here once they are set up." />
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {plans.map((p) => (
            <PlanCard key={p.id} plan={p} isCurrent={p.id === current?.id} />
          ))}
        </ul>
      )}
    </>
  );
}

function PlanCard({ plan, isCurrent }: { plan: PlanDTO; isCurrent: boolean }) {
  return (
    <li>
      <Card className={cn('h-full', isCurrent && 'border-ink ring-1 ring-ink')} aria-current={isCurrent || undefined}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-lg font-bold">{plan.name}</p>
            <p className="text-[15px] font-semibold tabular-nums text-muted">{planPriceText(plan, formatINR)}</p>
          </div>
          {isCurrent && <Pill tone="live">Your plan</Pill>}
        </div>
        {plan.trialDays > 0 && <p className="mt-1 text-[13px] text-muted">{plan.trialDays}-day free trial</p>}
        <dl className="mt-3 divide-y divide-line border-t border-line">
          {PLAN_FEATURE_ROWS.map((row) => {
            const raw = plan.features[row.key];
            const text = row.format(raw);
            const no = text === 'No';
            return (
              <div key={row.key} className="flex min-h-10 items-center justify-between gap-3 py-1.5 text-sm">
                <dt className="text-muted">{row.label}</dt>
                <dd className={cn('flex items-center gap-1 font-medium', no ? 'text-subtle' : 'text-ink')}>
                  {no ? <Minus className="size-4" aria-hidden="true" /> : typeof raw === 'boolean' ? <Check className="size-4" aria-hidden="true" /> : null}
                  {text}
                </dd>
              </div>
            );
          })}
        </dl>
      </Card>
    </li>
  );
}
