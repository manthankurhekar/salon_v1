import type { ReactNode } from 'react';
import type { To } from 'react-router';
import { cn } from '@/lib/cn';
import { BackButton } from './BackButton';

export interface PageHeaderProps {
  title: ReactNode;
  /** Small muted line under the title. */
  subtitle?: ReactNode;
  /** true (default) = Back pill that goes back in history; a path = go there; false = no Back pill. */
  back?: boolean | To;
  /** Custom back action (e.g. previous booking step). */
  onBack?: () => void;
  /** Right side: avatar, small buttons… */
  right?: ReactNode;
  className?: string;
}

/** "Back" pill + page title (h1), with an optional right slot. */
export function PageHeader({ title, subtitle, back = true, onBack, right, className }: PageHeaderProps) {
  const showBack = back !== false;
  return (
    <header className={cn('mb-5 flex items-center gap-3', className)}>
      {showBack && <BackButton to={typeof back === 'boolean' ? undefined : back} onClick={onBack} />}
      <div className="min-w-0 flex-1">
        <h1
          className={cn(
            'line-clamp-2 font-bold tracking-tight text-ink',
            showBack ? 'text-xl leading-tight' : 'text-2xl leading-tight',
          )}
        >
          {title}
        </h1>
        {subtitle && <p className="mt-0.5 truncate text-sm text-muted">{subtitle}</p>}
      </div>
      {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
    </header>
  );
}
