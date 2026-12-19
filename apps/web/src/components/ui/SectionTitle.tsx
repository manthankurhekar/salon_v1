import type { ReactNode } from 'react';
import { Link, type To } from 'react-router';
import { cn } from '@/lib/cn';

export interface SectionTitleProps {
  title: ReactNode;
  /** Shows a "See all" link to this path. */
  to?: To;
  /** Link text (default "See all"). */
  actionLabel?: ReactNode;
  /** Any custom right-side element (replaces the link). */
  action?: ReactNode;
  as?: 'h2' | 'h3';
  className?: string;
}

/** Section heading (~18px semibold) with an optional "See all" link. */
export function SectionTitle({ title, to, actionLabel = 'See all', action, as: Heading = 'h2', className }: SectionTitleProps) {
  return (
    <div className={cn('mb-3 flex items-center justify-between gap-3', className)}>
      <Heading className="text-lg font-semibold tracking-tight text-ink">{title}</Heading>
      {action ??
        (to !== undefined && (
          <Link
            to={to}
            className="-my-2 inline-flex min-h-11 items-center px-1 text-sm font-medium text-muted underline underline-offset-4 hover:text-ink"
          >
            {actionLabel}
          </Link>
        ))}
    </div>
  );
}
