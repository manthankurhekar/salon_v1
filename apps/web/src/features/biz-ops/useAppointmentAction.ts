import type { AppointmentDTO, DashboardDTO } from '@salonos/shared';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from '@/components/ui';
import { getErrorMessage } from '@/lib/api';
import { useApiMutation } from '@/lib/useApi';
import type { AppointmentAction } from './logic';
import { bizKeys, invalidateBookings, isConflict } from './queries';

type StatusAction = Exclude<AppointmentAction, 'reschedule'>;

const PATHS: Record<StatusAction, string> = {
  accept: 'accept',
  reject: 'reject',
  start: 'start',
  complete: 'complete',
  no_show: 'no-show',
  cancel: 'cancel',
};

const DONE: Record<StatusAction, string> = {
  accept: 'Booking accepted',
  reject: 'Booking rejected. The time is free again.',
  start: 'Marked as started',
  complete: 'Marked as completed',
  no_show: 'Marked as no-show',
  cancel: 'Booking cancelled. The time is free again.',
};

export interface AppointmentActionVars {
  id: string;
  action: StatusAction;
  /** reject / cancel only */
  reason?: string;
}

/**
 * Accept / reject / start / complete / no-show / cancel one booking.
 * Updates the detail cache with the answer, takes an accepted/rejected booking off the dashboard's
 * "Needs approval" list right away, then refetches everything a booking change touches.
 */
export function useAppointmentAction(salonId: string) {
  const qc = useQueryClient();
  return useApiMutation<AppointmentDTO, AppointmentActionVars>(
    (v) => `/biz/salons/${salonId}/appointments/${v.id}/${PATHS[v.action]}`,
    {
      body: (v) => (v.action === 'reject' || v.action === 'cancel' ? (v.reason ? { reason: v.reason } : {}) : undefined),
      onSuccess: (appt, v) => {
        qc.setQueryData(bizKeys.appointment(salonId, appt.id), appt);
        if (v.action === 'accept' || v.action === 'reject') {
          qc.setQueriesData<DashboardDTO>({ queryKey: ['biz-ops', salonId, 'dashboard'] }, (old) =>
            old
              ? {
                  ...old,
                  pending: old.pending.filter((p) => p.id !== appt.id),
                  counts: { ...old.counts, pending: Math.max(0, old.counts.pending - 1) },
                }
              : old,
          );
        }
        toast.success(DONE[v.action]);
        void invalidateBookings(qc, salonId);
      },
      onError: (err) => {
        toast.error(getErrorMessage(err));
        // The booking may have changed meanwhile (e.g. it expired): show the real state.
        if (isConflict(err)) void invalidateBookings(qc, salonId);
      },
    },
  );
}
