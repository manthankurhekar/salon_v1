import { formatTime12, normalizeIndianPhone, type AppointmentDTO, type CreateWalkinBody, type WalkinOptionsDTO } from '@salonos/shared';
import { Scissors } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Button, ConfirmBar, EmptyState, ErrorState, Field, Input, Page, PageHeader, Price, Skeleton, toast } from '@/components/ui';
import { bookingSummary, describeFit, pickStylist } from '@/features/biz-ops/logic';
import { bizKeys, invalidateBookings, isConflict, useBizContext, useSalonTimezone, useServices } from '@/features/biz-ops/queries';
import { ServiceChips } from '@/features/biz-ops/ServiceChips';
import { StylistFitCard } from '@/features/biz-ops/StylistFitCard';
import { getErrorMessage } from '@/lib/api';
import { useApiMutation, useApiQuery } from '@/lib/useApi';
import { useQueryClient } from '@tanstack/react-query';

interface FormErrors {
  name?: string;
  phone?: string;
  services?: string;
}

/** Add a walk-in: who fits right now, reserved at once with the same rules as online bookings. */
export default function AddWalkinPage() {
  const { salonId } = useBizContext();
  const tz = useSalonTimezone(salonId);
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const servicesLabelId = useId();
  const stylistLabelId = useId();

  const services = useServices(salonId);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});

  const options = useApiQuery<WalkinOptionsDTO>(bizKeys.walkinOptions(salonId, serviceIds), `/biz/salons/${salonId}/walkins/options`, {
    query: { serviceIds },
    enabled: Boolean(salonId) && serviceIds.length > 0,
    // free time changes every minute: always ask again, and again every 30 seconds
    staleTime: 0,
    refetchInterval: 30_000,
    placeholderData: (prev) => prev,
  });

  const opts = serviceIds.length > 0 ? options.data : undefined;
  const ctx = opts ? { totalDurationMin: opts.totalDurationMin, earliest: opts.earliest, tz: opts.timezone } : null;
  const stylistId = opts && ctx ? pickStylist(opts.options, chosen, ctx) : null;
  const selectedOption = opts?.options.find((o) => o.stylistId === stylistId);
  const startAt = selectedOption && ctx ? describeFit(selectedOption, ctx).startAt : null;
  const fresh = Boolean(opts) && !options.isPlaceholderData;

  const create = useApiMutation<AppointmentDTO, CreateWalkinBody>(`/biz/salons/${salonId}/walkins`, {
    onSuccess: (appt) => {
      toast.success(`Walk-in added: ${appt.customer.name} with ${appt.stylistName} at ${formatTime12(appt.startAt, appt.timezone)}`);
      void invalidateBookings(qc, salonId);
      if (location.key === 'default') void navigate('/biz/walkins', { replace: true });
      else void navigate(-1);
    },
    onError: (err) => {
      if (isConflict(err)) {
        toast.error('That time was just taken. We have updated who is free. Please check and try again.');
        void options.refetch();
      } else {
        toast.error(getErrorMessage(err));
      }
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const next: FormErrors = {};
    const trimmed = name.trim();
    if (!trimmed) next.name = 'Enter the customer’s name';
    const normalized = phone.trim() ? normalizeIndianPhone(phone) : null;
    if (phone.trim() && !normalized) next.phone = 'Enter a valid 10-digit mobile number, or leave it empty';
    if (serviceIds.length === 0) next.services = 'Pick at least one service';
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    if (!stylistId || !startAt) {
      toast.error('Nobody is free for these services today. Try fewer services.');
      return;
    }
    create.mutate({
      customer: { name: trimmed, ...(normalized ? { phone: normalized } : {}) },
      serviceIds,
      stylistId,
      startAt,
    });
  };

  const total = opts?.totalDurationMin ?? 0;
  const summary = serviceIds.length === 0 ? 'Pick a service' : bookingSummary(startAt, total, opts?.timezone ?? tz);

  return (
    <Page width="narrow">
      <PageHeader title="Add walk-in" className="mb-3" />
      <p className="mb-5 text-sm text-muted">Uses the same schedule as online bookings, so the stylist is blocked instantly.</p>

      <form id="walkin-form" onSubmit={onSubmit} noValidate className="space-y-5">
        <Field label="Customer name" error={errors.name}>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" maxLength={80} placeholder="Name" />
        </Field>
        <Field label="Phone number" error={errors.phone} hint="Optional">
          <Input
            prefix="+91"
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/[^\d\s]/g, ''))}
            inputMode="numeric"
            autoComplete="off"
            maxLength={12}
            placeholder="98765 43210"
          />
        </Field>

        <section>
          <h2 id={servicesLabelId} className="mb-2.5 text-base font-semibold text-ink">
            Services
          </h2>
          {services.isError ? (
            <ErrorState error={services.error} onRetry={() => void services.refetch()} retrying={services.isFetching} />
          ) : services.data && services.data.filter((s) => s.active).length === 0 ? (
            <EmptyState
              icon={<Scissors />}
              title="No services yet"
              text="Add your services first, then you can add walk-ins."
              action={
                <Button asChild size="md">
                  <Link to="/biz/services">Add services</Link>
                </Button>
              }
            />
          ) : (
            <ServiceChips
              aria-labelledby={servicesLabelId}
              services={services.data}
              loading={services.isPending}
              selected={serviceIds}
              onChange={(ids) => {
                setServiceIds(ids);
                if (ids.length) setErrors((e) => ({ ...e, services: undefined }));
              }}
            />
          )}
          {errors.services && <p className="mt-2 text-[13px] font-medium text-danger">{errors.services}</p>}
        </section>

        <section>
          <h2 id={stylistLabelId} className="mb-2.5 text-base font-semibold text-ink">
            Stylist
          </h2>
          {serviceIds.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line-strong px-4 py-5 text-center text-sm text-muted">
              Pick a service to see who is free.
            </p>
          ) : options.isPending ? (
            <div role="status" aria-label="Checking who is free" className="space-y-2.5">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-[72px] w-full rounded-2xl" />
              ))}
            </div>
          ) : options.isError && !opts ? (
            <ErrorState
              title="Couldn't check who is free"
              error={options.error}
              onRetry={() => void options.refetch()}
              retrying={options.isFetching}
            />
          ) : opts && ctx && opts.options.length === 0 ? (
            <EmptyState title="No stylists yet" text="Add your team first, then you can add walk-ins." />
          ) : opts && ctx ? (
            <div role="radiogroup" aria-labelledby={stylistLabelId} className={fresh ? 'space-y-2.5' : 'space-y-2.5 opacity-60'}>
              {opts.options.map((o) => (
                <StylistFitCard
                  key={o.stylistId}
                  name={o.name}
                  view={describeFit(o, ctx)}
                  selected={o.stylistId === stylistId}
                  onSelect={() => setChosen(o.stylistId)}
                />
              ))}
              {!stylistId && (
                <p className="pt-1 text-sm text-muted">Nobody has time for these services today. Try fewer services.</p>
              )}
            </div>
          ) : null}
        </section>
      </form>

      <ConfirmBar summary={summary} summaryEnd={opts && serviceIds.length > 0 ? <Price paise={opts.totalPaise} /> : undefined}>
        <Button
          type="submit"
          form="walkin-form"
          block
          loading={create.isPending}
          disabled={serviceIds.length > 0 && (!fresh || !startAt)}
        >
          Add walk-in &amp; reserve slot
        </Button>
      </ConfirmBar>
    </Page>
  );
}
