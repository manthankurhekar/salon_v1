import { formatINR } from '@salonos/shared';
import { Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatDuration } from './booking';

export interface BookingSummaryProps {
  /** "Haircut + Beard trim" */
  title: string;
  totalDurationMin: number;
  /** "Rohan", or null for "Anyone" */
  stylistName: string | null;
  subtotalPaise: number;
  /** after a coupon; shows the old price struck out when lower */
  totalPaise?: number;
  className?: string;
}

/** "Haircut + Beard trim / 65 min · with Rohan ........ ₹598" */
export function BookingSummary({ title, totalDurationMin, stylistName, subtotalPaise, totalPaise, className }: BookingSummaryProps) {
  const discounted = totalPaise != null && totalPaise < subtotalPaise;
  return (
    <Card padding="none" className={cn('flex items-center gap-3 px-4 py-4', className)}>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-[17px] leading-snug font-semibold text-ink">{title}</p>
        <p className="mt-0.5 text-sm text-muted">
          {formatDuration(totalDurationMin)} · {stylistName ? `with ${stylistName}` : 'with any stylist'}
        </p>
      </div>
      <div className="shrink-0 text-right">
        {discounted && <p className="text-sm text-muted line-through tabular-nums">{formatINR(subtotalPaise)}</p>}
        <p className="text-lg font-bold text-ink tabular-nums">{formatINR(discounted ? totalPaise : subtotalPaise)}</p>
      </div>
    </Card>
  );
}

/** "Step 3 of 4" with four bars (done + current = charcoal). */
export function StepBar({ step, total = 4, className }: { step: number; total?: number; className?: string }) {
  return (
    <div className={className}>
      <div className="flex gap-1.5" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={cn('h-1 flex-1 rounded-full', i < step ? 'bg-ink' : 'bg-beige-strong')} />
        ))}
      </div>
      <p className="mt-1.5 text-sm text-muted">
        Step {step} of {total}
      </p>
    </div>
  );
}
