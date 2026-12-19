import { formatINR, type ServiceDTO } from '@salonos/shared';
import { Check, Plus } from 'lucide-react';
import { Card, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatDuration } from './booking';

export interface ServiceListProps {
  services: readonly ServiceDTO[];
  /** when given, rows can be tapped to pick / unpick */
  selectedIds?: readonly string[];
  onToggle?: (serviceId: string) => void;
  className?: string;
}

/** White card with one row per service: "Haircut / 45 min ........ ₹399". */
export function ServiceList({ services, selectedIds, onToggle, className }: ServiceListProps) {
  const selectable = Boolean(onToggle);
  return (
    <Card padding="none" className={cn('divide-y divide-line overflow-hidden', className)}>
      {services.map((s) => {
        const selected = selectedIds?.includes(s.id) ?? false;
        const body = (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base font-semibold text-ink">{s.name}</span>
              <span className="block text-sm text-muted">{formatDuration(s.durationMin)}</span>
            </span>
            <span className="shrink-0 self-start pt-0.5 text-lg font-bold text-ink tabular-nums">{formatINR(s.pricePaise)}</span>
            {selectable && (
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-7 shrink-0 items-center justify-center rounded-full border transition-colors',
                  selected ? 'border-ink bg-ink text-white' : 'border-line-strong bg-white text-muted',
                )}
              >
                {selected ? <Check className="size-4" strokeWidth={3} /> : <Plus className="size-4" />}
              </span>
            )}
          </>
        );
        if (!selectable) {
          return (
            <div key={s.id} className="flex items-center gap-3 px-4 py-3.5">
              {body}
            </div>
          );
        }
        return (
          <button
            key={s.id}
            type="button"
            aria-pressed={selected}
            aria-label={`${s.name}, ${formatDuration(s.durationMin)}, ${formatINR(s.pricePaise)}`}
            onClick={() => onToggle?.(s.id)}
            className={cn(
              'flex min-h-16 w-full items-center gap-3 px-4 py-3.5 text-left transition-colors',
              selected ? 'bg-bg' : 'hover:bg-bg/60',
            )}
          >
            {body}
          </button>
        );
      })}
    </Card>
  );
}

export function ServiceListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="divide-y divide-line rounded-2xl border border-line bg-card">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-4">
          <div className="flex-1">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="mt-2 h-3.5 w-14" />
          </div>
          <Skeleton className="h-5 w-14" />
        </div>
      ))}
    </div>
  );
}
