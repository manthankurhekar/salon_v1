import type { AppointmentSource, AppointmentStatus } from '@salonos/shared';
import { cn } from '@/lib/cn';

export type StatusTone = 'confirmed' | 'pending' | 'walkin' | 'completed' | 'progress' | 'ended' | 'declined';

export interface StatusMeta {
  label: string;
  tone: StatusTone;
}

/** Tag colours per tone (bg + text). Calendar blocks can reuse these. */
export const statusToneClasses: Record<StatusTone, string> = {
  confirmed: 'bg-confirmed-bg text-confirmed-fg',
  pending: 'bg-pending-bg text-pending-fg',
  walkin: 'bg-walkin-bg text-walkin-fg',
  completed: 'bg-completed-bg text-completed-fg',
  progress: 'bg-progress-bg text-progress-fg',
  ended: 'bg-ended-bg text-ended-fg',
  declined: 'bg-declined-bg text-declined-fg',
};

/**
 * Label + colour for a booking. A confirmed walk-in shows "Walk-in"; every other status shows its own name.
 */
export function getStatusMeta(status: AppointmentStatus, source?: AppointmentSource | null): StatusMeta {
  switch (status) {
    case 'pending':
      return { label: 'Needs approval', tone: 'pending' };
    case 'confirmed':
      return source === 'walkin' ? { label: 'Walk-in', tone: 'walkin' } : { label: 'Confirmed', tone: 'confirmed' };
    case 'in_progress':
      return { label: 'In progress', tone: 'progress' };
    case 'completed':
      return { label: 'Completed', tone: 'completed' };
    case 'cancelled':
      return { label: 'Cancelled', tone: 'ended' };
    case 'rejected':
      return { label: 'Rejected', tone: 'declined' };
    case 'expired':
      return { label: 'Expired', tone: 'ended' };
    case 'no_show':
      return { label: 'No-show', tone: 'declined' };
    default: {
      // A status the app doesn't know yet: still show text, never colour alone.
      const raw = String(status as string);
      return { label: raw.replace(/_/g, ' '), tone: 'ended' };
    }
  }
}

export interface StatusTagProps {
  status: AppointmentStatus;
  source?: AppointmentSource | null;
  /** Override the text, e.g. "Pending" on customer screens instead of "Needs approval". */
  label?: string;
  size?: 'sm' | 'md';
  className?: string;
}

/** Coloured pill that ALWAYS shows a text label. */
export function StatusTag({ status, source, label, size = 'md', className }: StatusTagProps) {
  const meta = getStatusMeta(status, source);
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full font-semibold whitespace-nowrap',
        size === 'sm' ? 'h-5 px-2 text-[11px]' : 'h-6 px-2.5 text-[13px]',
        statusToneClasses[meta.tone],
        className,
      )}
    >
      {label ?? meta.label}
    </span>
  );
}
