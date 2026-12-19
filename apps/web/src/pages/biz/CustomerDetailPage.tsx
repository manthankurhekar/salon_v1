import { formatDateShort, formatIndianPhone, utcToZoned, type SalonCustomerDTO, type SalonCustomerDetailDTO } from '@salonos/shared';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarX2, Phone } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Page,
  PageHeader,
  Price,
  Skeleton,
  StatCard,
  Textarea,
  toast,
} from '@/components/ui';
import { AppointmentRow } from '@/features/biz-ops/AppointmentRow';
import { bizKeys, useBizContext, useSalonTimezone } from '@/features/biz-ops/queries';
import { ApiError, getErrorMessage } from '@/lib/api';
import { useApiMutation, useApiQuery } from '@/lib/useApi';

/** "Sat, 19 Dec" → "19 Dec" (fits the small stat card) */
function dayMonth(date: string): string {
  const s = formatDateShort(date);
  return s.slice(s.indexOf(', ') + 2);
}

/** One client: contact, visits, last visit, total spent, notes (editable) and their visit history. */
export default function CustomerDetailPage() {
  const { id = '' } = useParams();
  const { salonId } = useBizContext();
  const tz = useSalonTimezone(salonId);
  const q = useApiQuery<SalonCustomerDetailDTO>(bizKeys.customer(salonId, id), `/biz/salons/${salonId}/customers/${id}`, {
    enabled: Boolean(salonId && id),
    staleTime: 15_000,
  });

  if (q.isPending) {
    return (
      <Page>
        <PageHeader title="Customer" />
        <div role="status" aria-label="Loading customer" className="space-y-4">
          <Skeleton className="h-24 rounded-2xl" />
          <div className="grid grid-cols-3 gap-3">
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-20 rounded-2xl" />
          </div>
          <Skeleton className="h-40 rounded-2xl" />
        </div>
      </Page>
    );
  }
  if (q.isError) {
    const notFound = q.error instanceof ApiError && q.error.status === 404;
    return (
      <Page>
        <PageHeader title="Customer" />
        <ErrorState
          title={notFound ? 'Customer not found' : "Couldn't load this customer"}
          error={q.error}
          onRetry={notFound ? undefined : () => void q.refetch()}
          retrying={q.isFetching}
        />
      </Page>
    );
  }

  const c = q.data;
  return (
    <Page>
      <PageHeader
        title={c.name}
        subtitle={c.phone ? formatIndianPhone(c.phone) : 'No phone number'}
        right={
          c.phone ? (
            <Button asChild variant="outline" size="sm">
              <a href={`tel:${c.phone}`}>
                <Phone aria-hidden="true" /> Call
              </a>
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-3 gap-3">
        <StatCard label="Visits" value={c.visits} />
        <StatCard
          label="Last visit"
          value={<span className="text-base whitespace-nowrap">{c.lastVisitAt ? dayMonth(utcToZoned(c.lastVisitAt, tz).date) : '—'}</span>}
        />
        <StatCard label="Spent" value={<Price paise={c.totalSpentPaise} className="text-base" />} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:items-start">
        <NotesCard key={c.notes ?? ''} customer={c} salonId={salonId} />

        <Card padding="none">
          <h2 className="px-4 pt-4 pb-3 text-lg font-semibold tracking-tight text-ink">Visit history</h2>
          {c.appointments.length === 0 ? (
            <div className="px-4 pb-4">
              <EmptyState icon={<CalendarX2 />} title="No bookings yet" />
            </div>
          ) : (
            <div className="divide-y divide-line border-t border-line">
              {c.appointments.map((a) => (
                <AppointmentRow key={a.id} appt={a} showDate primary="services" />
              ))}
            </div>
          )}
        </Card>
      </div>
    </Page>
  );
}

function NotesCard({ customer, salonId }: { customer: SalonCustomerDetailDTO; salonId: string }) {
  const qc = useQueryClient();
  const [notes, setNotes] = useState(customer.notes ?? '');
  const changed = notes.trim() !== (customer.notes ?? '');
  const save = useApiMutation<SalonCustomerDTO, { notes: string }>(`/biz/salons/${salonId}/customers/${customer.id}`, {
    method: 'PATCH',
    onSuccess: (updated) => {
      qc.setQueryData<SalonCustomerDetailDTO>(bizKeys.customer(salonId, customer.id), (old) => (old ? { ...old, ...updated } : old));
      void qc.invalidateQueries({ queryKey: ['biz-ops', salonId, 'customers'] });
      toast.success('Notes saved');
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  return (
    <Card padding="md">
      <Field label="Notes" hint="Only your salon sees these. For example: likes a short fade, allergic to some hair dye.">
        <Textarea value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} placeholder="Add a note" />
      </Field>
      <Button size="sm" className="mt-3" disabled={!changed} loading={save.isPending} onClick={() => save.mutate({ notes: notes.trim() })}>
        Save notes
      </Button>
    </Card>
  );
}
