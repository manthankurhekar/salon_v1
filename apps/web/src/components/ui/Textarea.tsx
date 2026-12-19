import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export interface TextareaProps extends ComponentProps<'textarea'> {
  invalid?: boolean;
}

export function Textarea({ className, invalid, ...props }: TextareaProps) {
  const ariaInvalid = props['aria-invalid'];
  const isInvalid = Boolean(invalid) || ariaInvalid === true || ariaInvalid === 'true';
  return (
    <textarea
      rows={3}
      {...props}
      aria-invalid={isInvalid || undefined}
      className={cn(
        'block min-h-24 w-full resize-y rounded-[14px] border border-line bg-white px-4 py-3 text-base text-ink outline-none transition-colors',
        'placeholder:text-subtle focus:border-ink focus:ring-1 focus:ring-ink',
        'aria-[invalid=true]:border-danger aria-[invalid=true]:focus:ring-danger',
        'disabled:cursor-not-allowed disabled:bg-bg disabled:opacity-70',
        className,
      )}
    />
  );
}
