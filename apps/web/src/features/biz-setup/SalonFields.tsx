import type { Address, ServiceCategory } from '@salonos/shared';
import { Field, Input, Textarea } from '@/components/ui';
import { CategoryChips } from './controls';

export interface DetailsValues {
  name: string;
  phone: string;
  description: string;
  categories: ServiceCategory[];
}

export interface DetailsFieldsProps {
  value: DetailsValues;
  onChange: (value: DetailsValues) => void;
  errors?: Partial<Record<keyof DetailsValues, string>>;
  disabled?: boolean;
}

/** Salon name, phone, description and categories (wizard step 1 and Settings → Profile). */
export function DetailsFields({ value, onChange, errors = {}, disabled }: DetailsFieldsProps) {
  const set = <K extends keyof DetailsValues>(k: K, v: DetailsValues[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="flex flex-col gap-4">
      <Field label="Salon name" required error={errors.name}>
        <Input
          value={value.name}
          onChange={(e) => set('name', e.target.value)}
          maxLength={80}
          autoComplete="organization"
          placeholder="e.g. Luxe & Co. Studio"
          disabled={disabled}
        />
      </Field>
      <Field label="Salon phone" required error={errors.phone} hint="Customers see this number and can call it.">
        <Input
          type="tel"
          inputMode="tel"
          value={value.phone}
          onChange={(e) => set('phone', e.target.value)}
          maxLength={20}
          placeholder="e.g. 98765 43210 or 022 2600 0000"
          disabled={disabled}
        />
      </Field>
      <Field label="About your salon" error={errors.description} hint="One or two lines. Shown on your salon page.">
        <Textarea
          value={value.description}
          onChange={(e) => set('description', e.target.value)}
          maxLength={1000}
          placeholder="e.g. A calm studio for cuts, grooming and skin care."
          disabled={disabled}
        />
      </Field>
      <div className="flex flex-col gap-1.5">
        <p id="categories-label" className="text-sm font-medium text-muted">
          What do you offer?
        </p>
        <CategoryChips aria-label="What do you offer?" value={value.categories} onChange={(c) => set('categories', c)} />
        {errors.categories ? (
          <p className="text-[13px] font-medium text-danger">{errors.categories}</p>
        ) : (
          <p className="text-[13px] text-muted">Pick all that apply. This helps customers find you in search.</p>
        )}
      </div>
    </div>
  );
}

export type AddressValues = Address;

export const EMPTY_ADDRESS: AddressValues = { line1: '', area: '', city: '', state: '', pincode: '' };

export interface AddressFieldsProps {
  value: AddressValues;
  onChange: (value: AddressValues) => void;
  errors?: Partial<Record<keyof AddressValues, string>>;
  disabled?: boolean;
}

/** Street, area, city, state, pincode. */
export function AddressFields({ value, onChange, errors = {}, disabled }: AddressFieldsProps) {
  const set = (k: keyof AddressValues, v: string) => onChange({ ...value, [k]: v });
  return (
    <div className="grid grid-cols-2 gap-4">
      <Field label="Shop number and street" required error={errors.line1} className="col-span-2">
        <Input
          value={value.line1}
          onChange={(e) => set('line1', e.target.value)}
          maxLength={200}
          autoComplete="address-line1"
          placeholder="e.g. Shop 4, Hill Road"
          disabled={disabled}
        />
      </Field>
      <Field label="Area" required error={errors.area} className="col-span-2 md:col-span-1">
        <Input value={value.area} onChange={(e) => set('area', e.target.value)} maxLength={80} placeholder="e.g. Bandra West" disabled={disabled} />
      </Field>
      <Field label="City" required error={errors.city} className="col-span-2 md:col-span-1">
        <Input
          value={value.city}
          onChange={(e) => set('city', e.target.value)}
          maxLength={80}
          autoComplete="address-level2"
          placeholder="e.g. Mumbai"
          disabled={disabled}
        />
      </Field>
      <Field label="State" required error={errors.state} className="col-span-1">
        <Input
          value={value.state}
          onChange={(e) => set('state', e.target.value)}
          maxLength={80}
          autoComplete="address-level1"
          placeholder="Maharashtra"
          disabled={disabled}
        />
      </Field>
      <Field label="Pincode" required error={errors.pincode} className="col-span-1">
        <Input
          value={value.pincode}
          onChange={(e) => set('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode="numeric"
          autoComplete="postal-code"
          placeholder="400050"
          disabled={disabled}
        />
      </Field>
    </div>
  );
}

/** Quick checks before sending (the API checks again). Returns field → message. */
export function validateDetails(v: DetailsValues): Partial<Record<keyof DetailsValues, string>> {
  const e: Partial<Record<keyof DetailsValues, string>> = {};
  if (v.name.trim().length < 2) e.name = 'Enter your salon name (at least 2 letters)';
  const digits = v.phone.replace(/\D/g, '');
  if (digits.length < 10) e.phone = 'Enter a phone number with at least 10 digits';
  return e;
}

export function validateAddress(v: AddressValues): Partial<Record<keyof AddressValues, string>> {
  const e: Partial<Record<keyof AddressValues, string>> = {};
  if (!v.line1.trim()) e.line1 = 'Enter the shop number and street';
  if (!v.area.trim()) e.area = 'Enter the area';
  if (!v.city.trim()) e.city = 'Enter the city';
  if (!v.state.trim()) e.state = 'Enter the state';
  if (!/^[1-9]\d{5}$/.test(v.pincode)) e.pincode = 'Enter the 6-digit pincode';
  return e;
}
