import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { getErrorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button } from './Button';

export interface ErrorStateProps {
  title?: ReactNode;
  /** Text to show. Default: a friendly message made from `error`. */
  message?: ReactNode;
  /** The thrown error (ApiError or anything). */
  error?: unknown;
  /** Shows a "Retry" button, e.g. `onRetry={() => query.refetch()}`. */
  onRetry?: () => void;
  /** Spinner on the Retry button. */
  retrying?: boolean;
  className?: string;
}

/** Shown when loading failed. Always offer Retry when you can. */
export function ErrorState({
  title = "Couldn't load this",
  message,
  error,
  onRetry,
  retrying = false,
  className,
}: ErrorStateProps) {
  const text = message ?? (error !== undefined ? getErrorMessage(error) : 'Something went wrong. Please try again.');
  return (
    <div
      role="alert"
      className={cn('flex flex-col items-center rounded-2xl border border-line bg-card px-6 py-10 text-center', className)}
    >
      <div aria-hidden="true" className="mb-3 flex size-12 items-center justify-center rounded-full bg-danger-bg text-danger">
        <CircleAlert className="size-5" />
      </div>
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      <p className="mt-1 max-w-xs text-sm text-muted">{text}</p>
      {onRetry && (
        <Button variant="outline" size="md" className="mt-5 min-w-32" onClick={onRetry} loading={retrying}>
          Retry
        </Button>
      )}
    </div>
  );
}
