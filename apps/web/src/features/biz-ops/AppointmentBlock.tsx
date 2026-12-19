import { formatTime12, type AppointmentDTO } from '@salonos/shared';
import { Link } from 'react-router';
import { getStatusMeta, statusToneClasses } from '@/components/ui';
import { cn } from '@/lib/cn';
import { blockGeometry, serviceNames, type MinuteRange } from './logic';

export interface AppointmentBlockProps {
  appt: AppointmentDTO;
  date: string;
  range: MinuteRange;
}

/**
 * A booking on the day view. Colour comes from its status/source, and the status is always written
 * on it too (never colour alone). Height = the time the stylist is held (whole 15-minute blocks).
 */
export function AppointmentBlock({ appt, date, range }: AppointmentBlockProps) {
  const tz = appt.timezone;
  const meta = getStatusMeta(appt.status, appt.source);
  const { top, height } = blockGeometry(appt.startAt, appt.blockEndAt, date, tz, range);
  if (height <= 0) return null;
  const h = Math.max(18, height - 2);
  const compact = h < 42;
  const name = appt.customer.name || 'Customer';
  const services = serviceNames(appt);
  const time = formatTime12(appt.startAt, tz);
  const tag = (
    <span className="shrink-0 rounded-full bg-white/65 px-1.5 text-[11px] leading-[18px] font-semibold">{meta.label}</span>
  );

  return (
    <Link
      to={`/biz/appointments/${appt.id}`}
      aria-label={`${name}, ${services}, ${time}, ${appt.stylistName}, ${meta.label}`}
      className={cn(
        'absolute inset-x-1.5 z-10 overflow-hidden rounded-[10px] px-2.5 text-left transition-[filter] hover:brightness-[0.97] focus-visible:z-30',
        statusToneClasses[meta.tone],
        compact ? 'flex items-center gap-1.5' : 'py-1.5',
      )}
      style={{ top: top + 1, height: h }}
    >
      {compact ? (
        <>
          <span className="min-w-0 truncate text-[13px] leading-tight">
            <span className="font-bold">{name}</span> · {services}
          </span>
          <span className="ml-auto">{tag}</span>
        </>
      ) : (
        <>
          <span className="flex items-start gap-2">
            <span className="min-w-0 flex-1 truncate text-[15px] leading-snug font-bold">{name}</span>
            {tag}
          </span>
          <span className="block truncate text-sm leading-snug">
            {services} · {time}
          </span>
        </>
      )}
    </Link>
  );
}
