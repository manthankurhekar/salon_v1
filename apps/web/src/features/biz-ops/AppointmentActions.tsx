import type { AppointmentDTO } from '@salonos/shared';
import { useState } from 'react';
import { Button, ConfirmBar } from '@/components/ui';
import { appointmentActions, type AppointmentAction, type Viewer } from './logic';
import { ReasonSheet } from './ReasonSheet';
import { RescheduleSheet } from './RescheduleSheet';
import { useAppointmentAction } from './useAppointmentAction';
import { useNow } from './useNow';

export interface AppointmentActionsProps {
  appt: AppointmentDTO;
  salonId: string;
  viewer: Viewer;
}

/**
 * The buttons a person may use on a booking (see allowedActions):
 * the main step sits in the sticky bar at the bottom, the rest are listed under the details.
 */
export function AppointmentActions({ appt, salonId, viewer }: AppointmentActionsProps) {
  // re-check every 30 s, so "Start" turns on by itself when its time comes
  const now = useNow(30_000);
  const states = appointmentActions(appt, viewer, now);
  const actions = states.filter((a) => a.enabled).map((a) => a.action);
  const startLater = states.find((a) => a.action === 'start' && !a.enabled);
  const mutation = useAppointmentAction(salonId);
  const [sheet, setSheet] = useState<'reject' | 'cancel' | 'reschedule' | null>(null);
  const isOwner = viewer.role === 'owner' || viewer.role === 'admin';
  const has = (a: AppointmentAction) => actions.includes(a);
  const busy = mutation.isPending;
  const running = mutation.variables?.action;
  const run = (action: 'accept' | 'start' | 'complete' | 'no_show') => mutation.mutate({ id: appt.id, action });

  if (states.length === 0) return null;

  // Main step: Accept / Reject for requests, Start for confirmed, Complete for in progress.
  const primary =
    has('accept') ? (
      <>
        <Button variant="secondary" disabled={busy} onClick={() => setSheet('reject')}>
          Reject
        </Button>
        <Button loading={busy && running === 'accept'} disabled={busy} onClick={() => run('accept')}>
          Accept
        </Button>
      </>
    ) : has('start') ? (
      <Button loading={busy && running === 'start'} disabled={busy} onClick={() => run('start')}>
        Start
      </Button>
    ) : startLater ? (
      <Button disabled aria-describedby={`start-reason-${appt.id}`}>
        Start
      </Button>
    ) : appt.status === 'in_progress' && has('complete') ? (
      <Button loading={busy && running === 'complete'} disabled={busy} onClick={() => run('complete')}>
        Mark completed
      </Button>
    ) : null;

  const showCompleteBelow = has('complete') && appt.status === 'confirmed';
  const secondary = showCompleteBelow || has('no_show') || has('reschedule') || has('cancel');

  return (
    <>
      {secondary && (
        <section aria-label="More actions" className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {showCompleteBelow && (
            <Button variant="outline" size="md" loading={busy && running === 'complete'} disabled={busy} onClick={() => run('complete')}>
              Mark completed
            </Button>
          )}
          {has('reschedule') && (
            <Button variant="outline" size="md" disabled={busy} onClick={() => setSheet('reschedule')}>
              Reschedule
            </Button>
          )}
          {has('no_show') && (
            <Button variant="outline" size="md" loading={busy && running === 'no_show'} disabled={busy} onClick={() => run('no_show')}>
              Customer didn't come
            </Button>
          )}
          {has('cancel') && (
            <Button variant="ghost" size="md" className="text-danger hover:bg-danger-bg" disabled={busy} onClick={() => setSheet('cancel')}>
              Cancel booking
            </Button>
          )}
        </section>
      )}

      {primary && (
        <ConfirmBar
          summary={
            startLater ? <span id={`start-reason-${appt.id}`}>{startLater.reason}</span> : undefined
          }
        >
          {primary}
        </ConfirmBar>
      )}

      {has('reject') && (
        <ReasonSheet
          open={sheet === 'reject'}
          onOpenChange={(o) => setSheet(o ? 'reject' : null)}
          title="Reject this booking?"
          description={`${appt.customer.name || 'The customer'} will be told, and the time becomes free again.`}
          confirmLabel="Reject booking"
          loading={busy && running === 'reject'}
          onConfirm={(reason) => mutation.mutate({ id: appt.id, action: 'reject', reason }, { onSuccess: () => setSheet(null) })}
        />
      )}
      {has('cancel') && (
        <ReasonSheet
          open={sheet === 'cancel'}
          onOpenChange={(o) => setSheet(o ? 'cancel' : null)}
          title="Cancel this booking?"
          description={`${appt.customer.name || 'The customer'} will be told, and the time becomes free again.`}
          confirmLabel="Cancel booking"
          loading={busy && running === 'cancel'}
          onConfirm={(reason) => mutation.mutate({ id: appt.id, action: 'cancel', reason }, { onSuccess: () => setSheet(null) })}
        />
      )}
      {has('reschedule') && sheet === 'reschedule' && (
        <RescheduleSheet
          appt={appt}
          salonId={salonId}
          isOwner={isOwner}
          open
          onOpenChange={(o) => setSheet(o ? 'reschedule' : null)}
        />
      )}
    </>
  );
}
