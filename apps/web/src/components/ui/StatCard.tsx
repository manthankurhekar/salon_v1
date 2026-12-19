import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Skeleton } from './Skeleton';

export interface StatCardProps {
  label: ReactNode;
  value: ReactNode;
  /** Small muted line under the value. */
  hint?: ReactNode;
  /** stacked = label over number ("Appointments 14"); inline = label left, number right ("Today's revenue ₹8,450"). */
  layout?: 'stacked' | 'inline';
  /** Show a skeleton instead of the value. */
  loading?: boolean;
  className?: string;
}

/** Card with a label and a big number. */
export function StatCard({ label, value, hint, layout = 'stacked', loading = false, className }: StatCardProps) {
  const valueNode = loading ? (
    <Skeleton className={cn('h-7', layout === 'inline' ? 'w-24' : 'mt-1.5 w-12')} />
  ) : (
    <p className="text-[26px] leading-tight font-bold tracking-tight text-ink tabular-nums">{value}</p>
  );

  if (layout === 'inline') {
    return (
      <div className={cn('flex min-h-16 items-center justify-between gap-3 rounded-2xl border border-line bg-card px-4 py-3', className)}>
        <div className="min-w-0">
          <p className="text-[15px] text-muted">{label}</p>
          {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
        </div>
        {valueNode}
      </div>
    );
  }

  return (
    <div className={cn('rounded-2xl border border-line bg-card px-4 py-3.5', className)}>
      <p className="text-sm text-muted">{label}</p>
      {valueNode}
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}
