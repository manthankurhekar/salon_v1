import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface PillTabItem<T extends string = string> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
}

export interface PillTabsProps<T extends string = string> {
  items: ReadonlyArray<PillTabItem<T>>;
  value: T;
  onChange: (value: T) => void;
  /** Equal-width tabs that fill the row (stylist tabs "Rohan / Meera / Imran", "Day / Week"). */
  fill?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  'aria-label'?: string;
}

/**
 * Segmented pills: "Services / Stylists / Reviews", stylist tabs, "Day / Week".
 * Selected = charcoal with white text. Arrow keys move between tabs.
 */
export function PillTabs<T extends string = string>({
  items,
  value,
  onChange,
  fill = false,
  size = 'md',
  className,
  'aria-label': ariaLabel,
}: PillTabsProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const hasSelected = items.some((it) => it.value === value);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    const jump = e.key === 'Home' ? 'first' : e.key === 'End' ? 'last' : null;
    if (!step && !jump) return;
    e.preventDefault();
    const enabled = items.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i >= 0);
    if (enabled.length === 0) return;
    let target: number;
    if (jump === 'first') target = enabled[0]!;
    else if (jump === 'last') target = enabled[enabled.length - 1]!;
    else {
      const pos = enabled.indexOf(index);
      target = enabled[(pos + step + enabled.length) % enabled.length]!;
    }
    const item = items[target];
    if (!item) return;
    refs.current[target]?.focus();
    onChange(item.value);
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn('no-scrollbar flex gap-2 overflow-x-auto', className)}
    >
      {items.map((item, i) => {
        const selected = item.value === value;
        const focusable = selected || (!hasSelected && i === 0);
        return (
          <button
            key={item.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={focusable ? 0 : -1}
            disabled={item.disabled}
            onClick={() => onChange(item.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              'inline-flex shrink-0 items-center justify-center rounded-full font-semibold whitespace-nowrap transition-colors',
              'disabled:pointer-events-none disabled:opacity-45',
              size === 'md' ? 'h-12 px-5 text-[15px]' : 'h-11 px-4 text-sm',
              fill && 'min-w-0 flex-1 px-3',
              selected ? 'bg-ink text-white' : 'bg-beige text-ink hover:bg-beige-strong',
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
