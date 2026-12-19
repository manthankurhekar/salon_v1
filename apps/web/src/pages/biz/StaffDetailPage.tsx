import {
  DEFAULT_TIMEZONE,
  formatDateWithYear,
  formatIndianPhone,
  todayIn,
  type BreakRule,
  type ClashWarning,
  type ServiceDTO,
  type StaffDTO,
  type StaffWithClashes,
  type UpdateStaffBody,
} from '@salonos/shared';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarOff, Check, Copy, KeyRound, RefreshCw, Trash2, UserRound } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Avatar, BottomSheet, Button, EmptyState, ErrorState, Field, Input, Page, PageHeader, Skeleton, toast } from '@/components/ui';
import {
  BreaksEditor,
  ClashesNotice,
  conflictAppointmentsOf,
  fieldErrorsOf,
  formErrorMessage,
  FormError,
  fromWorkingHours,
  generateTempPassword,
  hasOpenDay,
  HoursEditor,
  isIndianMobile,
  looksLikeEmail,
  phoneForInput,
  PhoneInput,
  SectionCard,
  ServicePicker,
  setupKeys,
  StaffBasicsFields,
  Switch,
  toWorkingHours,
  useBizUser,
  useRefreshSalonData,
  useSalonServices,
  useStaffMember,
  validateBreaks,
  validateStaffBasics,
  validateWeek,
  type DayRow,
  type StaffBasicsErrors,
  type StaffBasicsValues,
} from '@/features/biz-setup';
import { ApiError, api } from '@/lib/api';

type Clashes = ClashWarning['clashes'];

/** Owner: one stylist. Profile, active, services they do, weekly schedule + breaks, leave, and their login. */
export default function StaffDetailPage() {
  const { id } = useParams();
  const { user, salonId } = useBizUser();
  const staffQ = useStaffMember(salonId, id);
  const servicesQ = useSalonServices(salonId);

  if (staffQ.isPending || (servicesQ.isPending && !servicesQ.isError)) {
    return (
      <Page>
        <PageHeader title={<Skeleton className="h-6 w-36" />} back="/biz/staff" />
        <div className="flex flex-col gap-4" role="status" aria-label="Loading">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-56 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      </Page>
    );
  }

  if (staffQ.isError) {
    const notFound = staffQ.error instanceof ApiError && staffQ.error.status === 404;
    return (
      <Page>
        <PageHeader title="Stylist" back="/biz/staff" />
        {notFound ? (
          <EmptyState
            icon={<UserRound />}
            title="This stylist was not found"
            text="They may have been removed, or the link is wrong."
            action={
              <Button asChild size="md">
                <Link to="/biz/staff">See all staff</Link>
              </Button>
            }
          />
        ) : (
          <ErrorState error={staffQ.error} onRetry={() => void staffQ.refetch()} retrying={staffQ.isFetching} />
        )}
      </Page>
    );
  }

  const staff = staffQ.data;
  const isMe = !!user && staff.userId === user.id;

  return (
    <Page>
      <PageHeader title={staff.name} subtitle={staff.title ?? (isMe ? 'You' : undefined)} back="/biz/staff" right={<Avatar initials={staff.initials} name={staff.name} size="lg" />} />
      {salonId && (
        <div className="grid grid-cols-1 gap-x-6">
          <ActiveSection salonId={salonId} staff={staff} />
          <ProfileSection key={`p-${staff.id}`} salonId={salonId} staff={staff} />
          {servicesQ.isError ? (
            <SectionCard title="Services they do">
              <ErrorState error={servicesQ.error} onRetry={() => void servicesQ.refetch()} />
            </SectionCard>
          ) : (
            <ServicesSection key={`s-${staff.id}`} salonId={salonId} staff={staff} services={servicesQ.data ?? []} />
          )}
          <ScheduleSection key={`h-${staff.id}`} salonId={salonId} staff={staff} />
          <LeaveSection salonId={salonId} staff={staff} />
          <LoginSection salonId={salonId} staff={staff} isMe={isMe} />
        </div>
      )}
    </Page>
  );
}

/** Save a stylist answer in both caches (detail + list), and refresh other screens that show stylists. */
function useStaffSaved(salonId: string) {
  const qc = useQueryClient();
  const refresh = useRefreshSalonData();
  return (staff: StaffDTO) => {
    qc.setQueryData(setupKeys.staffMember(salonId, staff.id), staff);
    qc.setQueryData<StaffDTO[]>(setupKeys.staff(salonId), (list) => list?.map((s) => (s.id === staff.id ? staff : s)));
    refresh(salonId);
  };
}

