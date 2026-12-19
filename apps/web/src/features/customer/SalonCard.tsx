import { formatINR, type SalonCard as SalonCardDTO } from '@salonos/shared';
import { Scissors } from 'lucide-react';
import { Link } from 'react-router';
import { Card, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';

/** "4.8 rating" or "New" when nobody has rated it yet. */
export function ratingText(ratingAvg: number, ratingCount: number): string {
  return ratingCount > 0 ? `${ratingAvg.toFixed(1)} rating` : 'New';
}

/** "1.2 km" (null when we don't know where the customer is). */
export function distanceText(km: number | null | undefined): string | null {
  if (km == null || !Number.isFinite(km)) return null;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

/** Beige box with the salon photo, or a small scissors mark when there is no photo. */
export function SalonPhoto({ src, className, iconClassName }: { src?: string | null; className?: string; iconClassName?: string }) {
  return (
    <div className={cn('flex items-center justify-center overflow-hidden bg-beige text-muted/70', className)}>
      {src ? (
        <img src={src} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <Scissors aria-hidden="true" className={cn('size-6', iconClassName)} strokeWidth={1.5} />
      )}
    </div>
  );
}

function FeaturedLabel({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center rounded-full bg-ink px-2.5 text-xs font-semibold text-white shadow-sm',
        className,
      )}
    >
      Featured
    </span>
  );
}

/** Grid card for "Popular nearby": big photo, name, "4.8 rating · 1.2 km", "From ₹299". */
export function SalonTile({ salon, showFeatured = true }: { salon: SalonCardDTO; showFeatured?: boolean }) {
  const meta = [ratingText(salon.ratingAvg, salon.ratingCount), distanceText(salon.distanceKm)].filter(Boolean).join(' · ');
  return (
    <Card asChild interactive padding="none" className="overflow-hidden">
      <Link to={`/salons/${salon.slug}`} className="flex h-full flex-col p-2.5">
        <div className="relative">
          <SalonPhoto src={salon.photoUrl} className="aspect-[4/3] w-full rounded-xl" />
          {showFeatured && salon.featured && <FeaturedLabel className="absolute top-2 left-2" />}
        </div>
        <div className="px-1 pt-3 pb-1">
          <h3 className="truncate text-base leading-tight font-semibold text-ink">{salon.name}</h3>
          <p className="mt-1 truncate text-sm text-muted">{meta}</p>
          {salon.priceFromPaise != null && (
            <p className="mt-0.5 text-sm text-ink">From {formatINR(salon.priceFromPaise)}</p>
          )}
        </div>
      </Link>
    </Card>
  );
}

/** List row for "Recommended", search results and favourites. */
export function SalonRow({ salon, className }: { salon: SalonCardDTO; className?: string }) {
  const meta = [
    ratingText(salon.ratingAvg, salon.ratingCount),
    salon.categories[0] ?? null,
    distanceText(salon.distanceKm),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Card asChild interactive padding="none" className={className}>
      <Link to={`/salons/${salon.slug}`} className="flex items-center gap-4 p-2.5 pr-4">
        <SalonPhoto src={salon.photoUrl} className="size-[60px] shrink-0 rounded-xl" iconClassName="size-5" />
        <div className="min-w-0 flex-1 py-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-base leading-tight font-semibold text-ink">{salon.name}</h3>
            {salon.featured && (
              <span className="shrink-0 rounded-full bg-beige px-2 py-0.5 text-[11px] font-semibold text-ink">Featured</span>
            )}
          </div>
          <p className="mt-1 truncate text-sm text-muted">{meta}</p>
          <p className="mt-0.5 truncate text-sm text-muted">
            {salon.area}
            {salon.priceFromPaise != null && (
              <>
                {' · '}
                <span className="text-ink">From {formatINR(salon.priceFromPaise)}</span>
              </>
            )}
          </p>
        </div>
      </Link>
    </Card>
  );
}

export function SalonTileSkeleton() {
  return (
    <div className="rounded-2xl border border-line bg-card p-2.5">
      <Skeleton className="aspect-[4/3] w-full rounded-xl" />
      <div className="px-1 pt-3 pb-1">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="mt-2 h-3.5 w-1/2" />
        <Skeleton className="mt-1.5 h-3.5 w-1/3" />
      </div>
    </div>
  );
}

export function SalonRowSkeleton() {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-line bg-card p-2.5">
      <Skeleton className="size-[60px] shrink-0 rounded-xl" />
      <div className="flex-1">
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="mt-2 h-3.5 w-2/3" />
      </div>
    </div>
  );
}
