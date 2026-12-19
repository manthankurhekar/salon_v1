import { formatINR, type AppointmentDTO, type CouponCheckDTO, type SalonDetail } from '@salonos/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Scissors, Store, Tag } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useCustomerAuth } from '@/auth';
import {
  Button,
  Card,
  ConfirmBar,
  EmptyState,
  ErrorState,
  Input,
  Page,
  PageHeader,
  Skeleton,
  toast,
} from '@/components/ui';
import {
  BookingSummary,
  customerKeys,
  formatDuration,
  formatTimeRange,
  IdempotencyKeeper,
  isUnclearFailure,
  OtpSheet,
  parseIdList,
  ServiceList,
  ServiceListSkeleton,
  SlotPicker,
  StepBar,
  StylistPicker,
  stylistsForServices,
  summarizeServices,
  useCustomerLocation,
  useSalon,
  useSalonServices,
  useSalonStaff,
  type StylistChoice,
} from '@/features/customer';
import { api, ApiError, getErrorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';

type Step = 1 | 2 | 3;
const TITLES: Record<Step, string> = { 1: 'Choose services', 2: 'Choose a stylist', 3: 'Pick date & time' };

/** "Free cancellation up to 2 hours before your appointment." */
function cancellationText(windowMin: number): string {
  if (windowMin <= 0) return 'Free cancellation any time before your appointment.';
  if (windowMin % 60 === 0) {
    const h = windowMin / 60;
    return `Free cancellation up to ${h} ${h === 1 ? 'hour' : 'hours'} before your appointment.`;
  }
  return `Free cancellation up to ${windowMin} minutes before your appointment.`;
}

function parseStep(v: string | null): Step | null {
  return v === '1' || v === '2' || v === '3' ? (Number(v) as Step) : null;
}

/** "Have a code?" row: apply a coupon and show what it saves. */
function CouponRow({
  applied,
  check,
  onApply,
  onRemove,
}: {
  applied: string | null;
  check: { data?: CouponCheckDTO; isFetching: boolean; isError: boolean; error: unknown };
  onApply: (code: string) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(applied ?? '');
  const result = check.data;

  if (applied && result?.valid && result.code === applied.toUpperCase()) {
    return (
      <Card padding="none" className="flex items-center gap-3 px-4 py-3">
        <Tag aria-hidden="true" className="size-5 shrink-0 text-confirmed-fg" />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-ink">{result.code} applied</p>
          <p className="text-sm text-confirmed-fg">You save {formatINR(result.discountPaise)}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onRemove}>
          Remove
        </Button>
      </Card>
    );
  }

  if (!open && !applied) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-12 w-full items-center gap-3 rounded-2xl border border-dashed border-line-strong bg-white/60 px-4 text-left text-[15px] font-medium text-ink hover:bg-white"
      >
        <Tag aria-hidden="true" className="size-5 shrink-0 text-muted" />
        <span className="flex-1">Have a code?</span>
        <span className="text-sm text-muted underline underline-offset-4">Add</span>
      </button>
    );
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const code = text.trim().toUpperCase();
    if (code) onApply(code);
  };
  const problem = applied
    ? check.isError
      ? getErrorMessage(check.error)
      : result && !result.valid
        ? result.message
        : null
    : null;

  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor="coupon-code" className="text-sm font-medium text-muted">
        Offer code
      </label>
      <div className="mt-1.5 flex gap-2">
        <Input
          id="coupon-code"
          value={text}
          onChange={(e) => setText(e.target.value.toUpperCase())}
          placeholder="e.g. FIRST20"
          autoCapitalize="characters"
          autoComplete="off"
          maxLength={30}
          invalid={Boolean(problem)}
          aria-describedby={problem ? 'coupon-problem' : undefined}
          wrapperClassName="flex-1"
        />
        <Button type="submit" variant="secondary" size="lg" loading={check.isFetching} disabled={!text.trim()}>
          Apply
        </Button>
      </div>
      {problem && (
        <p id="coupon-problem" role="alert" className="mt-1.5 text-[13px] font-medium text-danger">
          {problem}
        </p>
      )}
    </form>
  );
}

