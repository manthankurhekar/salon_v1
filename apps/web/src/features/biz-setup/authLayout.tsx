import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { BackButton, Page } from '@/components/ui';
import { Brand } from '@/layouts/ShellNav';
import { cn } from '@/lib/cn';

export interface AuthLayoutProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Back pill: a path, an action, or nothing. */
  back?: string | (() => void);
  /** Segments above the title, e.g. { current: 2, total: 2 }. */
  step?: { current: number; total: number };
  children: ReactNode;
  /** Links under the card ("New here? Create an account"). */
  footer?: ReactNode;
}

/**
 * Frame for the business login / sign-up / reset / change-password screens (no tab bar).
 * Phones: the form sits on the cream page. Wide screens: a white card in the middle of the page.
 */
export function AuthLayout({ title, subtitle, back, step, children, footer }: AuthLayoutProps) {
  return (
    <div className="min-h-dvh bg-bg">
      <Page width="narrow" className="flex min-h-dvh flex-col md:justify-center md:py-10">
        <div className="mb-6 flex items-center md:mb-8 md:justify-center">
          <Link to="/biz/login" aria-label="SalonOS for business" className="-m-1 inline-flex min-h-11 items-center p-1">
            <Brand suffix="Business" />
          </Link>
        </div>
        <div className="md:rounded-3xl md:border md:border-line md:bg-card md:p-8 md:shadow-[0_8px_32px_rgba(43,42,40,0.06)]">
          {(back || step) && (
            <div className="mb-4 flex items-center gap-3">
              {back && (typeof back === 'string' ? <BackButton to={back} /> : <BackButton onClick={back} />)}
              {step && <StepBar current={step.current} total={step.total} className="flex-1" />}
            </div>
          )}
          <h1 className="text-2xl leading-tight font-bold tracking-tight text-ink">{title}</h1>
          {subtitle && <p className="mt-1.5 text-[15px] text-muted">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
        {footer && <div className="mt-6 flex flex-col items-center gap-1 text-center text-[15px] text-muted">{footer}</div>}
      </Page>
    </div>
  );
}

/** Thin progress segments with "Step 1 of 2" (like the booking screens). */
export function StepBar({ current, total, className }: { current: number; total: number; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="flex gap-1.5" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={cn('h-1 flex-1 rounded-full', i < current ? 'bg-ink' : 'bg-line')} />
        ))}
      </div>
      <p className="mt-1.5 text-[13px] text-muted">
        Step {current} of {total}
      </p>
    </div>
  );
}

/** Small "Dev code: 123456" hint (only in development, when the API sends the code back). */
export function DevCodeHint({ code }: { code?: string }) {
  if (!code) return null;
  return (
    <p className="mt-3 inline-flex rounded-full bg-beige px-3 py-1 text-[13px] text-muted">
      Dev code: <span className="ml-1 font-mono font-semibold text-ink">{code}</span>
    </p>
  );
}

/** Text link styled for the auth screens, with a 44px touch area. */
export function AuthLink({ to, children, className }: { to: string; children: ReactNode; className?: string }) {
  return (
    <Link
      to={to}
      className={cn('inline-flex min-h-11 items-center px-1 font-semibold text-ink underline underline-offset-4 hover:text-ink/80', className)}
    >
      {children}
    </Link>
  );
}
