import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface ConfirmBarProps {
  /** The action(s), usually one <Button block>. Several children share the row equally. */
  children: ReactNode;
  /** Muted line above the action, e.g. "65 min · 11:45 AM – 12:50 PM". */
  summary?: ReactNode;
  /** Bold value on the right of the summary line, e.g. <Price paise={59800} />. */
  summaryEnd?: ReactNode;
  className?: string;
}

/**
 * Sticky white bar at the bottom of the screen with the main action.
 * Sits above the phone tab bar when one is shown, pads the iPhone home-indicator area,
 * and reserves its own height in the page so nothing is hidden behind it.
 */
export function ConfirmBar({ children, summary, summaryEnd, className }: ConfirmBarProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);

  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const measure = () => setHeight(el.offsetHeight);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const hasSummary = summary != null || summaryEnd != null;

  return (
    <>
      <div aria-hidden="true" style={{ height }} />
      <div
        ref={barRef}
        className={cn(
          'fixed inset-x-0 bottom-[var(--bottom-nav-h)] z-30 border-t border-line bg-white md:left-[var(--sidebar-w)]',
          className,
        )}
      >
        <div className="mx-auto w-full max-w-3xl px-5 pt-3 pb-[calc(0.75rem_+_var(--bottom-safe))] md:px-8">
          {hasSummary && (
            <div className="mb-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0 truncate text-sm text-muted">{summary}</div>
              {summaryEnd != null && <div className="shrink-0 text-lg font-bold text-ink">{summaryEnd}</div>}
            </div>
          )}
          <div className="flex gap-3 [&>*]:flex-1">{children}</div>
        </div>
      </div>
    </>
  );
}
