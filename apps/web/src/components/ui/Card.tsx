import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export const cardVariants = cva('rounded-2xl border border-line bg-card text-ink', {
  variants: {
    padding: {
      none: '',
      sm: 'p-3',
      md: 'p-4',
      lg: 'p-5',
    },
    /** hover/press feedback for tappable cards (use with asChild + <Link>) */
    interactive: {
      true: 'block transition-colors hover:border-line-strong active:bg-bg',
      false: '',
    },
  },
  defaultVariants: { padding: 'md', interactive: false },
});

export interface CardProps extends ComponentProps<'div'>, VariantProps<typeof cardVariants> {
  asChild?: boolean;
}

/** White card, 16px corners, 1px warm border. For row lists use `padding="none"` + `divide-y divide-line`. */
export function Card({ className, padding, interactive, asChild = false, ...props }: CardProps) {
  const Comp = asChild ? Slot : 'div';
  return <Comp className={cn(cardVariants({ padding, interactive }), className)} {...props} />;
}