// ------------------------------------------------------------------ active

function ActiveSection({ salonId, staff }: { salonId: string; staff: StaffDTO }) {
  const saved = useStaffSaved(salonId);
  const [saving, setSaving] = useState(false);
  const [blocked, setBlocked] = useState<Clashes | null>(null);

  const toggle = async (active: boolean) => {
    setBlocked(null);
    setSaving(true);
    try {
      const body: UpdateStaffBody = { active };
      const updated = await api<StaffDTO>(`/biz/salons/${salonId}/staff/${staff.id}`, { method: 'PATCH', body });
      saved(updated);
      toast.success(active ? `${staff.name} can take bookings again` : `${staff.name} is now inactive`);
    } catch (err) {
      const appts = conflictAppointmentsOf(err);
      if (appts.length) setBlocked(appts);
      else toast.error(formErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SectionCard title="Status">
      <Switch
        checked={staff.active}
        onChange={(on) => void toggle(on)}
        disabled={saving}
        label={staff.active ? 'Active' : 'Inactive'}
        hint={staff.active ? 'Shown to customers and can take bookings.' : 'Hidden from customers. Old bookings stay.'}
      />
      {blocked && (
        <div className="mt-3">
          <ClashesNotice
            clashes={blocked}
            title={`${staff.name} still has ${blocked.length === 1 ? 'an upcoming booking' : `${blocked.length} upcoming bookings`}`}
            text={`Nothing was changed. Move or cancel ${blocked.length === 1 ? 'it' : 'them'} first, then try again.`}
            onDismiss={() => setBlocked(null)}
          />
        </div>
      )}
    </SectionCard>
  );
}

// ------------------------------------------------------------------ profile

function ProfileSection({ salonId, staff }: { salonId: string; staff: StaffDTO }) {
  const saved = useStaffSaved(salonId);
  const initial: StaffBasicsValues = { name: staff.name, title: staff.title ?? '', phone: phoneForInput(staff.phone) };
  const [values, setValues] = useState<StaffBasicsValues>(initial);
  const [errors, setErrors] = useState<StaffBasicsErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);

  const save = async () => {
    setFormError(null);
    const e = validateStaffBasics(values);
    if (!values.phone.trim() && staff.phone) e.phone = 'A saved number cannot be removed, only changed';
    setErrors(e);
    if (Object.keys(e).length) return;
    const body: UpdateStaffBody = {
      name: values.name.trim(),
      title: values.title.trim(),
      ...(values.phone.trim() ? { phone: values.phone.trim() } : {}),
    };
    setSaving(true);
    try {
      saved(await api<StaffDTO>(`/biz/salons/${salonId}/staff/${staff.id}`, { method: 'PATCH', body }));
      toast.success('Profile saved');
    } catch (err) {
      const fe = fieldErrorsOf(err);
      setErrors({ name: fe.name, title: fe.title, phone: fe.phone });
      if (!fe.name && !fe.title && !fe.phone) setFormError(formErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SectionCard
      title="Profile"
      footer={
        <>
          {dirty && (
            <Button variant="ghost" size="sm" onClick={() => { setValues(initial); setErrors({}); }} disabled={saving}>
              Undo
            </Button>
          )}
          <Button size="sm" onClick={() => void save()} loading={saving} disabled={!dirty}>
            Save profile
          </Button>
        </>
      }
    >
      <StaffBasicsFields value={values} onChange={setValues} errors={errors} disabled={saving} />
      <div className="mt-3">
        <FormError>{formError}</FormError>
      </div>
    </SectionCard>
  );
}

// ------------------------------------------------------------------ services

function ServicesSection({ salonId, staff, services }: { salonId: string; staff: StaffDTO; services: ServiceDTO[] }) {
  const saved = useStaffSaved(salonId);
  const [ids, setIds] = useState<string[]>(staff.serviceIds);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const dirty = [...ids].sort().join() !== [...staff.serviceIds].sort().join();

  const save = async () => {
    setError(undefined);
    setSaving(true);
    try {
      saved(await api<StaffDTO>(`/biz/salons/${salonId}/staff/${staff.id}`, { method: 'PATCH', body: { serviceIds: ids } }));
      toast.success('Services saved');
    } catch (err) {
      setError(fieldErrorsOf(err).serviceIds ?? formErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SectionCard
      title="Services they do"
      description="Customers can only pick this stylist for these services."
      footer={
        <>
          {dirty && (
            <Button variant="ghost" size="sm" onClick={() => setIds(staff.serviceIds)} disabled={saving}>
              Undo
            </Button>
          )}
          <Button size="sm" onClick={() => void save()} loading={saving} disabled={!dirty}>
            Save services
          </Button>
        </>
      }
    >
      <ServicePicker services={services} value={ids} onChange={setIds} error={error} disabled={saving} />
      {ids.length === 0 && services.length > 0 && <p className="mt-2 text-[13px] text-muted">With no services picked, nobody can book them online.</p>}
    </SectionCard>
  );
}

// ------------------------------------------------------------------ schedule (hours + breaks)

function ScheduleSection({ salonId, staff }: { salonId: string; staff: StaffDTO }) {
  const saved = useStaffSaved(salonId);
  const initialRows = fromWorkingHours(staff.workingHours);
  const [rows, setRows] = useState<DayRow[]>(initialRows);
  const [breaks, setBreaks] = useState<BreakRule[]>(staff.breaks.map((b) => ({ ...b, days: [...b.days] })));
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [breakErrors, setBreakErrors] = useState<Record<number, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [clashes, setClashes] = useState<Clashes>([]);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify({ rows, breaks }) !== JSON.stringify({ rows: initialRows, breaks: staff.breaks });

  const save = async () => {
    setFormError(null);
    const re = validateWeek(rows, 'end');
    const be = validateBreaks(breaks);
    setRowErrors(re);
    setBreakErrors(be);
    if (Object.keys(re).length || Object.keys(be).length) {
      setFormError('Please fix the times marked in red.');
      return;
    }
    if (!hasOpenDay(rows)) {
      setFormError('Turn on at least one working day, or make this stylist inactive instead.');
      return;
    }
    setSaving(true);
    try {
      const body = { workingHours: toWorkingHours(rows), breaks: breaks.map((b) => ({ ...b, label: b.label.trim() || 'Break' })) };
      const res = await api<StaffWithClashes>(`/biz/salons/${salonId}/staff/${staff.id}/schedule`, { method: 'PUT', body });
      saved(res.staff);
      setRows(fromWorkingHours(res.staff.workingHours));
      setBreaks(res.staff.breaks);
      setClashes(res.clashes);
      if (res.clashes.length) toast.warning('Schedule saved, but some bookings now clash');
      else toast.success('Schedule saved');
    } catch (err) {
      setFormError(formErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SectionCard
      title="Weekly schedule"
      description="When they work, their weekly days off, and breaks. Online booking follows this."
      footer={
        <>
          {dirty && (
            <Button
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={() => {
                setRows(initialRows);
                setBreaks(staff.breaks);
                setRowErrors({});
                setBreakErrors({});
              }}
            >
              Undo
            </Button>
          )}
          <Button size="sm" onClick={() => void save()} loading={saving} disabled={!dirty}>
            Save schedule
          </Button>
        </>
      }
    >
      <ClashesNotice clashes={clashes} what="the new schedule" onDismiss={() => setClashes([])} />
      <h3 className="mb-2 text-[15px] font-semibold">Working hours</h3>
      <HoursEditor mode="staff" value={rows} onChange={setRows} errors={rowErrors} disabled={saving} />
      <h3 className="mt-6 mb-2 text-[15px] font-semibold">Breaks</h3>
      <BreaksEditor value={breaks} onChange={setBreaks} errors={breakErrors} disabled={saving} />
      <div className="mt-3">
        <FormError>{formError}</FormError>
      </div>
    </SectionCard>
  );
}

// ------------------------------------------------------------------ leave

function LeaveSection({ salonId, staff }: { salonId: string; staff: StaffDTO }) {
  const saved = useStaffSaved(salonId);
  const today = todayIn(DEFAULT_TIMEZONE);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<{ from?: string; to?: string; reason?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [clashes, setClashes] = useState<Clashes>([]);
  /** "from|to" of the leave the warning is about, so removing that leave also clears the warning. */
  const [clashLeave, setClashLeave] = useState<string | null>(null);

  const upcoming = [...staff.timeOff].sort((a, b) => a.from.localeCompare(b.from));

  const add = async () => {
    setFormError(null);
    const e: typeof errors = {};
    if (!from) e.from = 'Pick the first day of leave';
    if (to && from && to < from) e.to = 'The last day must be on or after the first day';
    setErrors(e);
    if (Object.keys(e).length) return;
    setAdding(true);
    try {
      const res = await api<StaffWithClashes>(`/biz/salons/${salonId}/staff/${staff.id}/time-off`, {
        method: 'POST',
        body: { from, to: to || from, ...(reason.trim() ? { reason: reason.trim() } : {}) },
      });
      saved(res.staff);
      setClashes(res.clashes);
      setClashLeave(`${from}|${to || from}`);
      setFrom('');
      setTo('');
      setReason('');
      if (res.clashes.length) toast.warning('Leave added, but some bookings now clash');
      else toast.success('Leave added');
    } catch (err) {
      const fe = fieldErrorsOf(err);
      setErrors({ from: fe.from, to: fe.to, reason: fe.reason });
      if (!fe.from && !fe.to && !fe.reason) setFormError(formErrorMessage(err));
    } finally {
      setAdding(false);
    }
  };

  const remove = async (leave: StaffDTO['timeOff'][number]) => {
    setRemovingId(leave.id);
    try {
      saved(await api<StaffDTO>(`/biz/salons/${salonId}/staff/${staff.id}/time-off/${leave.id}`, { method: 'DELETE' }));
      if (clashLeave === `${leave.from}|${leave.to}`) setClashes([]);
      toast.success('Leave removed');
    } catch (err) {
      toast.error(formErrorMessage(err));
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <SectionCard title="Leave" description="Whole days off, like a holiday or sick day. They get no bookings on these days.">
      <ClashesNotice
        clashes={clashes}
        title={`${clashes.length} booking${clashes.length === 1 ? ' is' : 's are'} on these leave days`}
        onDismiss={() => setClashes([])}
      />
      {upcoming.length === 0 ? (
        <p className="mb-4 flex items-center gap-2 text-sm text-muted">
          <CalendarOff className="size-4" aria-hidden="true" /> No leave added.
        </p>
      ) : (
        <ul className="mb-4 divide-y divide-line rounded-2xl border border-line">
          {upcoming.map((t) => (
            <li key={t.id} className="flex min-h-14 items-center gap-3 py-2 pr-2 pl-4">
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium">
                  {t.from === t.to ? formatDateWithYear(t.from) : `${formatDateWithYear(t.from)} – ${formatDateWithYear(t.to)}`}
                </p>
                {t.reason && <p className="truncate text-[13px] text-muted">{t.reason}</p>}
                {t.to < today && <p className="text-[13px] text-subtle">Over</p>}
              </div>
              <Button variant="ghost" size="icon" aria-label={`Remove leave from ${formatDateWithYear(t.from)}`} loading={removingId === t.id} onClick={() => void remove(t)}>
                {removingId !== t.id && <Trash2 aria-hidden="true" />}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        noValidate
        className="grid grid-cols-2 gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <Field label="First day" error={errors.from} className="col-span-1">
          <Input type="date" min={today} value={from} onChange={(e) => setFrom(e.target.value)} disabled={adding} />
        </Field>
        <Field label="Last day" error={errors.to} hint="Empty = one day" className="col-span-1">
          <Input type="date" min={from || today} value={to} onChange={(e) => setTo(e.target.value)} disabled={adding} />
        </Field>
        <Field label="Reason" error={errors.reason} hint="Optional. Only you see this." className="col-span-2">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={120} placeholder="e.g. Family function" disabled={adding} />
        </Field>
        <div className="col-span-2">
          <FormError>{formError}</FormError>
        </div>
        <div className="col-span-2 flex justify-end">
          <Button type="submit" size="sm" variant="secondary" loading={adding}>
            Add leave
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}

// ------------------------------------------------------------------ login

function LoginSection({ salonId, staff, isMe }: { salonId: string; staff: StaffDTO; isMe: boolean }) {
  const saved = useStaffSaved(salonId);
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState(phoneForInput(staff.phone));
  const [email, setEmail] = useState('');
  const [tempPassword, setTempPassword] = useState('');
  const [errors, setErrors] = useState<{ phone?: string; email?: string; tempPassword?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** shown once after the login is made, then forgotten */
  const [created, setCreated] = useState<{ password: string; loginId: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const start = () => {
    setPhone(phoneForInput(staff.phone));
    setEmail('');
    setTempPassword(generateTempPassword());
    setErrors({});
    setFormError(null);
    setCreated(null);
    setCopied(false);
    setOpen(true);
  };

  const create = async () => {
    setFormError(null);
    const e: typeof errors = {};
    if (!isIndianMobile(phone)) e.phone = 'Enter their 10-digit mobile number';
    if (email.trim() && !looksLikeEmail(email)) e.email = 'Enter a valid email, or leave it empty';
    if (tempPassword.length < 8) e.tempPassword = 'At least 8 characters';
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      const updated = await api<StaffDTO>(`/biz/salons/${salonId}/staff/${staff.id}/login`, {
        method: 'POST',
        body: { phone: phone.trim(), ...(email.trim() ? { email: email.trim() } : {}), tempPassword },
      });
      saved(updated);
      setCreated({ password: tempPassword, loginId: email.trim() || formatIndianPhone(updated.phone ?? '') });
    } catch (err) {
      const fe = fieldErrorsOf(err);
      setErrors({ phone: fe.phone, email: fe.email, tempPassword: fe.tempPassword });
      if (!fe.phone && !fe.email && !fe.tempPassword) setFormError(formErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const copy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.password);
      setCopied(true);
      toast.success('Password copied');
    } catch {
      toast.error('Could not copy. Please write it down.');
    }
  };

  const closeSheet = (o: boolean) => {
    if (saving) return;
    setOpen(o);
    if (!o) {
      // Forget the temporary password as soon as the sheet closes.
      setCreated(null);
      setTempPassword('');
    }
  };

  return (
    <SectionCard title="Login" description="A login lets them see their own bookings on their phone.">
      {isMe ? (
        <p className="text-[15px] text-muted">This is you. You log in with your owner account.</p>
      ) : staff.hasLogin ? (
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-full bg-confirmed-bg text-confirmed-fg">
            <Check className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[15px] font-medium">{staff.name} has a login</p>
            {staff.phone && <p className="text-[13px] text-muted">Logs in with {formatIndianPhone(staff.phone)}</p>}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-start gap-3">
          <p className="text-[15px] text-muted">No login yet. You set a temporary password; they change it the first time they log in.</p>
          <Button size="sm" variant="secondary" onClick={start} disabled={!staff.active}>
            <KeyRound aria-hidden="true" /> Create login
          </Button>
          {!staff.active && <p className="text-[13px] text-muted">Turn them back on (Active) first.</p>}
        </div>
      )}

      <BottomSheet
        open={open}
        onOpenChange={closeSheet}
        title={created ? 'Login created' : `Create a login for ${staff.name}`}
        dismissible={!saving}
        footer={
          created ? (
            <Button size="md" onClick={() => closeSheet(false)}>
              Done
            </Button>
          ) : (
            <>
              <Button variant="outline" size="md" onClick={() => closeSheet(false)} disabled={saving}>
                Cancel
              </Button>
              <Button size="md" onClick={() => void create()} loading={saving}>
                Create login
              </Button>
            </>
          )
        }
      >
        {created ? (
          <div className="flex flex-col gap-4 pb-2">
            <p className="text-[15px] text-muted">
              Give {staff.name} these details. <strong className="text-ink">This password is shown only once.</strong> They must change it when
              they first log in at <span className="font-medium text-ink">/biz/login</span>.
            </p>
            <div className="rounded-2xl border border-line bg-bg p-4">
              <p className="text-[13px] text-muted">Log in with</p>
              <p className="text-[15px] font-semibold">{created.loginId}</p>
              <p className="mt-3 text-[13px] text-muted">Temporary password</p>
              <div className="mt-1 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-xl bg-white px-3 py-2.5 font-mono text-lg font-semibold tracking-wider select-all">
                  {created.password}
                </code>
                <Button variant={copied ? 'secondary' : 'primary'} size="sm" onClick={() => void copy()}>
                  {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />} {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <form
            noValidate
            className="flex flex-col gap-4 pb-2"
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
            <Field label="Their mobile number" required error={errors.phone} hint="They log in with this number.">
              <PhoneInput value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" disabled={saving} />
            </Field>
            <Field label="Email" error={errors.email} hint="Optional. They can also log in with it.">
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" placeholder="name@example.com" disabled={saving} />
            </Field>
            <Field label="Temporary password" required error={errors.tempPassword} hint="Made for you. You can type your own (8+ characters).">
              <Input
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                maxLength={128}
                className="font-mono"
                disabled={saving}
                suffix={
                  <button
                    type="button"
                    onClick={() => setTempPassword(generateTempPassword())}
                    aria-label="Make a new password"
                    className="-mr-2 inline-flex size-11 items-center justify-center rounded-full text-muted hover:text-ink"
                  >
                    <RefreshCw className="size-[18px]" aria-hidden="true" />
                  </button>
                }
              />
            </Field>
            <FormError>{formError}</FormError>
            <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
          </form>
        )}
      </BottomSheet>
    </SectionCard>
  );
}
