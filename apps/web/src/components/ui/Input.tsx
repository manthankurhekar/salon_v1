import type { ComponentProps, MouseEvent, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface InputProps extends Omit<ComponentProps<'input'>, 'prefix'> {
  /** Shown inside the box before the text, e.g. "+91". Clicking it focuses the input. */
  prefix?: ReactNode;
  /** Shown inside the box after the text, e.g. an icon or "min". */
  suffix?: ReactNode;
  /** Red border. Field sets aria-invalid for you when it has an error. */
  invalid?: boolean;
  /** Classes for the outer box (the input itself gets `className`). */
  wrapperClassName?: string;
}

function focusInput(e: MouseEvent<HTMLDivElement>) {
  const input = e.currentTarget.querySelector('input');
  if (input && e.target !== input) {
    e.preventDefault();
    input.focus();
  }
}

export function Input({ prefix, suffix, invalid, className, wrapperClassName, disabled, ...props }: InputProps) {
  const ariaInvalid = props['aria-invalid'];
  const isInvalid = Boolean(invalid) || ariaInvalid === true || ariaInvalid === 'true';
  return (
    <div
      onMouseDown={focusInput}
      data-invalid={isInvalid || undefined}
      data-disabled={disabled || undefined}
      className={cn(
        'flex h-13 w-full items-center rounded-[14px] border border-line bg-white transition-colors',
        'focus-within:border-ink focus-within:ring-1 focus-within:ring-ink',
        'data-[invalid]:border-danger data-[invalid]:focus-within:ring-danger',
        'data-[disabled]:bg-bg data-[disabled]:opacity-70',
        wrapperClassName,
      )}
    >
      {prefix != null && (
        <span className="flex h-full shrink-0 items-center pl-4 text-base text-muted select-none">{prefix}</span>
      )}
      <input
        disabled={disabled}
        {...props}
        aria-invalid={isInvalid || undefined}
        className={cn(
          'h-full min-w-0 flex-1 rounded-[14px] bg-transparent px-4 text-base text-ink outline-none placeholder:text-subtle',
          'disabled:cursor-not-allowed',
          prefix != null && 'pl-2',
          suffix != null && 'pr-2',
          className,
        )}
      />
      {suffix != null && <span className="flex h-full shrink-0 items-center pr-4 text-muted">{suffix}</span>}
    </div>
  );
}
