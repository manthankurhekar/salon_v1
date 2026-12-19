import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export const chipVariants = cva(
  'inline-flex min-h-11 items-center justify-center gap-1.5 text-center text-[15px] leading-tight transition-colors select-none disabled:pointer-events-none disabled:opacity-45',
  {
    variants: {
      selected: {
        true: 'bg-ink font-semibold text-white',
        false: 'bg-beige font-medium text-ink hover:bg-beige-strong',
      },
      /** pill = service chips; rounded = the home category grid */
      shape: {
        pill: 'rounded-full px-4',
        rounded: 'min-h-12 rounded-[14px] px-2 py-1.5',
      },
    },
    defaultVariants: { selected: false, shape: 'pill' },
  },
);

export interface ChipProps extends ComponentProps<'button'> {
  /** Charcoal with white text when true. Sets aria-pressed. */
  selected?: boolean;
  shape?: 'pill' | 'rounded';
  /** Render the child (e.g. a <Link>) with chip styles; no aria-pressed then. */
  asChild?: boolean;
}

/** Toggle pill (multi-select service chips, filters). */
export function Chip({ selected = false, shape, asChild = false, className, type, ...props }: ChipProps) {
  const classes = cn(chipVariants({ selected, shape }), className);
  if (asChild) return <Slot className={classes} {...props} />;
  return <button type={type ?? 'button'} aria-pressed={selected} className={classes} {...props} />;
}
