import { formatINR } from '@salonos/shared';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export interface PriceProps extends Omit<ComponentProps<'span'>, 'children'> {
  /** Integer paise. 845000 → "₹8,450", 59950 → "₹599.50". */
  paise: number;
  /** Struck-through (old price). */
  strike?: boolean;
}

/** Rupee amount with Indian digit grouping. */
export function Price({ paise, strike = false, className, ...props }: PriceProps) {
  return (
    <span className={cn('tabular-nums', strike && 'text-muted line-through', className)} {...props}>
      {formatINR(paise)}
    </span>
  );
}
