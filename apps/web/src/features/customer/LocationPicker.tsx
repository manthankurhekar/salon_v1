import type { AreaDTO } from '@salonos/shared';
import { Check, ChevronDown, LocateFixed } from 'lucide-react';
import { useMemo, useState } from 'react';
import { BottomSheet, Button, ErrorState, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { getBrowserPosition, locationFromArea, nearestArea, useCustomerLocation } from './location';
import { useAreas } from './queries';

/** "Your location / Bandra West, Mumbai ▾" — opens a sheet to use the browser location or pick an area. */
export function LocationPicker({ className }: { className?: string }) {
  const [loc, setLoc] = useCustomerLocation();
  const [open, setOpen] = useState(false);
  const areas = useAreas();
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const byCity = useMemo(() => {
    const groups = new Map<string, AreaDTO[]>();
    for (const a of areas.data ?? []) {
      const list = groups.get(a.city) ?? [];
      list.push(a);
      groups.set(a.city, list);
    }
    // the customer's current city first
    return [...groups.entries()].sort(([a], [b]) => (a === loc.city ? -1 : b === loc.city ? 1 : a.localeCompare(b)));
  }, [areas.data, loc.city]);

  const useMyLocation = async () => {
    setGpsError(null);
    setLocating(true);
    try {
      const pos = await getBrowserPosition();
      const list = areas.data ?? (await areas.refetch()).data ?? [];
      const area = nearestArea(list, pos.lat, pos.lng);
      if (!area) throw new Error("We couldn't match your location to an area. Please pick one from the list.");
      // keep the real position for distances, but show the nearest area's name
      setLoc({ ...locationFromArea(area, 'gps'), lat: pos.lat, lng: pos.lng });
      setOpen(false);
    } catch (err) {
      setGpsError(err instanceof Error ? err.message : 'Could not get your location.');
    } finally {
      setLocating(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn('-mx-1 flex min-h-11 min-w-0 flex-col items-start rounded-xl px-1 text-left', className)}
        aria-label={`Your location: ${loc.name}, ${loc.city}. Change`}
      >
        <span className="text-[13px] text-muted">Your location</span>
        <span className="flex max-w-full items-center gap-1 text-lg leading-tight font-bold text-ink">
          <span className="truncate">
            {loc.name}, {loc.city}
          </span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.5} />
        </span>
      </button>

      <BottomSheet open={open} onOpenChange={setOpen} title="Choose your area" description="We show salons near this place.">
        <Button variant="outline" block size="md" onClick={() => void useMyLocation()} loading={locating} className="mb-2">
          {!locating && <LocateFixed aria-hidden="true" />}
          Use my current location
        </Button>
        {gpsError && (
          <p role="alert" className="mb-2 text-[13px] font-medium text-danger">
            {gpsError}
          </p>
        )}

        {areas.isPending ? (
          <div className="mt-4 flex flex-col gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        ) : areas.isError ? (
          <ErrorState className="mt-4" error={areas.error} onRetry={() => void areas.refetch()} retrying={areas.isFetching} />
        ) : (
          byCity.map(([city, list]) => (
            <section key={city} className="mt-4">
              <h3 className="mb-1 text-sm font-semibold text-muted">{city}</h3>
              <ul className="divide-y divide-line">
                {list.map((a) => {
                  const selected = loc.source !== 'gps' && (loc.areaId === a.id || (loc.areaId === null && loc.name === a.name));
                  return (
                    <li key={a.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setLoc(locationFromArea(a, 'picked'));
                          setOpen(false);
                        }}
                        className="flex min-h-12 w-full items-center justify-between gap-3 text-left text-[15px] text-ink"
                        aria-current={selected || undefined}
                      >
                        <span className={selected ? 'font-semibold' : undefined}>{a.name}</span>
                        {selected && <Check aria-hidden="true" className="size-4.5" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </BottomSheet>
    </>
  );
}
