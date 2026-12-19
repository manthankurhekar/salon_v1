import type { AreaDTO } from '@salonos/shared';
import { Check, LocateFixed, MapPin } from 'lucide-react';
import { useState } from 'react';
import { Button, Chip, ErrorState, Skeleton } from '@/components/ui';
import { groupAreasByCity, nearestArea, stateOfCity } from './location';
import { useAreas } from './queries';

export interface PickedLocation {
  lat: number;
  lng: number;
  /** area name for the address (nearest area when the browser location was used) */
  area: string;
  city: string;
  state: string;
  /** 'device' = browser location, 'area' = picked from the list */
  source: 'device' | 'area';
}

export interface AreaPickerProps {
  value: PickedLocation | null;
  onChange: (value: PickedLocation) => void;
  /** shown under the picker when a location is required but missing */
  error?: string;
}

function areaToPick(a: AreaDTO): PickedLocation {
  return { lat: a.lat, lng: a.lng, area: a.name, city: a.city, state: stateOfCity(a.city), source: 'area' };
}

/**
 * Salon location without a paid maps service: "Use my current location" (browser GPS, then the nearest known
 * area fills the address), or tap an area from the list.
 */
export function AreaPicker({ value, onChange, error }: AreaPickerProps) {
  const areas = useAreas();
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const useDevice = () => {
    setGeoError(null);
    if (!('geolocation' in navigator)) {
      setGeoError('This browser cannot share your location. Pick your area below.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const point = { lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)) };
        const near = nearestArea(point, areas.data ?? []);
        onChange({
          ...point,
          area: near && near.km <= 15 ? near.area.name : '',
          city: near && near.km <= 50 ? near.area.city : '',
          state: near && near.km <= 50 ? stateOfCity(near.area.city) : '',
          source: 'device',
        });
      },
      (err) => {
        setLocating(false);
        setGeoError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was blocked. Pick your area below instead.'
            : 'Could not get your location. Pick your area below.',
        );
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button type="button" variant="outline" block onClick={useDevice} loading={locating}>
          {!locating && <LocateFixed aria-hidden="true" />} Use my current location
        </Button>
        <p className="mt-1.5 text-[13px] text-muted">Best when you are at the salon. Works on https or this computer only.</p>
        {geoError && (
          <p role="alert" className="mt-1.5 text-[13px] font-medium text-danger">
            {geoError}
          </p>
        )}
      </div>

      {value && (
        <div className="flex items-start gap-3 rounded-2xl bg-confirmed-bg px-4 py-3 text-confirmed-fg" aria-live="polite">
          <Check className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 text-sm">
            <p className="font-semibold">
              {value.source === 'device' ? 'Using your current location' : `Pinned to ${value.area}, ${value.city}`}
            </p>
            <p className="tabular-nums">
              {value.lat.toFixed(4)}, {value.lng.toFixed(4)}
              {value.source === 'device' && value.area ? ` · near ${value.area}` : ''}
            </p>
          </div>
        </div>
      )}

      <div>
        <p className="mb-2 flex items-center gap-1.5 text-sm font-medium text-muted">
          <MapPin className="size-4" aria-hidden="true" /> Or pick your area
        </p>
        {areas.isPending ? (
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-11 w-28 rounded-full" />
            ))}
          </div>
        ) : areas.isError ? (
          <ErrorState title="Couldn't load areas" error={areas.error} onRetry={() => void areas.refetch()} retrying={areas.isFetching} />
        ) : (
          <div className="flex flex-col gap-3">
            {groupAreasByCity(areas.data).map((group) => (
              <div key={group.city} role="group" aria-label={group.city}>
                <p className="mb-1.5 text-[13px] font-semibold tracking-wide text-subtle uppercase">{group.city}</p>
                <div className="flex flex-wrap gap-2">
                  {group.areas.map((a) => {
                    const on = value?.source === 'area' && value.area === a.name && value.city === a.city;
                    return (
                      <Chip key={a.id} selected={on} onClick={() => onChange(areaToPick(a))}>
                        {a.name}
                      </Chip>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="text-[13px] font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
