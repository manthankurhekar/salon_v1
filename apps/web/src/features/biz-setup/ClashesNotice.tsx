import { DEFAULT_TIMEZONE, formatDateShort, formatTime12, utcToZoned, type ClashWarning } from '@salonos/shared';
import { TriangleAlert, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';

export interface ClashesNoticeProps {
  clashes: ClashWarning['clashes'];
  /** What changed, e.g. "the new hours" (used in the heading). */
  what?: string;
  /** Replaces the whole heading. */
  title?: string;
  /** Text under the heading. */
  text?: string;
  tz?: string;
  onDismiss?: () => void;
}

/**
 * Warning list for bookings that now fall outside working time after a schedule change.
 * Nothing is cancelled automatically, so the owner must move or cancel these by hand.
 */
export function ClashesNotice({ clashes, what = 'this change', title, text, tz = DEFAULT_TIMEZONE, onDismiss }: ClashesNoticeProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  // The save button is often far below this box, so bring a new warning into view.
  useEffect(() => {
    if (clashes.length === 0) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    boxRef.current?.scrollIntoView?.({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  }, [clashes]);

  if (clashes.length === 0) return null;
  const n = clashes.length;
  return (
    <div ref={boxRef} role="alert" className="mb-4 rounded-2xl border border-pending-fg/25 bg-pending-bg p-4 text-pending-fg">
      <div className="flex items-start gap-3">
        <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">
            {title ?? `${n} booking${n === 1 ? '' : 's'} now fall${n === 1 ? 's' : ''} outside ${what}`}
          </h2>
          <p className="mt-0.5 text-sm">
            {text ?? 'Saved. These bookings were not cancelled. Please move or cancel them, and tell the customer.'}
          </p>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Hide this warning"
            className="-mt-2 -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-white/50"
          >
            <X className="size-[18px]" aria-hidden="true" />
          </button>
        )}
      </div>
      <ul className="mt-3 divide-y divide-pending-fg/15 overflow-hidden rounded-xl bg-white text-ink">
        {clashes.map((c) => (
          <li key={c.appointmentId}>
            <Link
              to={`/biz/appointments/${c.appointmentId}`}
              className="flex min-h-13 items-center justify-between gap-3 px-3.5 py-2 hover:bg-bg"
            >
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-medium">{c.customerName || 'Customer'}</span>
                <span className="block truncate text-[13px] text-muted">
                  {formatDateShort(utcToZoned(c.startAt, tz).date)} · {formatTime12(c.startAt, tz)} · {c.stylistName}
                </span>
              </span>
              <span className="shrink-0 text-sm font-semibold underline underline-offset-4">Open</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
