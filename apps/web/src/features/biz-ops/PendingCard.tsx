import { formatDateShort, formatINR, formatTime12, todayIn, utcToZoned, type AppointmentDTO } from '@salonos/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button, Card, StatusTag } from '@/components/ui';
import { serviceNames } from './logic';
import { ReasonSheet } from './ReasonSheet';
import { useAppointmentAction } from './useAppointmentAction';

export interface PendingCardProps {
  appt: AppointmentDTO;
  salonId: string;
  /** Owner sees Accept / Reject. Staff only see the request. */
  canDecide: boolean;
}

/** "Needs approval" card: Neha R. · Facial / 12:00 PM · Meera · 50 min · ₹799 / Accept · Reject. */
export function PendingCard({ appt, salonId, canDecide }: PendingCardProps) {
  const action = useAppointmentAction(salonId);
  const [rejectOpen, setRejectOpen] = useState(false);
  const tz = appt.timezone;
  const date = utcToZoned(appt.startAt, tz).date;
  const isToday = date === todayIn(tz);
  const busy = action.isPending;
  const running = action.variables?.action;

  return (
    <Card padding="md">
      <StatusTag status="pending" />
      <Link to={`/biz/appointments/${appt.id}`} className="mt-2 block rounded-lg hover:underline">
        <p className="text-[17px] leading-snug font-semibold text-ink">
          {appt.customer.name || 'Customer'} · {serviceNames(appt)}
        </p>
        <p className="mt-0.5 text-[15px] text-muted">
          {!isToday && `${formatDateShort(date)} · `}
          {formatTime12(appt.startAt, tz)} · {appt.stylistName} · {appt.totalDurationMin} min · {formatINR(appt.totalPaise)}
        </p>
      </Link>
      {canDecide ? (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Button
            size="md"
            loading={busy && running === 'accept'}
            disabled={busy}
            onClick={() => action.mutate({ id: appt.id, action: 'accept' })}
          >
            Accept
          </Button>
          <Button variant="secondary" size="md" disabled={busy} onClick={() => setRejectOpen(true)}>
            Reject
          </Button>
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted">Waiting for the owner to accept.</p>
      )}
      {canDecide && (
        <ReasonSheet
          open={rejectOpen}
          onOpenChange={setRejectOpen}
          title="Reject this booking?"
          description={`${appt.customer.name || 'The customer'} will be told, and the time becomes free again.`}
          confirmLabel="Reject booking"
          loading={busy && running === 'reject'}
          onConfirm={(reason) =>
            action.mutate({ id: appt.id, action: 'reject', reason }, { onSuccess: () => setRejectOpen(false) })
          }
        />
      )}
    </Card>
  );
}
