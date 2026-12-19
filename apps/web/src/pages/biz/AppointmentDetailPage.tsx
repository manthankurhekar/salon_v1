import {
  formatDateShort,
  formatDateWithYear,
  formatIndianPhone,
  formatINR,
  formatTime12,
  utcToZoned,
  type AppointmentDTO,
  type PaymentStatus,
} from '@salonos/shared';
import { Phone } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { Button, Card, ErrorState, Page, PageHeader, Price, Skeleton, StatusTag } from '@/components/ui';
import { AppointmentActions } from '@/features/biz-ops/AppointmentActions';
import { serviceNames, sourceLabel } from '@/features/biz-ops/logic';
import { bizKeys, useBizContext } from '@/features/biz-ops/queries';
import { ApiError } from '@/lib/api';
import { useApiQuery } from '@/lib/useApi';

const PAYMENT: Record<PaymentStatus, string> = {
  unpaid: 'Not paid yet',
  partially_paid: 'Partly paid',
  paid: 'Paid',
  refunded: 'Refunded',
};

/** One booking: when, who, what it costs, notes, what happened so far, and the actions allowed. */
export default function AppointmentDetailPage() {
  const { id = '' } = useParams();
  const { salonId, role, staffId, isOwner } = useBizContext();
  const q = useApiQuery<AppointmentDTO>(bizKeys.appointment(salonId, id), `/biz/salons/${salonId}/appointments/${id}`, {
    enabled: Boolean(salonId && id),
    staleTime: 10_000,
  });

  if (q.isPending) {
    return (
      <Page>
        <PageHeader title="Booking" />
        <div role="status" aria-label="Loading booking" className="space-y-4">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-40 rounded-2xl" />
        </div>
      </Page>
    );
  }
  if (q.isError) {
    const notFound = q.error instanceof ApiError && q.error.status === 404;
    return (
      <Page>
        <PageHeader title="Booking" />
        <ErrorState
          title={notFound ? 'Booking not found' : "Couldn't load this booking"}
          message={notFound ? 'It may belong to another stylist, or it was removed.' : undefined}
          error={q.error}
          onRetry={notFound ? undefined : () => void q.refetch()}
          retrying={q.isFetching}
        />
      </Page>
    );
  }

  const a = q.data;
  const tz = a.timezone;
  const date = utcToZoned(a.startAt, tz).date;
  const phone = a.customer.phone;

  return (
    <Page>
      <PageHeader
        title={a.customer.name || 'Customer'}
        subtitle={serviceNames(a)}
        right={<StatusTag status={a.status} source={a.source} />}
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-start">
        <Card padding="lg">
          <h2 className="text-sm font-medium text-muted">When</h2>
          <p className="mt-1 text-lg font-semibold text-ink">{formatDateWithYear(date)}</p>
          <p className="text-[15px] text-ink tabular-nums">
            {formatTime12(a.startAt, tz)} – {formatTime12(a.endAt, tz)} · {a.totalDurationMin} min
          </p>
          <dl className="mt-3 space-y-1.5 text-[15px]">
            <Row label="Stylist">{a.stylistName}</Row>
            <Row label="Booked as">{sourceLabel(a.source)}</Row>
            {a.overrideRules && <Row label="Note">Booked outside normal hours</Row>}
          </dl>
        </Card>

        <Card padding="lg">
          <h2 className="text-sm font-medium text-muted">Customer</h2>
          <p className="mt-1 text-lg font-semibold text-ink">{a.customer.name || 'Customer'}</p>
          <p className="text-[15px] text-muted">{phone ? formatIndianPhone(phone) : 'No phone number'}</p>
          {(phone || (isOwner && a.customer.salonCustomerId)) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {phone && (
              <Button asChild variant="outline" size="sm">
                <a href={`tel:${phone}`}>
                  <Phone aria-hidden="true" /> Call
                </a>
              </Button>
            )}
            {isOwner && a.customer.salonCustomerId && (
              <Button asChild variant="outline" size="sm">
                <Link to={`/biz/customers/${a.customer.salonCustomerId}`}>See past visits</Link>
              </Button>
            )}
          </div>
          )}
        </Card>

        <Card padding="lg">
          <h2 className="text-sm font-medium text-muted">Services and price</h2>
          <ul className="mt-2 divide-y divide-line">
            {a.items.map((it, i) => (
              <li key={`${it.serviceId}-${i}`} className="flex items-baseline justify-between gap-3 py-2">
                <span className="min-w-0 text-[15px] text-ink">
                  {it.name} <span className="text-muted">· {it.durationMin} min</span>
                </span>
                <Price paise={it.pricePaise} className="text-[15px] text-ink" />
              </li>
            ))}
          </ul>
          <dl className="mt-1 space-y-1 border-t border-line pt-2 text-[15px]">
            {a.discountPaise > 0 && (
              <>
                <Row label="Subtotal">
                  <Price paise={a.subtotalPaise} />
                </Row>
                <Row label={a.couponCode ? `Discount (${a.couponCode})` : 'Discount'}>− {formatINR(a.discountPaise)}</Row>
              </>
            )}
            <div className="flex items-baseline justify-between gap-3 pt-1">
              <dt className="font-semibold text-ink">Total</dt>
              <dd className="text-lg font-bold text-ink">
                <Price paise={a.totalPaise} />
              </dd>
            </div>
            <Row label="Payment">{PAYMENT[a.paymentStatus] ?? a.paymentStatus}</Row>
          </dl>
        </Card>

        <Card padding="lg">
          <h2 className="text-sm font-medium text-muted">Notes</h2>
          <p className="mt-1 text-[15px] whitespace-pre-line text-ink">{a.notes || 'No notes.'}</p>
          {a.cancellation && (
            <>
              <h2 className="mt-4 text-sm font-medium text-muted">{a.status === 'rejected' ? 'Rejected' : 'Cancelled'}</h2>
              <p className="mt-1 text-[15px] text-ink">
                By {CANCELLED_BY[a.cancellation.by]} on {formatDateWithYear(utcToZoned(a.cancellation.at, tz).date)},{' '}
                {formatTime12(a.cancellation.at, tz)}
                {a.cancellation.reason ? ` · “${a.cancellation.reason}”` : ''}
              </p>
            </>
          )}
          <h2 className="mt-4 text-sm font-medium text-muted">History</h2>
          <ol className="mt-1 space-y-1.5 text-[15px] text-ink">
            {(a.history.length ? a.history : [{ at: a.createdAt, action: `created:${a.status}`, note: null }]).map((h, i) => (
              <li key={`${h.at}-${i}`} className="flex gap-2">
                <span className="shrink-0 text-muted">
                  {formatDateShort(utcToZoned(h.at, tz).date)}, {formatTime12(h.at, tz)}
                </span>
                <span>{historyLabel(h, a, tz)}</span>
              </li>
            ))}
            {a.status === 'pending' && a.pendingExpiresAt && (
              <li className="text-muted">
                Needs an answer by {formatDateWithYear(utcToZoned(a.pendingExpiresAt, tz).date)}, {formatTime12(a.pendingExpiresAt, tz)}. If nobody
                answers by then, it expires and the time becomes free.
              </li>
            )}
            <li>
              Now: <StatusTag status={a.status} size="sm" className="align-middle" />
            </li>
          </ol>
        </Card>
      </div>

      <AppointmentActions appt={a} salonId={salonId} viewer={{ role, staffId }} />
    </Page>
  );
}

