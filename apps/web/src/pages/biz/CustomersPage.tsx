import { formatIndianPhone, type Page as PageOf, type SalonCustomerDTO } from '@salonos/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Search, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Avatar, Button, Card, EmptyState, ErrorState, Input, Page, PageHeader, Price, Skeleton } from '@/components/ui';
import { useDebounced } from '@/features/biz-ops/useDebounced';
import { visitsLine } from '@/features/biz-ops/logic';
import { bizKeys, useBizContext, useSalonTimezone } from '@/features/biz-ops/queries';
import { api, type ApiError } from '@/lib/api';

const PAGE_SIZE = 30;

/** Salon client list: search by name or phone, newest visit first. */
export default function CustomersPage() {
  const { salonId } = useBizContext();
  const tz = useSalonTimezone(salonId);
  const [text, setText] = useState('');
  const q = useDebounced(text.trim(), 300);

  const list = useInfiniteQuery<PageOf<SalonCustomerDTO>, ApiError>({
    queryKey: bizKeys.customers(salonId, q),
    queryFn: ({ pageParam, signal }) =>
      api<PageOf<SalonCustomerDTO>>(`/biz/salons/${salonId}/customers`, {
        query: { q: q || undefined, limit: PAGE_SIZE, cursor: pageParam as number },
        signal,
      }),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: Boolean(salonId),
    staleTime: 30_000,
  });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <Page width="default">
      <PageHeader title="Customers" back={false} />
      <Input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Search by name or phone"
        aria-label="Search customers"
        prefix={<Search className="size-[18px]" aria-hidden="true" />}
        wrapperClassName="mb-4"
        maxLength={80}
      />

      {list.isPending ? (
        <Card padding="none" role="status" aria-label="Loading customers" className="divide-y divide-line">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3.5">
              <Skeleton className="size-11 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3.5 w-48" />
              </div>
              <Skeleton className="h-4 w-14" />
            </div>
          ))}
        </Card>
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} retrying={list.isFetching} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<UsersRound />}
          title={q ? 'No one matches that search' : 'No customers yet'}
          text={q ? 'Check the spelling, or search by phone number.' : 'Everyone who books or walks in shows up here.'}
        />
      ) : (
        <>
          <Card padding="none" className={list.isFetching && !list.isFetchingNextPage ? 'divide-y divide-line opacity-70' : 'divide-y divide-line'}>
            {items.map((c) => (
              <Link
                key={c.id}
                to={`/biz/customers/${c.id}`}
                className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-bg active:bg-beige/40"
              >
                <Avatar name={c.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold text-ink">{c.name}</p>
                  <p className="truncate text-sm text-muted">
                    {c.phone ? `${formatIndianPhone(c.phone)} · ` : ''}
                    {visitsLine(c, tz)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <Price paise={c.totalSpentPaise} className="text-[15px] font-semibold text-ink" />
                  <p className="text-xs text-muted">spent</p>
                </div>
              </Link>
            ))}
          </Card>
          {list.hasNextPage && (
            <Button
              variant="outline"
              size="md"
              block
              className="mt-4"
              loading={list.isFetchingNextPage}
              onClick={() => void list.fetchNextPage()}
            >
              Show more
            </Button>
          )}
        </>
      )}
    </Page>
  );
}
