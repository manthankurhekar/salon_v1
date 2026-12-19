import { useLocation, useNavigate, type To } from 'react-router';
import { cn } from '@/lib/cn';

export interface BackButtonProps {
  /** Go here instead of going back in history. */
  to?: To;
  /** Where to go when there is no history to go back to (opened from a link). Default: "/" or "/biz". */
  fallback?: string;
  /** Run this instead of navigating (e.g. previous booking step). */
  onClick?: () => void;
  label?: string;
  className?: string;
}

/** White "Back" pill with a border. */
export function BackButton({ to, fallback, onClick, label = 'Back', className }: BackButtonProps) {
  const navigate = useNavigate();
  const location = useLocation();

  const handleClick = () => {
    if (onClick) {
      onClick();
      return;
    }
    if (to !== undefined) {
      void navigate(to);
      return;
    }
    // location.key is "default" on the first page of this tab: there is nothing to go back to.
    // After a `replace` navigation (e.g. a filter saved in the URL) the key changes, but the router's
    // history index stays 0 on the first page, so check that too.
    const historyIdx = (window.history.state as { idx?: number } | null)?.idx;
    if (location.key === 'default' || historyIdx === 0) {
      const home = location.pathname.startsWith('/biz') ? '/biz' : '/';
      void navigate(fallback ?? home, { replace: true });
      return;
    }
    void navigate(-1);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={cn(
        'inline-flex h-11 shrink-0 items-center justify-center rounded-full border border-line bg-white px-5',
        'text-[15px] font-semibold text-ink transition-colors hover:bg-bg active:bg-beige/50',
        className,
      )}
    >
      {label}
    </button>
  );
}
