import { SERVICE_CATEGORIES, type Page as PageOf, type SalonCard, type ServiceCategory } from '@salonos/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Search, SearchX } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Button, EmptyState, ErrorState, Page, PageHeader, PillTabs } from '@/components/ui';
import { CategoryFilter, customerKeys, SalonRow, SalonRowSkeleton, useCustomerLocation } from '@/features/customer';
import { api, type ApiError } from '@/lib/api';

type Sort = 'distance' | 'rating';
const PAGE_SIZE = 20;

function parseCategory(v: string | null): ServiceCategory | null {
  return (SERVICE_CATEGORIES as readonly string[]).includes(v ?? '') ? (v as ServiceCategory) : null;
}

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').trim();
  const category = parseCategory(params.get('category'));
  const sort: Sort = params.get('sort') === 'rating' ? 'rating' : 'distance';
  const [loc] = useCustomerLocation();
  const [text, setText] = useState(q);

  // keep the box in step with the URL (back/forward)
  useEffect(() => setText(q), [q]);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };

  const queryParams = { q: q || undefined, category: category ?? undefined, sort, lat: loc.lat, lng: loc.lng };
  const results = useInfiniteQuery<PageOf<SalonCard>, ApiError>({
    queryKey: customerKeys.search(queryParams),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      api<PageOf<SalonCard>>('/salons', { query: { ...queryParams, limit: PAGE_SIZE, cursor: pageParam as number }, signal }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    update({ q: text.trim() || null });
  };

  const items = results.data?.pages.flatMap((p) => p.items) ?? [];
  const title = q ? `Results for “${q}”` : category ? category : 'Find a salon';

  return (
    <Page className="flex flex-col gap-4">
      <PageHeader title={title} subtitle={`Near ${loc.name}, ${loc.city}`} className="mb-1" />

      <form role="search" onSubmit={onSubmit}>
        <label htmlFor="search-box" className="sr-only">
          Search salons or services
        </label>
        <div className="flex h-13 items-center rounded-[14px] border border-line bg-white focus-within:border-ink focus-within:ring-1 focus-within:ring-ink">
          <input
            id="search-box"
            type="search"
            enterKeyHint="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search salons or services"
            className="h-full min-w-0 flex-1 rounded-[14px] bg-transparent px-4 text-base text-ink outline-none placeholder:text-subtle"
          />
          <button type="submit" aria-label="Search" className="mr-1 inline-flex size-11 items-center justify-center rounded-xl text-muted hover:text-ink">
            <Search aria-hidden="true" className="size-5" />
          </button>
        </div>
      </form>

      <CategoryFilter value={category} onChange={(c) => update({ category: c })} />

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted" aria-live="polite">
          {results.isSuccess ? `${items.length}${results.hasNextPage ? '+' : ''} ${items.length === 1 ? 'salon' : 'salons'}` : ' '}
        </p>
        <PillTabs<Sort>
          aria-label="Sort by"
          size="sm"
          value={sort}
          onChange={(v) => update({ sort: v === 'distance' ? null : v })}
          items={[
            { value: 'distance', label: 'Nearest' },
            { value: 'rating', label: 'Top rated' },
          ]}
        />
      </div>

      {results.isPending ? (
        <div className="grid gap-3 md:grid-cols-2">
          {Array.from({ length: 6 }, (_, i) => (
            <SalonRowSkeleton key={i} />
          ))}
        </div>
      ) : results.isError ? (
        <ErrorState title="Couldn't load salons" error={results.error} onRetry={() => void results.refetch()} retrying={results.isFetching} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<SearchX />}
          title="No salons found"
          text={
            q || category
              ? 'Try a different word or category, or change your area on the Home screen.'
              : 'There are no salons near this area yet. Try another area on the Home screen.'
          }
          action={
            q || category ? (
              <Button variant="outline" size="md" onClick={() => update({ q: null, category: null })}>
                Clear search
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            {items.map((s) => (
              <SalonRow key={s.id} salon={s} />
            ))}
          </div>
          {results.hasNextPage && (
            <Button
              variant="outline"
              size="md"
              className="self-center"
              onClick={() => void results.fetchNextPage()}
              loading={results.isFetchingNextPage}
            >
              Load more
            </Button>
          )}
          {results.isFetchNextPageError && (
            <p role="alert" className="text-center text-sm text-danger">
              Couldn't load more salons. Please try again.
            </p>
          )}
        </>
      )}
    </Page>
  );
}
