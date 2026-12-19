import {
  formatDateShort,
  formatHHmm12,
  formatINR,
  utcToZoned,
  type ReviewDTO,
  type SalonDetail,
  type ServiceDTO,
  type StylistPublicDTO,
} from '@salonos/shared';
import { MessageSquare, Scissors, Star, Store, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  Avatar,
  BackButton,
  Button,
  Card,
  ConfirmBar,
  EmptyState,
  ErrorState,
  PillTabs,
  Skeleton,
} from '@/components/ui';
import {
  bookUrl,
  distanceText,
  FavouriteButton,
  formatDuration,
  ratingText,
  ServiceList,
  ServiceListSkeleton,
  StylistPicker,
  summarizeServices,
  useCustomerLocation,
  useSalon,
  useSalonReviews,
  useSalonServices,
  useSalonStaff,
  type StylistChoice,
} from '@/features/customer';
import { cn } from '@/lib/cn';

type Tab = 'services' | 'stylists' | 'reviews';

function Hero({ salon }: { salon?: SalonDetail }) {
  const photo = salon?.photos[0] ?? salon?.photoUrl ?? null;
  return (
    <div className="relative h-[214px] overflow-hidden bg-beige md:h-[260px] md:rounded-2xl">
      {photo ? (
        <img src={photo} alt="" className="size-full object-cover" />
      ) : (
        <div className="flex size-full items-center justify-center text-muted/60">
          <Scissors aria-hidden="true" className="size-9" strokeWidth={1.25} />
        </div>
      )}
      <div className="absolute inset-x-0 top-0 flex items-start justify-between p-4">
        <BackButton className="border-transparent shadow-sm" />
        {salon && <FavouriteButton salonId={salon.id} salonName={salon.name} className="border-transparent shadow-sm" />}
      </div>
    </div>
  );
}

function OpenLine({ salon }: { salon: SalonDetail }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <span
        className={cn(
          'inline-flex h-6 items-center rounded-full px-2.5 text-[13px] font-semibold',
          salon.openNow ? 'bg-confirmed-bg text-confirmed-fg' : 'bg-ended-bg text-ended-fg',
        )}
      >
        {salon.openNow ? 'Open now' : 'Closed now'}
      </span>
      <span className="text-[15px] text-muted tabular-nums">
        {salon.todayHours
          ? `${formatHHmm12(salon.todayHours.open)} – ${formatHHmm12(salon.todayHours.close)}`
          : 'Closed today'}
      </span>
    </div>
  );
}

function StylistsTab({ stylists, services }: { stylists: StylistPublicDTO[]; services: ServiceDTO[] }) {
  if (stylists.length === 0) {
    return <EmptyState icon={<Users />} title="No stylists listed yet" text="You can still book with any free stylist." />;
  }
  const names = new Map(services.map((s) => [s.id, s.name]));
  return (
    <Card padding="none" className="divide-y divide-line">
      {stylists.map((st) => (
        <div key={st.id} className="flex items-center gap-3.5 px-4 py-3.5">
          <Avatar name={st.name} initials={st.initials} size="md" />
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-ink">{st.name}</p>
            {st.title && <p className="text-sm text-muted">{st.title}</p>}
            <p className="mt-0.5 text-[13px] text-muted">
              Does: {st.serviceIds.map((id) => names.get(id)).filter(Boolean).join(', ') || 'No services yet'}
            </p>
          </div>
        </div>
      ))}
    </Card>
  );
}

function ReviewsTab({ slug, timezone }: { slug: string; timezone: string }) {
  const reviews = useSalonReviews(slug);
  if (reviews.isPending) {
    return (
      <div className="flex flex-col gap-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-20 w-full rounded-2xl" />
        ))}
      </div>
    );
  }
  if (reviews.isError) {
    return <ErrorState title="Couldn't load reviews" error={reviews.error} onRetry={() => void reviews.refetch()} retrying={reviews.isFetching} />;
  }
  if (reviews.data.length === 0) {
    return <EmptyState icon={<MessageSquare />} title="No reviews yet" text="Be the first to review after your visit." />;
  }
  return (
    <ul className="flex flex-col gap-3">
      {reviews.data.map((r: ReviewDTO) => (
        <li key={r.id}>
          <Card padding="md">
            <div className="flex items-center justify-between gap-3">
              <p className="font-semibold text-ink">{r.authorName}</p>
              <p className="text-[13px] text-muted">{formatDateShort(utcToZoned(r.createdAt, timezone).date)}</p>
            </div>
            <p className="mt-0.5 flex items-center gap-1 text-sm text-ink" aria-label={`${r.rating} out of 5 stars`}>
              {Array.from({ length: 5 }, (_, i) => (
                <Star key={i} aria-hidden="true" className={cn('size-3.5', i < r.rating ? 'fill-ink text-ink' : 'text-line-strong')} />
              ))}
            </p>
            {r.text && <p className="mt-2 text-[15px] text-ink">{r.text}</p>}
          </Card>
        </li>
      ))}
    </ul>
  );
}

