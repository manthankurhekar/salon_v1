import { formatDateShort, formatTime12, todayIn, utcToZoned, type AppointmentDTO, type OwnerRescheduleBody } from '@salonos/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { BottomSheet, Button, Chip, toast } from '@/components/ui';
import { getErrorMessage } from '@/lib/api';
import { useApiMutation } from '@/lib/useApi';
import { DateNav } from './DateNav';
import { bizKeys, invalidateBookings, isConflict, useStaffList } from './queries';
import { SwitchRow } from './Switch';
import { TimeGrid, useFreeStarts } from './TimeGrid';

export interface RescheduleSheetProps {
  appt: AppointmentDTO;
  salonId: string;
  /** Owner may pick another stylist and ignore working hours. Staff move within their own day. */
  isOwner: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Move a booking: pick a day, (owner) a stylist, then a free time. A 409 refreshes the free times. */
export function RescheduleSheet({ appt, salonId, isOwner, open, onOpenChange }: RescheduleSheetProps) {
  const tz = appt.timezone;
  const today = todayIn(tz);
  const apptDate = utcToZoned(appt.startAt, tz).date;
  const [date, setDate] = useState(apptDate < today ? today : apptDate);
  const [stylistId, setStylistId] = useState(appt.stylistId);
  const [time, setTime] = useState<string | null>(null);
  const [override, setOverride] = useState(false);
  const qc = useQueryClient();
  const timesLabel = useId();

  const holdMin = Math.round((new Date(appt.blockEndAt).getTime() - new Date(appt.startAt).getTime()) / 60_000);
  const staff = useStaffList(salonId, open && isOwner);
  const needed = appt.items.map((i) => i.serviceId);
  const stylists = (staff.data ?? []).filter((s) => s.active);

  const free = useFreeStarts({
    salonId,
    date,
    stylistId,
    holdMin,
    excludeAppointmentId: appt.id,
    overrideRules: isOwner && override,
    enabled: open,
  });

  const move = useApiMutation<AppointmentDTO, OwnerRescheduleBody>(`/biz/salons/${salonId}/appointments/${appt.id}/reschedule`, {
    onSuccess: (updated) => {
      qc.setQueryData(bizKeys.appointment(salonId, updated.id), updated);
      void invalidateBookings(qc, salonId);
      const d = utcToZoned(updated.startAt, updated.timezone).date;
      toast.success(`Moved to ${formatDateShort(d)} · ${formatTime12(updated.startAt, updated.timezone)} with ${updated.stylistName}`);
      setTime(null);
      onOpenChange(false);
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

  const submit = () => {
    if (!time) return;
    move.mutate({
      startAt: time,
      ...(stylistId !== appt.stylistId ? { stylistId } : {}),
      ...(isOwner && override ? { overrideRules: true } : {}),
    });
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Move booking"
      description={`Now: ${formatDateShort(apptDate)} · ${formatTime12(appt.startAt, tz)} with ${appt.stylistName}`}
      dismissible={!move.isPending}
      footer={
        <>
          <Button variant="secondary" size="md" onClick={() => onOpenChange(false)} disabled={move.isPending}>
            Keep as is
          </Button>
          <Button size="md" onClick={submit} disabled={!time} loading={move.isPending}>
            Move booking
          </Button>
        </>
      }
    >
      <div className="space-y-5 pb-2">
        <DateNav
          date={date}
          onChange={(d) => {
            setDate(d < today ? today : d);
            setTime(null);
          }}
        />

        {isOwner && stylists.length > 1 && (
          <section>
            <h3 className="mb-2 text-sm font-semibold text-ink">Stylist</h3>
            <div className="flex flex-wrap gap-2">
              {stylists.map((s) => {
                const can = needed.every((id) => s.serviceIds.includes(id));
                return (
                  <Chip
                    key={s.id}
                    selected={s.id === stylistId}
                    disabled={!can}
                    title={can ? undefined : `${s.name} doesn't do every service in this booking`}
                    onClick={() => {
                      setStylistId(s.id);
                      setTime(null);
                    }}
                  >
                    {s.name}
                  </Chip>
                );
              })}
            </div>
          </section>
        )}

        {isOwner && (
          <SwitchRow
            checked={override}
            onChange={(v) => {
              setOverride(v);
              setTime(null);
            }}
            label="Ignore working hours"
            hint="Allows times outside hours or over a break. It can never overlap another booking."
          />
        )}

        <section>
          <h3 id={timesLabel} className="mb-2 text-sm font-semibold text-ink">
            Free times · {holdMin} min
          </h3>
          {free.cal.isError ? (
            <p className="text-sm text-danger">
              {getErrorMessage(free.cal.error)}{' '}
              <button type="button" className="font-semibold underline" onClick={() => void free.cal.refetch()}>
                Retry
              </button>
            </p>
          ) : (
            <TimeGrid
              aria-labelledby={timesLabel}
              starts={free.starts}
              value={time}
              onChange={setTime}
              tz={free.tz ?? tz}
              loading={free.cal.isPending}
              emptyText="No free time on this day. Try another day or stylist."
            />
          )}
        </section>
      </div>
    </BottomSheet>
  );
}
