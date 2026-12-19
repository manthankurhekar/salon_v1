import { formatIndianPhone, type Page as PageOf, type SalonCustomerDTO } from '@salonos/shared';
import { useId, useState } from 'react';
import { Field, Input, Spinner } from '@/components/ui';
import { useApiQuery } from '@/lib/useApi';
import { bizKeys } from './queries';
import { useDebounced } from './useDebounced';

export interface CustomerValue {
  name: string;
  /** what was typed, without +91 */
  phone: string;
}

export interface CustomerSearchProps {
  salonId: string;
  value: CustomerValue;
  onChange: (v: CustomerValue) => void;
  errors?: { name?: string; phone?: string };
}

/** "10 digits after +91" for the phone box. */
function localDigits(e164: string | null): string {
  if (!e164) return '';
  const m = /^\+91(\d{10})$/.exec(e164);
  return m ? m[1]! : e164;
}

/**
 * Customer name + phone. While typing a name (or number), matching clients of this salon are listed;
 * tapping one fills both boxes. Anyone new is simply typed in.
 */
export function CustomerSearch({ salonId, value, onChange, errors }: CustomerSearchProps) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const term = useDebounced(value.name.trim(), 250);
  const search = useApiQuery<PageOf<SalonCustomerDTO>>(bizKeys.customers(salonId, `pick:${term}`), `/biz/salons/${salonId}/customers`, {
    query: { q: term, limit: 5 },
    enabled: Boolean(salonId) && open && term.length >= 2,
    staleTime: 30_000,
  });
  const matches = (search.data?.items ?? []).filter(
    (c) => !(c.name === value.name.trim() && localDigits(c.phone) === value.phone.replace(/\s/g, '')),
  );
  const showList = open && term.length >= 2 && (search.isFetching || matches.length > 0);

  return (
    <div className="space-y-4">
      <div className="relative">
        <Field label="Customer name" error={errors?.name} hint="Type to find a past client, or enter a new name">
          <Input
            value={value.name}
            onChange={(e) => {
              onChange({ ...value, name: e.target.value });
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => window.setTimeout(() => setOpen(false), 150)}
            role="combobox"
            aria-expanded={showList}
            aria-controls={listId}
            aria-autocomplete="list"
            autoComplete="off"
            maxLength={80}
            placeholder="Name"
          />
        </Field>
        {showList && (
          <ul
            id={listId}
            role="listbox"
            aria-label="Past clients"
            className="absolute inset-x-0 top-[5rem] z-40 overflow-hidden rounded-2xl border border-line bg-white shadow-[0_8px_24px_rgba(43,42,40,0.12)]"
          >
            {search.isFetching && matches.length === 0 ? (
              <li role="presentation" className="flex items-center gap-2 px-4 py-3 text-sm text-muted">
                <Spinner size="sm" label={null} /> Searching…
              </li>
            ) : (
              matches.map((c) => (
                <li key={c.id} role="presentation">
                  <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    // mousedown runs before the input's blur, so the tap is not lost
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onChange({ name: c.name, phone: localDigits(c.phone) });
                      setOpen(false);
                    }}
                    className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-bg"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-semibold text-ink">{c.name}</span>
                      <span className="block text-[13px] text-muted">
                        {c.phone ? formatIndianPhone(c.phone) : 'No phone'} · {c.visits} visit{c.visits === 1 ? '' : 's'}
                      </span>
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        )}
      </div>
      <Field label="Phone number" error={errors?.phone} hint="Optional">
        <Input
          prefix="+91"
          value={value.phone}
          onChange={(e) => onChange({ ...value, phone: e.target.value.replace(/[^\d\s]/g, '') })}
          inputMode="numeric"
          autoComplete="off"
          maxLength={12}
          placeholder="98765 43210"
        />
      </Field>
    </div>
  );
}
