import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

const WIDTHS = {
  /** forms, login */
  narrow: 'max-w-xl',
  /** most screens */
  default: 'max-w-3xl',
  /** owner dashboards, calendar, tables on laptops */
  wide: 'max-w-6xl',
  full: 'max-w-none',
} as const;

export interface PageProps extends ComponentProps<'div'> {
  width?: keyof typeof WIDTHS;
}

/** Standard page container: 20px side padding on phones, centred with a max width on bigger screens. */
export function Page({ width = 'default', className, ...props }: PageProps) {
  return <div className={cn('mx-auto w-full px-5 pt-5 pb-8 md:px-8 md:pt-8', WIDTHS[width], className)} {...props} />;
}
