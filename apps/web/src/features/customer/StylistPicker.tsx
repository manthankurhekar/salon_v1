import type { StylistPublicDTO } from '@salonos/shared';
import { Check } from 'lucide-react';
import { Avatar } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { StylistChoice } from './booking';

export interface StylistPickerProps {
  stylists: readonly Pick<StylistPublicDTO, 'id' | 'name' | 'initials' | 'title'>[];
  value: StylistChoice;
  onChange: (value: StylistChoice) => void;
  /** row = round avatars with the name under them (salon details); list = full-width cards (booking step 2) */
  variant?: 'row' | 'list';
  /** text under "Anyone" in the list variant */
  anyHint?: string;
  className?: string;
}

/** "Anyone" + one choice per stylist. Always shows the name as text next to the initials. */
export function StylistPicker({
  stylists,
  value,
  onChange,
  variant = 'row',
  anyHint = 'The first free stylist',
  className,
}: StylistPickerProps) {
  const options = [
    { id: 'any' as const, name: 'Anyone', initials: 'Any', title: anyHint },
    ...stylists.map((s) => ({ id: s.id, name: s.name, initials: s.initials, title: s.title })),
  ];

  if (variant === 'list') {
    return (
      <div role="radiogroup" aria-label="Choose a stylist" className={cn('flex flex-col gap-2.5', className)}>
        {options.map((o) => {
          const selected = o.id === value;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(o.id)}
              className={cn(
                'flex min-h-16 w-full items-center gap-3.5 rounded-2xl border bg-card px-4 py-3 text-left transition-colors',
                selected ? 'border-ink ring-1 ring-ink' : 'border-line hover:border-line-strong',
              )}
            >
              <Avatar name={o.name} initials={o.initials} size="md" className={o.id === 'any' ? 'text-xs' : undefined} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-semibold text-ink">{o.name}</span>
                {o.title && <span className="block truncate text-sm text-muted">{o.title}</span>}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-full border',
                  selected ? 'border-ink bg-ink text-white' : 'border-line-strong bg-white',
                )}
              >
                {selected && <Check className="size-4" strokeWidth={3} />}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div role="radiogroup" aria-label="Choose a stylist" className={cn('no-scrollbar -mx-1 flex gap-3 overflow-x-auto px-1 py-1', className)}>
      {options.map((o) => {
        const selected = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(o.id)}
            className="flex w-16 shrink-0 flex-col items-center gap-1.5 rounded-xl py-1"
          >
            <Avatar
              name={o.name}
              initials={o.initials}
              size="lg"
              selected={selected}
              className={cn(o.id === 'any' ? 'text-sm font-medium' : 'font-medium', selected && 'bg-ink text-white')}
            />
            <span className={cn('max-w-full truncate text-sm', selected ? 'font-semibold text-ink' : 'text-muted')}>{o.name}</span>
          </button>
        );
      })}
    </div>
  );
}
