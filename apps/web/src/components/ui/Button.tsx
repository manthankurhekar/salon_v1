import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';
import { Spinner } from './Spinner';

export const buttonVariants = cva(
  [
    'relative inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-semibold',
    'transition-colors select-none',
    'disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45',
    '[&_svg]:size-[18px] [&_svg]:shrink-0',
  ],
  {
    variants: {
      variant: {
        /** charcoal, white text — the main action */
        primary: 'bg-ink text-white hover:bg-ink/90 active:bg-ink/80',
        /** beige — e.g. "Reject" next to "Accept" */
        secondary: 'bg-beige text-ink hover:bg-beige-strong active:bg-beige-strong',
        /** white with border — e.g. "Back" */
        outline: 'border border-line bg-white text-ink hover:bg-bg active:bg-beige/50',
        ghost: 'bg-transparent text-ink hover:bg-beige/60 active:bg-beige',
        danger: 'bg-danger text-white hover:bg-danger/90 active:bg-danger/80',
      },
      size: {
        /** 52px — full-width page actions */
        lg: 'h-13 rounded-[14px] px-6 text-base',
        /** 48px — card actions (Accept / Reject) */
        md: 'h-12 rounded-[14px] px-5 text-[15px]',
        /** 44px — compact, still a full touch target */
        sm: 'h-11 rounded-xl px-4 text-sm',
        /** 44px round icon button — give it an aria-label */
        icon: 'size-11 rounded-full p-0',
      },
      block: {
        true: 'w-full',
        false: '',
      },
    },
    defaultVariants: { variant: 'primary', size: 'lg', block: false },
  },
);

export interface ButtonProps extends ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  /** Render the child element (e.g. a react-router <Link>) with button styles. */
  asChild?: boolean;
  /** Shows a spinner and disables the button. */
  loading?: boolean;
}

export function Button({
  className,
  variant,
  size,
  block,
  asChild = false,
  loading = false,
  disabled,
  type,
  children,
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size, block }), className);
  if (asChild) {
    return (
      <Slot className={classes} {...props}>
        {children}
      </Slot>
    );
  }
  return (
    <button
      type={type ?? 'button'}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <Spinner size="sm" label={null} className="text-current" />}
      {children}
    </button>
  );
}
