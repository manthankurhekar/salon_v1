import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface EmptyStateProps {
  title: ReactNode;
  text?: ReactNode;
  /** e.g. <Button asChild size="md"><Link to="/">Find a salon</Link></Button> */
  action?: ReactNode;
  /** Small icon shown in a beige circle (lucide icon). */
  icon?: ReactNode;
  className?: string;
}

/** Shown when a list or screen has nothing to show yet. */
export function EmptyState({ title, text, action, icon, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center rounded-2xl border border-dashed border-line-strong bg-white/60 px-6 py-10 text-center',
        className,
      )}
    >
      {icon && (
        <div aria-hidden="true" className="mb-3 flex size-12 items-center justify-center rounded-full bg-beige text-ink [&_svg]:size-5">
          {icon}
        </div>
      )}
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      {text && <p className="mt-1 max-w-xs text-sm text-muted">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
