import {
  isValidDateStr,
  normalizeIndianPhone,
  todayIn,
  utcToZoned,
  type AppointmentDTO,
  type OwnerCreateAppointmentBody,
} from '@salonos/shared';
import { Scissors } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Chip,
  ConfirmBar,
  EmptyState,
  ErrorState,
  Field,
  Page,
  PageHeader,
  Price,
  Skeleton,
  Textarea,
  toast,
} from '@/components/ui';
import { CustomerSearch, type CustomerValue } from '@/features/biz-ops/CustomerSearch';
import { DateNav } from '@/features/biz-ops/DateNav';
import { bookingSummary, holdMinutes } from '@/features/biz-ops/logic';
import { bizKeys, invalidateBookings, isConflict, useBizContext, useSalon, useServices, useStaffList } from '@/features/biz-ops/queries';
import { ServiceChips } from '@/features/biz-ops/ServiceChips';
import { SwitchRow } from '@/features/biz-ops/Switch';
import { TimeGrid, useFreeStarts } from '@/features/biz-ops/TimeGrid';
import { getErrorMessage } from '@/lib/api';
import { useApiMutation } from '@/lib/useApi';

interface FormErrors {
  name?: string;
  phone?: string;
  services?: string;
  stylist?: string;
  time?: string;
}

