import { Heart } from 'lucide-react';
import { Link } from 'react-router';
import { Button, EmptyState, ErrorState, Page, PageHeader } from '@/components/ui';
import { SalonRow, SalonRowSkeleton, useFavourites } from '@/features/customer';

/** Saved salons, newest first. */
export default function FavouritesPage() {
  const favourites = useFavourites();

  return (
    <Page>
      <PageHeader title="Favourites" back={false} />
      {favourites.isPending ? (
        <div role="status" aria-label="Loading favourites" className="grid gap-3 md:grid-cols-2">
          <SalonRowSkeleton />
          <SalonRowSkeleton />
          <SalonRowSkeleton />
        </div>
      ) : favourites.isError ? (
        <ErrorState error={favourites.error} onRetry={() => void favourites.refetch()} retrying={favourites.isFetching} />
      ) : favourites.data.length === 0 ? (
        <EmptyState
          icon={<Heart />}
          title="No saved salons yet"
          text="Tap the heart on a salon to save it here."
          action={
            <Button asChild size="md">
              <Link to="/">Find a salon</Link>
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {favourites.data.map((s) => (
            <li key={s.id}>
              <SalonRow salon={s} />
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