const CANCELLED_BY: Record<'customer' | 'salon' | 'system', string> = { customer: 'the customer', salon: 'the salon', system: 'the system' };

const ACTION_WORDS: Record<string, string> = {
  pending: 'Sent for approval',
  confirmed: 'Confirmed',
  in_progress: 'Started',
  completed: 'Completed',
  cancelled: 'Cancelled',
  rejected: 'Rejected',
  expired: 'Expired (no answer in time)',
  no_show: 'Marked as no-show',
};

/** One history line in plain words, e.g. "Booked online (confirmed)" or "Moved from Sat, 19 Dec, 11:00 AM". */
function historyLabel(h: AppointmentDTO['history'][number], a: AppointmentDTO, tz: string): string {
  if (h.action.startsWith('created:')) {
    const status = h.action.slice('created:'.length);
    const how = a.source === 'walkin' ? 'Walk-in added' : a.source === 'owner' ? 'Booked by the salon' : 'Booked online';
    return status === 'pending' ? `${how} (needs approval)` : how;
  }
  if (h.action === 'rescheduled') {
    return h.note ? `Moved from ${formatDateShort(utcToZoned(h.note, tz).date)}, ${formatTime12(h.note, tz)}` : 'Moved to a new time';
  }
  return ACTION_WORDS[h.action] ?? h.action;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right text-ink">{children}</dd>
    </div>
  );
}
