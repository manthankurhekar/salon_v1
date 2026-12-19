import type { SalonCard } from '@salonos/shared';
import { Search, Store } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useCustomerAuth } from '@/auth';
import { Avatar, Button, EmptyState, ErrorState, Page, SectionTitle, Skeleton } from '@/components/ui';
import {
  CategoryGrid,
  LocationPicker,
  OfferBanner,
  SalonRow,
  SalonRowSkeleton,
  SalonTile,
  SalonTileSkeleton,
  usePopular,
  usePromotions,
  useRecommended,
  useCustomerLocation,
} from '@/features/customer';

function AccountButton() {
  const { status, user } = useCustomerAuth();
  if (status === 'loading') return <Skeleton className="size-13 rounded-full" />;
  if (status === 'authed' && user) {
    return (
      <Link to="/profile" aria-label="Your profile" className="shrink-0 rounded-full">
        <Avatar name={user.name || 'You'} size="lg" />
      </Link>
    );
  }
  return (
    <Button asChild variant="outline" size="sm" className="rounded-full">
      <Link to="/login?next=%2F">Log in</Link>
    </Button>
  );
}

function SearchBox() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    void navigate(term ? `/search?q=${encodeURIComponent(term)}` : '/search');
  };
  return (
    <form role="search" onSubmit={onSubmit}>
      <label htmlFor="home-search" className="sr-only">
        Search salons or services
      </label>
      <div className="flex h-13 items-center rounded-[14px] border border-line bg-white focus-within:border-ink focus-within:ring-1 focus-within:ring-ink">
        <input
          id="home-search"
          type="search"
          enterKeyHint="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search salons or services"
          className="h-full min-w-0 flex-1 rounded-[14px] bg-transparent px-4 text-base text-ink outline-none placeholder:text-subtle"
        />
        <button type="submit" aria-label="Search" className="mr-1 inline-flex size-11 items-center justify-center rounded-xl text-muted hover:text-ink">
          <Search aria-hidden="true" className="size-5" />
        </button>
      </div>
    </form>
  );
}

function Promotions() {
  const promos = usePromotions();
  if (promos.isPending) return <Skeleton className="h-[98px] w-full rounded-2xl" />;
  // The banner is extra: if it fails or there is no offer today, just leave it out.
  if (promos.isError || promos.data.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      {promos.data.map((p) => (
        <OfferBanner key={p.id} promo={p} />
      ))}
    </div>
  );
}

/** Home shows the top few; "See all" opens the full list. */
const POPULAR_MAX = 6;

function PopularNearby({ query }: { query: ReturnType<typeof usePopular> }) {
  return (
    <section aria-labelledby="popular-heading">
      <SectionTitle title={<span id="popular-heading">Popular nearby</span>} to="/search?sort=rating" />
      {query.isPending ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <SalonTileSkeleton />
          <SalonTileSkeleton />
          <div className="hidden md:block">
            <SalonTileSkeleton />
          </div>
        </div>
      ) : query.isError ? (
        <ErrorState title="Couldn't load salons" error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : query.data.length === 0 ? (
        <EmptyState
          icon={<Store />}
          title="No salons near you yet"
          text="Try another area from the location menu above."
        />
      ) : (
        // phones: swipe sideways, two cards in view; bigger screens: a grid
        <div className="no-scrollbar -mx-5 grid snap-x scroll-px-5 auto-cols-[calc((100%-0.75rem)/2)] grid-flow-col gap-3 overflow-x-auto px-5 pb-1 md:mx-0 md:scroll-px-0 md:grid-flow-row md:grid-cols-3 md:overflow-visible md:px-0">
          {query.data.slice(0, POPULAR_MAX).map((s) => (
            <div key={s.id} className="snap-start">
              <SalonTile salon={s} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Recommended({ query, popular }: { query: ReturnType<typeof useRecommended>; popular: SalonCard[] | undefined }) {
  // When the API has nothing new, it repeats salons from "Popular". Show the new ones first and skip repeats
  // when there are enough others.
  const list = useMemo(() => {
    const data = query.data ?? [];
    const seen = new Set((popular ?? []).slice(0, POPULAR_MAX).map((s) => s.id));
    const fresh = data.filter((s) => !seen.has(s.id));
    return fresh.length > 0 ? fresh : data;
  }, [query.data, popular]);

  return (
    <section aria-labelledby="recommended-heading">
      <SectionTitle title={<span id="recommended-heading">Recommended for you</span>} />
      {query.isPending ? (
        <div className="grid gap-3 md:grid-cols-2">
          <SalonRowSkeleton />
          <SalonRowSkeleton />
        </div>
      ) : query.isError ? (
        <ErrorState title="Couldn't load salons" error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : list.length === 0 ? (
        <EmptyState icon={<Store />} title="Nothing to suggest yet" text="Book a visit and we'll suggest salons you may like." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((s) => (
            <SalonRow key={s.id} salon={s} />
          ))}
        </div>
      )}
    </section>
  );
}

export default function HomePage() {
  const [loc] = useCustomerLocation();
  const popular = usePopular(loc);
  const recommended = useRecommended(loc);

  return (
    <Page className="flex flex-col gap-5">
      <h1 className="sr-only">SalonOS: book a salon near you</h1>
      <div className="flex items-center justify-between gap-3">
        <LocationPicker className="min-w-0" />
        <AccountButton />
      </div>
      <SearchBox />
      <CategoryGrid />
      <Promotions />
      <PopularNearby query={popular} />
      <Recommended query={recommended} popular={popular.data} />
    </Page>
  );
}
