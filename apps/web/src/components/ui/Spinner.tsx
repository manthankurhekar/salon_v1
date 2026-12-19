import { cn } from '@/lib/cn';

const SIZES = { sm: 16, md: 20, lg: 28 } as const;

export interface SpinnerProps {
  size?: keyof typeof SIZES;
  className?: string;
  /** Screen-reader text. Pass null when the spinner is decorative (e.g. inside a busy button). */
  label?: string | null;
}

export function Spinner({ size = 'md', className, label = 'Loading' }: SpinnerProps) {
  const px = SIZES[size];
  return (
    <span
      role={label ? 'status' : undefined}
      aria-label={label ?? undefined}
      aria-hidden={label ? undefined : true}
      className={cn('inline-flex shrink-0 text-muted', className)}
    >
      <svg width={px} height={px} viewBox="0 0 24 24" fill="none" className="animate-spin">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
        <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/** Centered spinner that fills the screen (used by route guards while a session is restored). */
export function FullPageSpinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <Spinner size="lg" label={label} />
    </div>
  );
}
