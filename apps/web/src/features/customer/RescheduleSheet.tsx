import { formatDateShort, utcToZoned, type AppointmentDTO } from '@salonos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { BottomSheet, Button, toast } from '@/components/ui';
import { api, ApiError, getErrorMessage } from '@/lib/api';
import { formatTimeRange } from './booking';
import { customerKeys } from './queries';
import { SlotPicker } from './SlotPicker';

export interface RescheduleSheetProps {
  booking: AppointmentDTO;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** salon setting; 30 when unknown */
  maxAdvanceDays?: number;
}

/** Pick a new day and time for a booking (same stylist). The server checks again; a 409 keeps the sheet open. */
export function RescheduleSheet({ booking, open, onOpenChange, maxAdvanceDays = 30 }: RescheduleSheetProps) {
  const qc = useQueryClient();
  const [date, setDate] = useState<string | null>(() => utcToZoned(booking.startAt, booking.timezone).date);
  const [startAt, setStartAt] = useState<string | null>(null);

  const serviceIds = useMemo(() => booking.items.map((i) => i.serviceId), [booking.items]);
  const own = useMemo(
    () => ({ id: booking.id, stylistId: booking.stylistId, startAt: booking.startAt, blockEndAt: booking.blockEndAt }),
    [booking.id, booking.stylistId, booking.startAt, booking.blockEndAt],
  );

  const move = useMutation<AppointmentDTO, ApiError, string>({
    mutationFn: (newStart) =>
      api<AppointmentDTO>(`/me/bookings/${encodeURIComponent(booking.id)}/reschedule`, {
        method: 'POST',
        body: { startAt: newStart },
        realm: 'customer',
      }),
    onSuccess: (updated) => {
      qc.setQueryData(customerKeys.booking(updated.id), updated);
      void qc.invalidateQueries({ queryKey: customerKeys.bookingsAll() });
      void qc.invalidateQueries({ queryKey: customerKeys.availabilityAll(booking.salonSlug) });
      toast.success(updated.status === 'pending' ? 'Booking moved. Waiting for the salon to approve.' : 'Booking moved');
      setStartAt(null);
      onOpenChange(false);
    },
    onError: (err) => {
      if (err.status === 409 && err.code === 'SLOT_TAKEN') {
        toast.error('That time was just taken');
        setStartAt(null);
        void qc.invalidateQueries({ queryKey: customerKeys.availabilityAll(booking.salonSlug) });
        return;
      }
      toast.error(getErrorMessage(err));
      if (err.status === 409) void qc.invalidateQueries({ queryKey: customerKeys.booking(booking.id) });
    },
  });

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setStartAt(null);
      setDate(utcToZoned(booking.startAt, booking.timezone).date);
    }
    onOpenChange(next);
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={handleOpenChange}
      title="Pick a new time"
      description={`Same services, with ${booking.stylistName}.`}
      dismissible={!move.isPending}
      footer={
        <div className="flex flex-col gap-2">
          <p className="min-h-5 text-sm text-muted" aria-live="polite">
            {startAt ? (
              <>
                New time:{' '}
                <span className="font-semibold text-ink tabular-nums">
                  {formatDateShort(utcToZoned(startAt, booking.timezone).date)} ·{' '}
                  {formatTimeRange(startAt, booking.totalDurationMin, booking.timezone)}
                </span>
              </>
            ) : (
              'Choose a day and a time'
            )}
          </p>
          <Button block disabled={!startAt} loading={move.isPending} onClick={() => startAt && move.mutate(startAt)}>
            Move booking
          </Button>
        </div>
      }
    >
      {open && (
        <SlotPicker
          slug={booking.salonSlug}
          timezone={booking.timezone}
          serviceIds={serviceIds}
          stylistId={booking.stylistId}
          maxAdvanceDays={maxAdvanceDays}
          date={date}
          onDateChange={setDate}
          value={startAt}
          onChange={setStartAt}
          own={own}
        />
      )}
    </BottomSheet>
  );
}
