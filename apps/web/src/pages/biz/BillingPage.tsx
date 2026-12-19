import {
  DEFAULT_TIMEZONE,
  formatDateShort,
  formatTime12,
  isValidDateStr,
  todayIn,
  utcToZoned,
  type AppointmentDTO,
  type InvoiceDTO,
} from '@salonos/shared';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Plus, ReceiptText } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Page,
  PageHeader,
  PillTabs,
  Price,
  Skeleton,
  StatusTag,
  toast,
} from '@/components/ui';
import { BillingAnalyticsCard } from '@/features/biz-setup/BillingAnalyticsCard';
import { billableAppointments, INVOICE_FILTERS, isInvoiceFilter, type InvoiceFilter } from '@/features/biz-setup/billing';
import { InvoiceStatusTag } from '@/features/biz-setup/billingUi';
import { setupKeys, useBizUser, useOwnerSalon } from '@/features/biz-setup/queries';
import { api, getErrorMessage } from '@/lib/api';
import { useApiQuery } from '@/lib/useApi';
import { useWideScreen } from '@/features/biz-setup/useWideScreen';

/** "Sat, 19 Dec · 6:05 PM" in salon time. */
function whenLabel(iso: string, tz: string): string {
  return `${formatDateShort(utcToZoned(iso, tz).date)} · ${formatTime12(iso, tz)}`;
}