function DetailsSkeleton() {
  return (
    <div role="status" aria-label="Loading salon" className="px-5 pt-5 md:px-0">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="mt-3 h-4 w-40" />
      <Skeleton className="mt-2 h-4 w-52" />
      <Skeleton className="mt-3 h-6 w-48 rounded-full" />
      <div className="mt-5 flex gap-2">
        <Skeleton className="h-12 w-28 rounded-full" />
        <Skeleton className="h-12 w-24 rounded-full" />
        <Skeleton className="h-12 w-24 rounded-full" />
      </div>
      <div className="mt-4">
        <ServiceListSkeleton />
      </div>
    </div>
  );
}

export default function SalonDetailsPage() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const [loc] = useCustomerLocation();
  const salon = useSalon(slug, loc);
  const services = useSalonServices(slug);
  const staff = useSalonStaff(slug);
  const [tab, setTab] = useState<Tab>('services');
  const [picked, setPicked] = useState<string[]>([]);
  const [stylist, setStylist] = useState<StylistChoice>('any');

  const summary = summarizeServices(services.data ?? [], picked);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  if (salon.isError) {
    const notFound = salon.error.status === 404;
    return (
      <div className="mx-auto w-full max-w-3xl md:px-8 md:pt-8">
        <Hero />
        <div className="px-5 pt-5 md:px-0">
          {notFound ? (
            <EmptyState
              icon={<Store />}
              title="Salon not found"
              text="This salon may have closed or changed its link."
              action={
                <Button asChild size="md">
                  <Link to="/search">Find another salon</Link>
                </Button>
              }
            />
          ) : (
            <ErrorState title="Couldn't load this salon" error={salon.error} onRetry={() => void salon.refetch()} retrying={salon.isFetching} />
          )}
        </div>
      </div>
    );
  }

  const s = salon.data;
  const addressLine = s ? [s.address.line1, s.address.area].filter(Boolean).join(', ') : '';
  const distance = s ? distanceText(s.distanceKm) : null;

  return (
    <div className="mx-auto w-full max-w-3xl md:px-8 md:pt-8">
      <Hero salon={s} />
      {!s ? (
        <DetailsSkeleton />
      ) : (
        <div className="px-5 pt-5 pb-6 md:px-0">
          <h1 className="text-[28px] leading-tight font-bold tracking-tight text-ink">{s.name}</h1>
          <p className="mt-1.5 text-[15px] text-ink">
            {ratingText(s.ratingAvg, s.ratingCount)}
            {s.ratingCount > 0 && ` · ${s.ratingCount} ${s.ratingCount === 1 ? 'review' : 'reviews'}`}
          </p>
          <p className="text-[15px] text-muted">
            {addressLine}
            {distance && ` · ${distance}`}
          </p>
          <OpenLine salon={s} />

          <PillTabs<Tab>
            className="mt-5"
            aria-label="Salon details"
            value={tab}
            onChange={setTab}
            items={[
              { value: 'services', label: 'Services' },
              { value: 'stylists', label: 'Stylists' },
              { value: 'reviews', label: 'Reviews' },
            ]}
          />

          <div className="mt-4" role="tabpanel" aria-label={tab}>
            {tab === 'services' &&
              (services.isPending ? (
                <ServiceListSkeleton />
              ) : services.isError ? (
                <ErrorState title="Couldn't load services" error={services.error} onRetry={() => void services.refetch()} retrying={services.isFetching} />
              ) : services.data.length === 0 ? (
                <EmptyState icon={<Scissors />} title="No services listed yet" text="Please check back soon." />
              ) : (
                <>
                  <ServiceList services={services.data} selectedIds={picked} onToggle={toggle} />
                  <p className="mt-2 text-[13px] text-muted">Tap the services you want, then book.</p>
                </>
              ))}
            {tab === 'stylists' &&
              (staff.isPending ? (
                <ServiceListSkeleton rows={3} />
              ) : staff.isError ? (
                <ErrorState title="Couldn't load stylists" error={staff.error} onRetry={() => void staff.refetch()} retrying={staff.isFetching} />
              ) : (
                <StylistsTab stylists={staff.data} services={services.data ?? []} />
              ))}
            {tab === 'reviews' && <ReviewsTab slug={slug} timezone={s.timezone} />}
          </div>

          <section className="mt-6" aria-labelledby="choose-stylist">
            <h2 id="choose-stylist" className="mb-2 text-[17px] font-semibold text-ink">
              Choose a stylist
            </h2>
            {staff.isPending ? (
              <div className="flex gap-3">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="size-13 rounded-full" />
                ))}
              </div>
            ) : staff.isError ? (
              <p className="text-sm text-muted">Stylists couldn't load. You can still book with anyone.</p>
            ) : (
              <StylistPicker stylists={staff.data} value={stylist} onChange={setStylist} />
            )}
          </section>
        </div>
      )}

      <ConfirmBar
        summary={picked.length > 0 ? `${picked.length} ${picked.length === 1 ? 'service' : 'services'} · ${formatDuration(summary.totalDurationMin)}` : undefined}
        summaryEnd={picked.length > 0 ? formatINR(summary.subtotalPaise) : undefined}
      >
        <Button
          block
          disabled={!s}
          onClick={() => void navigate(bookUrl(slug, { serviceIds: summary.services.map((x) => x.id), stylistId: stylist === 'any' ? null : stylist }))}
        >
          Book appointment
        </Button>
      </ConfirmBar>
    </div>
  );
}
