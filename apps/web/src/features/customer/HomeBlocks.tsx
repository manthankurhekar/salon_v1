import { SERVICE_CATEGORIES, type PromotionDTO, type ServiceCategory } from '@salonos/shared';
import { Link } from 'react-router';
import { Chip } from '@/components/ui';
import { cn } from '@/lib/cn';

/** The 6 category buttons on Home (3 × 2 grid). Each opens the search filtered to that category. */
export function CategoryGrid({ className }: { className?: string }) {
  return (
    <nav aria-label="Categories" className={cn('grid grid-cols-3 gap-2.5 md:grid-cols-6', className)}>
      {SERVICE_CATEGORIES.map((c) => (
        <Chip key={c} asChild shape="rounded" className="text-[15px] font-medium">
          <Link to={`/search?category=${encodeURIComponent(c)}`}>{c}</Link>
        </Chip>
      ))}
    </nav>
  );
}

/** Pills to filter search results by category ("All" + the 6). */
export function CategoryFilter({
  value,
  onChange,
  className,
}: {
  value: ServiceCategory | null;
  onChange: (value: ServiceCategory | null) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label="Filter by category" className={cn('no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 md:mx-0 md:flex-wrap md:px-0', className)}>
      <Chip selected={value === null} onClick={() => onChange(null)} className="shrink-0">
        All
      </Chip>
      {SERVICE_CATEGORIES.map((c) => (
        <Chip key={c} selected={value === c} onClick={() => onChange(value === c ? null : c)} className="shrink-0">
          {c}
        </Chip>
      ))}
    </div>
  );
}

/** Charcoal offer card ("Special offer / 20% off your first booking / Use code FIRST20 at checkout"). */
export function OfferBanner({ promo, className }: { promo: PromotionDTO; className?: string }) {
  return (
    <section aria-label={promo.label} className={cn('rounded-2xl bg-ink px-5 py-4 text-white', className)}>
      <p className="text-[13px] text-white/80">{promo.label}</p>
      <p className="mt-0.5 text-xl leading-snug font-bold">{promo.title}</p>
      {promo.subtitle && <p className="mt-1 text-[15px] text-white/90">{promo.subtitle}</p>}
    </section>
  );
}
