import { formatDateShort, formatTime12, utcToZoned, type AppointmentDTO } from '@salonos/shared';
import { Link } from 'react-router';
import { StatusTag } from '@/components/ui';
import { cn } from '@/lib/cn';
import { serviceNames } from './logic';

export interface AppointmentRowProps {
  appt: AppointmentDTO;
  /** Show the date above the time (lists that span days). */
  showDate?: boolean;
  /** Bold line: the customer (default) or the services (on a customer's own page). */
  primary?: 'customer' | 'services';
  className?: string;
}

/** One tappable row: time · name + services · stylist · status tag. Opens the booking. */
export function AppointmentRow({ appt, showDate = false, primary = 'customer', className }: AppointmentRowProps) {
  const tz = appt.timezone;
  const date = utcToZoned(appt.startAt, tz).date;
  return (
    <Link
      to={`/biz/appointments/${appt.id}`}
      className={cn('flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-bg active:bg-beige/40', className)}
    >
      <div className="w-[4.75rem] shrink-0">
        {showDate && <p className="text-xs text-muted">{formatDateShort(date)}</p>}
        <p className="text-[15px] font-semibold text-ink tabular-nums">{formatTime12(appt.startAt, tz)}</p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold text-ink">
          {primary === 'customer' ? appt.customer.name || 'Customer' : serviceNames(appt)}
        </p>
        <p className="truncate text-sm text-muted">
          {primary === 'customer' ? `${serviceNames(appt)} · ${appt.stylistName}` : `with ${appt.stylistName}`}
        </p>
      </div>
      <StatusTag status={appt.status} source={appt.source} />
    </Link>
  );
}