function BookingSkeleton() {
  return (
    <div role="status" aria-label="Loading">
      <Skeleton className="mb-4 h-1 w-full" />
      <Skeleton className="mb-5 h-[76px] w-full rounded-2xl" />
      <ServiceListSkeleton />
    </div>
  );
}

export default function BookingPage() {
  const { slug = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const { status: authStatus, user } = useCustomerAuth();
  const [loc] = useCustomerLocation();

  const salonQ = useSalon(slug, loc);
  const servicesQ = useSalonServices(slug);
  const staffQ = useSalonStaff(slug);

  // ---- choices (kept in the URL so a refresh or "Book again" lands in the same place)
  const [picked, setPicked] = useState<string[]>(() => parseIdList(params.get('services')));
  const [stylist, setStylist] = useState<StylistChoice>(() => params.get('stylist') || 'any');
  const [date, setDate] = useState<string | null>(() => params.get('date'));
  const [startAt, setStartAt] = useState<string | null>(null);
  const [step, setStep] = useState<Step>(() => {
    const fromUrl = parseStep(params.get('step'));
    if (fromUrl) return fromUrl;
    const hasServices = parseIdList(params.get('services')).length > 0;
    if (hasServices && params.get('stylist')) return 3;
    return hasServices ? 2 : 1;
  });

  useEffect(() => {
    const next = new URLSearchParams();
    if (picked.length) next.set('services', picked.join(','));
    if (stylist !== 'any' || step === 3) next.set('stylist', stylist);
    if (date && step === 3) next.set('date', date);
    next.set('step', String(step));
    if (next.toString() !== params.toString()) setParams(next, { replace: true });
  }, [picked, stylist, date, step, params, setParams]);

  const services = servicesQ.data;
  const staff = staffQ.data;
  const summary = useMemo(() => summarizeServices(services ?? [], picked), [services, picked]);
  const serviceIds = useMemo(() => summary.services.map((s) => s.id), [summary.services]);
  const eligible = useMemo(() => stylistsForServices(staff ?? [], serviceIds), [staff, serviceIds]);
  const stylistName = stylist === 'any' ? null : (staff?.find((s) => s.id === stylist)?.name ?? null);

  // Once the menu is loaded: drop unknown service ids, and step back if a choice is no longer valid.
  useEffect(() => {
    if (!services || !staff) return;
    const known = picked.filter((id) => services.some((s) => s.id === id));
    if (known.length !== picked.length) setPicked(known);
    if (known.length === 0 && step > 1) {
      setStep(1);
      return;
    }
    if (stylist !== 'any' && !eligible.some((s) => s.id === stylist)) {
      setStylist('any');
      if (step === 3) {
        setStep(2);
        toast.message(`${staff.find((s) => s.id === stylist)?.name ?? 'That stylist'} doesn't do all of these services`, {
          description: 'Please choose another stylist, or Anyone.',
        });
      }
    }
  }, [services, staff, picked, stylist, eligible, step]);

  // A new choice of services, stylist or day makes the chosen time invalid.
  const choiceKey = `${serviceIds.join(',')}|${stylist}`;
  useEffect(() => {
    setStartAt(null);
  }, [choiceKey]);
  const changeDate = useCallback((d: string) => {
    setDate(d);
    setStartAt(null);
  }, []);

  // ---- coupon
  const [couponCode, setCouponCode] = useState<string | null>(null);
  const salon = salonQ.data;
  const coupon = useQuery<CouponCheckDTO, ApiError>({
    queryKey: ['customer', 'coupon', salon?.id ?? '', couponCode ?? '', serviceIds.join(','), user?.id ?? null],
    queryFn: () =>
      api<CouponCheckDTO>('/coupons/check', {
        method: 'POST',
        body: { salonId: salon!.id, code: couponCode!, serviceIds },
        realm: 'customer',
      }),
    enabled: Boolean(salon && couponCode && serviceIds.length),
    staleTime: 0,
  });
  const couponValid = Boolean(couponCode && coupon.data?.valid && coupon.data.code === couponCode);
  const totalPaise = couponValid && coupon.data ? coupon.data.totalPaise : summary.subtotalPaise;

  // ---- confirm
  const keeper = useRef(new IdempotencyKeeper());
  const [submitting, setSubmitting] = useState(false);
  const [otpOpen, setOtpOpen] = useState(false);

  const book = async (justLoggedIn = false) => {
    if (!salon || !startAt || serviceIds.length === 0 || submitting) return;
    if (!justLoggedIn && authStatus !== 'authed') {
      setOtpOpen(true);
      return;
    }
    setSubmitting(true);
    try {
      const code = couponValid ? couponCode : null;
      if (code && justLoggedIn) {
        // "First booking" offers depend on who is booking: check again now that we know.
        const again = await api<CouponCheckDTO>('/coupons/check', {
          method: 'POST',
          body: { salonId: salon.id, code, serviceIds },
          realm: 'customer',
        });
        if (!again.valid) {
          await coupon.refetch();
          toast.error(`${again.code} can't be used`, { description: `${again.message}. Tap Confirm to book without it.` });
          setCouponCode(null);
          return;
        }
      }
      const body = {
        salonId: salon.id,
        serviceIds,
        stylistId: stylist,
        startAt,
        ...(code ? { couponCode: code } : {}),
      };
      const key = keeper.current.keyFor(body);
      // 201 = new booking, 200 = the server already had this one (same Idempotency-Key): both are success.
      const appt = await api<AppointmentDTO>('/bookings', {
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': key },
        realm: 'customer',
      });
      keeper.current.reset();
      qc.setQueryData(customerKeys.booking(appt.id), appt);
      void qc.invalidateQueries({ queryKey: customerKeys.bookingsAll() });
      void qc.invalidateQueries({ queryKey: customerKeys.availabilityAll(slug) });
      void navigate(`/booking-confirmed/${appt.id}`, { replace: true });
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      if (!isUnclearFailure(status)) keeper.current.reset();
      if (err instanceof ApiError && err.code === 'SLOT_TAKEN') {
        toast.error('That time was just taken', { description: 'Please pick another time.' });
        setStartAt(null);
        void qc.invalidateQueries({ queryKey: customerKeys.availabilityAll(slug) });
      } else if (err instanceof ApiError && couponCode && /code/i.test(err.message) && (err.status === 400 || err.status === 409)) {
        toast.error(err.message, { description: 'We removed the code. Tap Confirm to book without it.' });
        setCouponCode(null);
      } else if (isUnclearFailure(status)) {
        toast.error(getErrorMessage(err), { description: "Tap Confirm again. You won't be booked twice." });
      } else {
        toast.error(getErrorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  // ---- navigation
  const goBack = () => {
    if (step > 1) {
      setStep((s) => (s - 1) as Step);
      window.scrollTo({ top: 0 });
      return;
    }
    // nothing to go back to in this tab (opened from a link): go to the salon instead
    const historyIdx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (location.key === 'default' || historyIdx === 0) void navigate(`/salons/${slug}`, { replace: true });
    else void navigate(-1);
  };
  const goNext = () => {
    setStep((s) => Math.min(3, s + 1) as Step);
    window.scrollTo({ top: 0 });
  };

  const header = <PageHeader title={TITLES[step]} subtitle={salon?.name} onBack={goBack} className="mb-3" />;

  // ---- states
  const failed = salonQ.isError ? salonQ : servicesQ.isError ? servicesQ : staffQ.isError ? staffQ : null;
  if (failed) {
    const notFound = failed.error instanceof ApiError && failed.error.status === 404;
    return (
      <Page>
        {header}
        {notFound ? (
          <EmptyState
            icon={<Store />}
            title="Salon not found"
            text="This salon may have closed or changed its link."
            action={
              <Button asChild size="md">
                <Link to="/search">Find another salon</Link>
              </Button>
            }
          />
        ) : (
          <ErrorState
            error={failed.error}
            onRetry={() => {
              void salonQ.refetch();
              void servicesQ.refetch();
              void staffQ.refetch();
            }}
            retrying={salonQ.isFetching || servicesQ.isFetching || staffQ.isFetching}
          />
        )}
      </Page>
    );
  }

  const ready = salon && services && staff;

  return (
    <Page>
      {header}
      <StepBar step={step} className="mb-5" />
      {!ready ? (
        <BookingSkeleton />
      ) : step === 1 ? (
        <StepServices salon={salon} services={services} picked={picked} setPicked={setPicked} />
      ) : (
        <div className="flex flex-col gap-5">
          <BookingSummary
            title={summary.title}
            totalDurationMin={summary.totalDurationMin}
            stylistName={step === 3 ? stylistName : null}
            subtotalPaise={summary.subtotalPaise}
            totalPaise={step === 3 ? totalPaise : undefined}
          />
          {step === 2 ? (
            <div>
              <StylistPicker
                variant="list"
                stylists={eligible}
                value={stylist}
                onChange={setStylist}
                anyHint="We'll pick a free stylist for you"
              />
              {eligible.length < staff.length && (
                <p className="mt-3 text-[13px] text-muted">Only stylists who do all of these services are shown.</p>
              )}
              {eligible.length === 0 && (
                <p className="mt-3 text-[13px] text-muted">
                  No single stylist does all of these services. Please go back and choose fewer services.
                </p>
              )}
            </div>
          ) : (
            <>
              <SlotPicker
                slug={slug}
                timezone={salon.timezone}
                serviceIds={serviceIds}
                stylistId={stylist}
                maxAdvanceDays={salon.maxAdvanceDays}
                date={date}
                onDateChange={changeDate}
                value={startAt}
                onChange={setStartAt}
              />
              <CouponRow
                applied={couponCode}
                check={coupon}
                onApply={(c) => setCouponCode(c)}
                onRemove={() => setCouponCode(null)}
              />
              <Card padding="md">
                <h2 className="text-[15px] font-semibold text-ink">Cancellation policy</h2>
                <p className="mt-0.5 text-[15px] text-muted">{cancellationText(salon.cancellationWindowMin)}</p>
                {!salon.autoConfirmOnline && (
                  <p className="mt-2 text-[15px] text-muted">
                    The salon confirms each booking. We hold your time while you wait for their reply.
                  </p>
                )}
              </Card>
            </>
          )}
        </div>
      )}

      {ready && step === 1 && (
        <ConfirmBar
          summary={
            picked.length > 0
              ? `${picked.length} ${picked.length === 1 ? 'service' : 'services'} · ${formatDuration(summary.totalDurationMin)}`
              : 'Pick one or more services'
          }
          summaryEnd={picked.length > 0 ? formatINR(summary.subtotalPaise) : undefined}
        >
          <Button block disabled={picked.length === 0} onClick={goNext}>
            Continue
          </Button>
        </ConfirmBar>
      )}
      {ready && step === 2 && (
        <ConfirmBar summary={stylist === 'any' ? 'Anyone' : `With ${stylistName ?? 'your stylist'}`}>
          <Button block disabled={eligible.length === 0} onClick={goNext}>
            Continue
          </Button>
        </ConfirmBar>
      )}
      {ready && step === 3 && (
        <ConfirmBar
          summary={
            startAt
              ? `${formatDuration(summary.totalDurationMin)} · ${formatTimeRange(startAt, summary.totalDurationMin, salon.timezone)}`
              : `${formatDuration(summary.totalDurationMin)} · Pick a time`
          }
        >
          <Button block disabled={!startAt} loading={submitting} onClick={() => void book()}>
            Confirm booking · {formatINR(totalPaise)}
          </Button>
        </ConfirmBar>
      )}

      <OtpSheet
        open={otpOpen}
        onOpenChange={setOtpOpen}
        onDone={() => {
          setOtpOpen(false);
          void book(true);
        }}
      />
    </Page>
  );
}

function StepServices({
  salon,
  services,
  picked,
  setPicked,
}: {
  salon: SalonDetail;
  services: NonNullable<ReturnType<typeof useSalonServices>['data']>;
  picked: string[];
  setPicked: (fn: (p: string[]) => string[]) => void;
}) {
  if (services.length === 0) {
    return (
      <EmptyState
        icon={<Scissors />}
        title="No services to book yet"
        text={`${salon.name} hasn't added services yet. Please check back soon.`}
      />
    );
  }
  return (
    <div className={cn('flex flex-col gap-2')}>
      <ServiceList
        services={services}
        selectedIds={picked}
        onToggle={(id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))}
      />
      <p className="text-[13px] text-muted">One stylist does all the services in a booking.</p>
    </div>
  );
}
