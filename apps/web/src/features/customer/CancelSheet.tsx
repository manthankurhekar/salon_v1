import type { AppointmentDTO } from '@salonos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { BottomSheet, BottomSheetClose, Button, Field, Textarea, toast } from '@/components/ui';
import { api, ApiError, getErrorMessage } from '@/lib/api';
import { bookingDate } from './BookingCard';
import { formatDateTimeShort } from './BookingDetails';
import { formatTimeRange } from './booking';
import { customerKeys } from './queries';

export interface CancelSheetProps {
  booking: AppointmentDTO;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** "Cancel this booking?" with the policy note and an optional reason. */
export function CancelSheet({ booking, open, onOpenChange }: CancelSheetProps) {
  const qc = useQueryClient();
  const [reason, setReason] = useState('');

  const cancel = useMutation<AppointmentDTO, ApiError, void>({
    mutationFn: () =>
      api<AppointmentDTO>(`/me/bookings/${encodeURIComponent(booking.id)}/cancel`, {
        method: 'POST',
        body: reason.trim() ? { reason: reason.trim() } : {},
        realm: 'customer',
      }),
    onSuccess: (updated) => {
      qc.setQueryData(customerKeys.booking(updated.id), updated);
      void qc.invalidateQueries({ queryKey: customerKeys.bookingsAll() });
      void qc.invalidateQueries({ queryKey: customerKeys.availabilityAll(booking.salonSlug) });
      toast.success('Booking cancelled');
      setReason('');
      onOpenChange(false);
    },
    onError: (err) => {
      toast.error(getErrorMessage(err));
      // the rules may have changed (e.g. too close to the time now): show the fresh state
      if (err.status === 409) void qc.invalidateQueries({ queryKey: customerKeys.booking(booking.id) });
    },
  });

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Cancel this booking?"
      dismissible={!cancel.isPending}
      footer={
        <>
          <BottomSheetClose asChild>
            <Button variant="secondary" disabled={cancel.isPending}>
              Keep booking
            </Button>
          </BottomSheetClose>
          <Button variant="danger" loading={cancel.isPending} onClick={() => cancel.mutate()}>
            Cancel booking
          </Button>
        </>
      }
    >
      <p className="text-[15px] text-ink">
        {booking.salonName} on {bookingDate(booking)},{' '}
        <span className="tabular-nums">{formatTimeRange(booking.startAt, booking.totalDurationMin, booking.timezone)}</span>.
      </p>
      <p className="mt-2 rounded-xl bg-bg px-3 py-2.5 text-sm text-muted">
        Free cancellation until {formatDateTimeShort(booking.changeDeadline, booking.timezone)}. The time will be freed for
        other customers.
      </p>
      <Field label="Reason (optional)" className="mt-4" hint="This helps the salon. You can leave it empty.">
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} rows={2} placeholder="e.g. Plans changed" />
      </Field>
    </BottomSheet>
  );
}
