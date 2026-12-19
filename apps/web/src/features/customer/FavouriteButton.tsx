import { Heart } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import { useCustomerAuth } from '@/auth';
import { toast } from '@/components/ui';
import { getErrorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useMe, useToggleFavourite } from './queries';

/** Heart to save a salon. Not logged in → /login?next=<this page>. */
export function FavouriteButton({ salonId, salonName, className }: { salonId: string; salonName: string; className?: string }) {
  const { status } = useCustomerAuth();
  const me = useMe();
  const toggle = useToggleFavourite();
  const navigate = useNavigate();
  const location = useLocation();
  const saved = me.data?.favouriteSalonIds.includes(salonId) ?? false;

  const onClick = () => {
    if (status !== 'authed') {
      void navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    }
    if (!me.data) return;
    const save = !saved;
    toggle.mutate(
      { salonId, save },
      {
        onSuccess: () => toast.success(save ? 'Saved to favourites' : 'Removed from favourites'),
        onError: (err) => toast.error(getErrorMessage(err)),
      },
    );
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${salonName} from favourites` : `Save ${salonName} to favourites`}
      disabled={status === 'authed' && me.isPending}
      className={cn(
        'inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-line bg-white text-ink transition-colors hover:bg-bg disabled:opacity-60',
        className,
      )}
    >
      <Heart aria-hidden="true" className={cn('size-5', saved && 'fill-ink')} strokeWidth={2} />
    </button>
  );
}