export default function BillingPage() {
  const wide = useWideScreen();
  const { salonId } = useBizUser();
  const salon = useOwnerSalon(salonId);
  const tz = salon.data?.timezone ?? DEFAULT_TIMEZONE;
  const [params, setParams] = useSearchParams();
  const rawStatus = params.get('status');
  const status: InvoiceFilter = isInvoiceFilter(rawStatus) ? rawStatus : 'all';
  const rawDate = params.get('date') ?? '';
  const date = isValidDateStr(rawDate) ? rawDate : '';
  const [billOpen, setBillOpen] = useState(false);
  const today = todayIn(tz);

  const invoices = useApiQuery<InvoiceDTO[]>(
    [...setupKeys.invoices(salonId ?? 'none'), { date, status }],
    `/biz/salons/${salonId}/invoices`,
    { enabled: !!salonId, query: { date: date || undefined, status: status === 'all' ? undefined : status } },
  );

  const setFilter = (next: { date?: string; status?: InvoiceFilter }) => {
    const p = new URLSearchParams(params);
    const d = next.date ?? date;
    const s = next.status ?? status;
    if (d) p.set('date', d);
    else p.delete('date');
    if (s !== 'all') p.set('status', s);
    else p.delete('status');
    setParams(p, { replace: true });
  };
  const filtered = !!date || status !== 'all';

  if (!salonId) return null;

  return (
    <Page width="wide">
      <PageHeader
        title="Billing"
        back={wide ? false : '/biz/more'}
        right={
          <Button size="sm" onClick={() => setBillOpen(true)}>
            <Plus aria-hidden="true" /> Bill a booking
          </Button>
        }
      />

      <BillingAnalyticsCard salonId={salonId} />

      <section aria-labelledby="invoices-title">
        <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <h2 id="invoices-title" className="text-lg font-semibold tracking-tight">
            Invoices
          </h2>
          <div className="flex flex-col gap-3 md:flex-row md:items-end">
            <div className="flex items-end gap-2">
              <Field label="Day" className="min-w-0 flex-1 md:w-44 md:flex-none">
                <Input
                  type="date"
                  value={date}
                  max={today}
                  onChange={(e) => setFilter({ date: e.target.value })}
                  wrapperClassName="h-11"
                />
              </Field>
              <Chip selected={date === today} onClick={() => setFilter({ date: today })}>
                Today
              </Chip>
              <Chip selected={!date} onClick={() => setFilter({ date: '' })}>
                Any day
              </Chip>
            </div>
            <PillTabs
              aria-label="Invoice status"
              size="sm"
              items={INVOICE_FILTERS}
              value={status}
              onChange={(v) => setFilter({ status: v })}
            />
          </div>
        </div>

        {invoices.isPending ? (
          <Card padding="none" className="divide-y divide-line" aria-busy="true" aria-label="Loading invoices">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="flex items-center justify-between gap-3 px-4 py-3.5">
                <div className="flex-1">
                  <Skeleton className="mb-2 h-4 w-36" />
                  <Skeleton className="h-3.5 w-48" />
                </div>
                <Skeleton className="h-6 w-16" />
              </div>
            ))}
          </Card>
        ) : invoices.isError ? (
          <ErrorState
            title="Couldn't load invoices"
            error={invoices.error}
            onRetry={() => void invoices.refetch()}
            retrying={invoices.isFetching}
          />
        ) : invoices.data.length === 0 ? (
          filtered ? (
            <EmptyState
              icon={<ReceiptText />}
              title="No invoices match"
              text="Try another day or status."
              action={
                <Button variant="outline" size="md" onClick={() => setFilter({ date: '', status: 'all' })}>
                  Show all invoices
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<ReceiptText />}
              title="No invoices yet"
              text="Bill a booking when the customer is ready to pay. The invoice adds GST from your settings."
              action={
                <Button size="md" onClick={() => setBillOpen(true)}>
                  <Plus aria-hidden="true" /> Bill a booking
                </Button>
              }
            />
          )
        ) : (
          <Card padding="none" className="overflow-hidden">
            <div
              aria-hidden="true"
              className="hidden grid-cols-[9rem_1fr_11rem_6rem_7rem_1.25rem] gap-3 border-b border-line bg-bg px-4 py-2.5 text-[13px] font-medium text-muted md:grid"
            >
              <span>Invoice</span>
              <span>Customer</span>
              <span>Date</span>
              <span>Status</span>
              <span className="text-right">Total</span>
              <span />
            </div>
            <ul className="divide-y divide-line">
              {invoices.data.map((inv) => (
                <li key={inv.id}>
                  <Link
                    to={`/biz/billing/${inv.id}`}
                    className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-bg md:grid md:grid-cols-[9rem_1fr_11rem_6rem_7rem_1.25rem]"
                  >
                    <span className="min-w-0 flex-1 md:contents">
                      <span className="block truncate text-[13px] text-muted tabular-nums md:text-[15px] md:text-ink">{inv.number}</span>
                      <span className="block truncate text-[15px] font-semibold md:font-medium">{inv.customer.name || 'Customer'}</span>
                      <span className="block truncate text-[13px] text-muted md:text-sm">{whenLabel(inv.createdAt, tz)}</span>
                      <span className="hidden md:block">
                        <InvoiceStatusTag invoice={inv} />
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1 md:contents">
                      <Price paise={inv.totalPaise} className="text-[15px] font-semibold md:text-right" />
                      <InvoiceStatusTag invoice={inv} className="md:hidden" />
                    </span>
                    <ChevronRight className="size-[18px] shrink-0 text-muted" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>

      {billOpen && <BillBookingSheet salonId={salonId} tz={tz} onClose={() => setBillOpen(false)} />}
    </Page>
  );
}

/** Pick a booking (default: today's) and make its invoice. */
function BillBookingSheet({ salonId, tz, onClose }: { salonId: string; tz: string; onClose: () => void }) {
  const today = todayIn(tz);
  const [day, setDay] = useState(today);
  const [creatingId, setCreatingId] = useState<string | null>(null);
  const navigate = useNavigate();
  const qc = useQueryClient();

  const appts = useApiQuery<AppointmentDTO[]>(['biz-setup', 'bill-appointments', salonId, day], `/biz/salons/${salonId}/appointments`, {
    query: { date: day },
    enabled: isValidDateStr(day),
    staleTime: 0,
  });
  const billable = billableAppointments(appts.data ?? []);
  const billed = (appts.data ?? []).filter((a) => a.invoiceId);

  const create = async (appt: AppointmentDTO) => {
    setCreatingId(appt.id);
    try {
      const inv = await api<InvoiceDTO>(`/biz/salons/${salonId}/invoices`, { method: 'POST', body: { appointmentId: appt.id } });
      void qc.invalidateQueries({ queryKey: setupKeys.invoices(salonId) });
      void qc.invalidateQueries({ queryKey: ['biz-setup', 'bill-appointments', salonId] });
      toast.success(`Invoice ${inv.number} ready`);
      onClose();
      void navigate(`/biz/billing/${inv.id}`);
    } catch (err) {
      toast.error(getErrorMessage(err));
      void appts.refetch();
    } finally {
      setCreatingId(null);
    }
  };

  return (
    <BottomSheet
      open
      onOpenChange={(o) => !o && !creatingId && onClose()}
      dismissible={!creatingId}
      title="Bill a booking"
      description="Confirmed, in-progress and completed bookings without a bill."
    >
      <div className="flex items-end gap-2 pb-4">
        <Field label="Day" className="min-w-0 flex-1">
          <Input type="date" value={day} onChange={(e) => setDay(e.target.value || today)} wrapperClassName="h-12" />
        </Field>
        <Chip selected={day === today} onClick={() => setDay(today)}>
          Today
        </Chip>
      </div>

      {appts.isPending ? (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading bookings">
          <Skeleton className="h-20 rounded-2xl" />
          <Skeleton className="h-20 rounded-2xl" />
        </div>
      ) : appts.isError ? (
        <ErrorState title="Couldn't load bookings" error={appts.error} onRetry={() => void appts.refetch()} retrying={appts.isFetching} />
      ) : billable.length === 0 ? (
        <EmptyState
          icon={<ReceiptText />}
          title="Nothing to bill on this day"
          text={billed.length ? 'Every booking on this day already has an invoice.' : 'No confirmed or completed bookings on this day.'}
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {billable.map((a) => (
            <li key={a.id} className="rounded-2xl border border-line p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-semibold">
                    {formatTime12(a.startAt, tz)} · {a.customer.name}
                  </p>
                  <p className="truncate text-[13px] text-muted">
                    {a.items.map((i) => i.name).join(' + ')} · {a.stylistName}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Price paise={a.totalPaise} className="font-semibold" />
                  <StatusTag status={a.status} source={a.source} size="sm" />
                </div>
              </div>
              <Button
                size="sm"
                block
                className="mt-3"
                loading={creatingId === a.id}
                disabled={!!creatingId && creatingId !== a.id}
                onClick={() => void create(a)}
              >
                Create invoice
              </Button>
            </li>
          ))}
        </ul>
      )}

      {billed.length > 0 && !appts.isPending && (
        <div className="mt-5">
          <p className="mb-2 text-sm font-medium text-muted">Already billed</p>
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {billed.map((a) => (
              <li key={a.id}>
                <Link
                  to={`/biz/billing/${a.invoiceId}`}
                  onClick={onClose}
                  className="flex min-h-12 items-center justify-between gap-3 px-3.5 py-2 text-sm hover:bg-bg"
                >
                  <span className="min-w-0 truncate">
                    {formatTime12(a.startAt, tz)} · {a.customer.name}
                  </span>
                  <span className="shrink-0 font-semibold underline underline-offset-4">Open invoice</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </BottomSheet>
  );
}
