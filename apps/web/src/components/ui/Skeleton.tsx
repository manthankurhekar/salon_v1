import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/** Soft beige placeholder block. Give it a size: `<Skeleton className="h-5 w-40" />`. */
export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return <div aria-hidden="true" className={cn('rounded-xl bg-beige/70 motion-safe:animate-pulse', className)} {...props} />;
}

/** Generic loading screen: header, a big card and a few rows. Used while a page's code loads. */
export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="mx-auto w-full max-w-3xl px-5 pt-5 pb-8 md:px-8 md:pt-8">
      <div className="mb-6 flex items-center gap-3">
        <Skeleton className="h-11 w-20 rounded-full" />
        <Skeleton className="h-6 w-44" />
      </div>
      <Skeleton className="mb-4 h-28 w-full rounded-2xl" />
      <div className="mb-4 grid grid-cols-2 gap-3">
        <Skeleton className="h-20 rounded-2xl" />
        <Skeleton className="h-20 rounded-2xl" />
      </div>
      <Skeleton className="mb-3 h-16 w-full rounded-2xl" />
      <Skeleton className="h-16 w-full rounded-2xl" />
    </div>
  );
}
