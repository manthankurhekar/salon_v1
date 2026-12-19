import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import { cn } from '@/lib/cn';
import type { NavItem } from './nav';

/** The SalonOS "S" mark (same drawing as the app icon). */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn('size-8 shrink-0', className)}>
      <rect width="64" height="64" rx="14" fill="#2B2A28" />
      <path
        d="M39.79 20.26A9 7.83 0 1 0 32 32a9 7.83 0 1 1-7.79 11.74"
        fill="none"
        stroke="#EFE6DA"
        strokeWidth="4.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Brand({ suffix }: { suffix?: string }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <BrandMark />
      <span className="text-[17px] font-bold tracking-tight text-ink">
        SalonOS
        {suffix && <span className="ml-1.5 font-medium text-muted">{suffix}</span>}
      </span>
    </span>
  );
}

/** Phone-only, text-only bottom tabs. Active tab = bold charcoal. Hidden on >= 768px. */
export function BottomTabBar({ items }: { items: NavItem[] }) {
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white pb-safe md:hidden">
      <ul className="mx-auto flex h-16 max-w-xl">
        {items.map((item) => (
          <li key={item.to} className="flex min-w-0 flex-1">
            <NavLink
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex flex-1 items-center justify-center px-1 text-sm transition-colors',
                  isActive ? 'font-bold text-ink' : 'font-medium text-muted hover:text-ink',
                )
              }
            >
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Left sidebar for >= 768px. */
export function Sidebar({ items, header, footer }: { items: NavItem[]; header?: ReactNode; footer?: ReactNode }) {
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-line bg-white md:flex">
      <div className="flex h-18 shrink-0 items-center px-5">{header}</div>
      <nav aria-label="Main" className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        <ul className="flex flex-col gap-1">
          {items.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex h-11 items-center rounded-xl px-3 text-[15px] transition-colors',
                    isActive ? 'bg-beige font-semibold text-ink' : 'font-medium text-muted hover:bg-bg hover:text-ink',
                  )
                }
              >
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      {footer && <div className="shrink-0 border-t border-line p-3">{footer}</div>}
    </aside>
  );
}
