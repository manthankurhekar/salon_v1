import type { ServiceDTO } from '@salonos/shared';
import { Chip, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';

export interface ServiceChipsProps {
  services: ServiceDTO[] | undefined;
  selected: string[];
  onChange: (ids: string[]) => void;
  loading?: boolean;
  className?: string;
  'aria-labelledby'?: string;
}

/** Multi-select pills: "Haircut · 45 min". Only active services. */
export function ServiceChips({ services, selected, onChange, loading = false, className, ...rest }: ServiceChipsProps) {
  if (loading) {
    return (
      <div className={cn('flex flex-wrap gap-2.5', className)} role="status" aria-label="Loading services">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-11 w-36 rounded-full" />
        ))}
      </div>
    );
  }
  const list = (services ?? []).filter((s) => s.active).sort((a, b) => a.sortOrder - b.sortOrder);
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <div role="group" aria-labelledby={rest['aria-labelledby']} className={cn('flex flex-wrap gap-2.5', className)}>
      {list.map((s) => (
        <Chip key={s.id} selected={selected.includes(s.id)} onClick={() => toggle(s.id)}>
          {s.name} · {s.durationMin} min
        </Chip>
      ))}
    </div>
  );
}