/** Owner books a client into free calendar time (opened by tapping empty space on the day view). */
export default function NewAppointmentPage() {
  const { salonId } = useBizContext();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const salon = useSalon(salonId);
  const tz = salon.data?.timezone ?? 'Asia/Kolkata';
  const today = todayIn(tz);
  const servicesLabel = useId();
  const stylistLabel = useId();
  const timesLabel = useId();

  // Prefill from the calendar tap: ?stylistId=…&startAt=…(&override=1), or ?date=…
  const startParam = params.get('startAt');
  const startValid = startParam !== null && !Number.isNaN(Date.parse(startParam));
  const dateParam = params.get('date');
  const initialDate = startValid ? utcToZoned(startParam, tz).date : dateParam && isValidDateStr(dateParam) ? dateParam : today;

  const [customer, setCustomer] = useState<CustomerValue>({ name: '', phone: '' });
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [stylistId, setStylistId] = useState<string | null>(params.get('stylistId'));
  const [date, setDate] = useState(initialDate < today ? today : initialDate);
  const [time, setTime] = useState<string | null>(startValid ? new Date(startParam).toISOString() : null);
  const [override, setOverride] = useState(params.get('override') === '1');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});

  const services = useServices(salonId);
  const staff = useStaffList(salonId);
  const chosenServices = (services.data ?? []).filter((s) => serviceIds.includes(s.id));
  const totalMin = chosenServices.reduce((sum, s) => sum + s.durationMin, 0);
  const totalPaise = chosenServices.reduce((sum, s) => sum + s.pricePaise, 0);
  const hold = holdMinutes(totalMin, salon.data?.settings.bufferAfterMin ?? 0);
  const stylists = (staff.data ?? []).filter((s) => s.active).sort((a, b) => a.displayOrder - b.displayOrder);
  const canDo = (id: string) => {
    const s = stylists.find((x) => x.id === id);
    return Boolean(s && serviceIds.every((sid) => s.serviceIds.includes(sid)));
  };

  const free = useFreeStarts({
    salonId,
    date,
    stylistId,
    holdMin: hold,
    overrideRules: override,
    enabled: Boolean(stylistId) && serviceIds.length > 0,
  });
  const timeIsFree = time !== null && free.starts.includes(new Date(time).getTime());

  const create = useApiMutation<AppointmentDTO, OwnerCreateAppointmentBody>(`/biz/salons/${salonId}/appointments`, {
    onSuccess: (appt) => {
      qc.setQueryData(bizKeys.appointment(salonId, appt.id), appt);
      void invalidateBookings(qc, salonId);
      toast.success(`Booked ${appt.customer.name} with ${appt.stylistName}`);
      void navigate(`/biz/appointments/${appt.id}`, { replace: true });
    },
    onError: (err) => {
      if (isConflict(err)) {
        toast.error('That time was just taken. Please pick another time.');
        setTime(null);
        void free.cal.refetch();
      } else {
        toast.error(getErrorMessage(err));
      }
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const next: FormErrors = {};
    const name = customer.name.trim();
    if (!name) next.name = 'Enter the customer’s name';
    const phone = customer.phone.trim() ? normalizeIndianPhone(customer.phone) : null;
    if (customer.phone.trim() && !phone) next.phone = 'Enter a valid 10-digit mobile number, or leave it empty';
    if (serviceIds.length === 0) next.services = 'Pick at least one service';
    if (!stylistId) next.stylist = 'Pick a stylist';
    else if (serviceIds.length > 0 && !canDo(stylistId)) next.stylist = 'This stylist doesn’t do every service you picked';
    if (!time || !timeIsFree) next.time = 'Pick a free time';
    setErrors(next);
    if (Object.keys(next).length > 0 || !stylistId || !time) return;
    create.mutate({
      customer: { name, ...(phone ? { phone } : {}) },
      serviceIds,
      stylistId,
      startAt: time,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      overrideRules: override,
    });
  };

  const loading = services.isPending || staff.isPending;
  const loadError = services.error ?? staff.error;

  return (
    <Page width="narrow">
      <PageHeader title="New booking" />

      {loading ? (
        <div role="status" aria-label="Loading" className="space-y-4">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-40 rounded-2xl" />
        </div>
      ) : loadError ? (
        <ErrorState
          error={loadError}
          onRetry={() => {
            void services.refetch();
            void staff.refetch();
          }}
          retrying={services.isFetching || staff.isFetching}
        />
      ) : stylists.length === 0 || (services.data ?? []).every((s) => !s.active) ? (
        <EmptyState
          icon={<Scissors />}
          title="Set up services and staff first"
          text="You need at least one service and one stylist to add a booking."
          action={
            <Button asChild size="md">
              <Link to={stylists.length === 0 ? '/biz/staff' : '/biz/services'}>Go to setup</Link>
            </Button>
          }
        />
      ) : (
        <form id="new-booking" onSubmit={onSubmit} noValidate className="space-y-6">
          <CustomerSearch salonId={salonId} value={customer} onChange={setCustomer} errors={{ name: errors.name, phone: errors.phone }} />

          <section>
            <h2 id={servicesLabel} className="mb-2.5 text-base font-semibold text-ink">
              Services
            </h2>
            <ServiceChips
              aria-labelledby={servicesLabel}
              services={services.data}
              selected={serviceIds}
              onChange={(ids) => {
                setServiceIds(ids);
                if (ids.length) setErrors((er) => ({ ...er, services: undefined }));
              }}
            />
            {errors.services && <p className="mt-2 text-[13px] font-medium text-danger">{errors.services}</p>}
          </section>

          <section>
            <h2 id={stylistLabel} className="mb-2.5 text-base font-semibold text-ink">
              Stylist
            </h2>
            <div role="radiogroup" aria-labelledby={stylistLabel} className="flex flex-wrap gap-2.5">
              {stylists.map((s) => {
                const ok = serviceIds.length === 0 || canDo(s.id);
                return (
                  <Chip
                    key={s.id}
                    role="radio"
                    aria-checked={s.id === stylistId}
                    selected={s.id === stylistId}
                    disabled={!ok}
                    onClick={() => setStylistId(s.id)}
                  >
                    {s.name}
                  </Chip>
                );
              })}
            </div>
            {serviceIds.length > 0 && stylists.some((s) => !canDo(s.id)) && (
              <p className="mt-2 text-[13px] text-muted">Greyed out: doesn’t do every service you picked.</p>
            )}
            {errors.stylist && <p className="mt-2 text-[13px] font-medium text-danger">{errors.stylist}</p>}
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-ink">Date and time</h2>
            <DateNav
              date={date}
              onChange={(d) => {
                setDate(d < today ? today : d);
                setTime(null);
              }}
            />
            <SwitchRow
              checked={override}
              onChange={(v) => {
                setOverride(v);
                if (!v) setTime(null);
              }}
              label="Ignore working hours"
              hint="Allows times outside hours or over a break. It can never overlap another booking."
            />
            <h3 id={timesLabel} className="pt-1 text-sm font-semibold text-ink">
              {serviceIds.length > 0 ? `Free times · ${hold} min` : 'Free times'}
            </h3>
            {serviceIds.length === 0 || !stylistId ? (
              <p className="rounded-2xl border border-dashed border-line-strong px-4 py-5 text-center text-sm text-muted">
                Pick services and a stylist to see free times.
              </p>
            ) : free.cal.isError ? (
              <ErrorState title="Couldn't load free times" error={free.cal.error} onRetry={() => void free.cal.refetch()} />
            ) : (
              <TimeGrid
                aria-labelledby={timesLabel}
                starts={free.starts}
                value={time}
                onChange={(t) => {
                  setTime(t);
                  setErrors((er) => ({ ...er, time: undefined }));
                }}
                tz={free.tz ?? tz}
                loading={free.cal.isPending}
                emptyText={override ? 'No free time on this day.' : 'No free time in working hours. Try another day, or turn on “Ignore working hours”.'}
              />
            )}
            {time && !timeIsFree && serviceIds.length > 0 && stylistId && !free.cal.isPending && (
              <p className="text-[13px] text-muted">The time you tapped doesn’t fit this booking. Pick one of the free times.</p>
            )}
            {errors.time && <p className="text-[13px] font-medium text-danger">{errors.time}</p>}
          </section>

          <Field label="Notes (optional)">
            <Textarea value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} placeholder="For example: prefers a short fade" />
          </Field>
        </form>
      )}

      {!loading && !loadError && (
        <ConfirmBar
          summary={bookingSummary(timeIsFree ? time : null, totalMin, tz)}
          summaryEnd={serviceIds.length > 0 ? <Price paise={totalPaise} /> : undefined}
        >
          <Button type="submit" form="new-booking" block loading={create.isPending}>
            Book appointment
          </Button>
        </ConfirmBar>
      )}
    </Page>
  );
}
