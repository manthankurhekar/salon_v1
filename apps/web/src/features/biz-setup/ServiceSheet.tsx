import {
  SERVICE_GENDERS,
  type CreateServiceBody,
  type ServiceCategory,
  type ServiceDTO,
  type ServiceGender,
  type StaffDTO,
  type UpdateServiceBody,
  type UpdateStaffBody,
} from '@salonos/shared';
import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { BottomSheet, Button, Chip, Field, Input, Textarea, toast } from '@/components/ui';
import { api } from '@/lib/api';
import { fieldErrorsOf, formErrorMessage } from './apiErrors';
import { CategoryChips, FormError, Switch } from './controls';
import { DURATION_MAX, DURATION_MIN, durationLabel, paiseToRupeesInput, parseRupees, stepDuration } from './forms';
import { activeStaffDoing, staffServiceUpdates } from './services';

export interface ServiceFormValues {
  name: string;
  category: ServiceCategory | null;
  durationMin: number;
  /** what the owner typed, in rupees */
  price: string;
  gender: ServiceGender;
  description: string;
  active: boolean;
}

export const EMPTY_SERVICE: ServiceFormValues = {
  name: '',
  category: null,
  durationMin: 30,
  price: '',
  gender: 'unisex',
  description: '',
  active: true,
};

/** Common services, so a new salon can add its menu in a few taps. Prices are only a starting point. */
export const SERVICE_TEMPLATES: ReadonlyArray<Omit<ServiceFormValues, 'active' | 'description'>> = [
  { name: 'Haircut', category: 'Haircut', durationMin: 45, price: '400', gender: 'unisex' },
  { name: 'Beard trim', category: 'Beard', durationMin: 20, price: '200', gender: 'men' },
  { name: 'Blow dry', category: 'Hair Styling', durationMin: 30, price: '500', gender: 'unisex' },
  { name: 'Facial', category: 'Facial', durationMin: 60, price: '800', gender: 'unisex' },
  { name: 'Hair spa', category: 'Hair Spa', durationMin: 60, price: '900', gender: 'unisex' },
  { name: 'Manicure', category: 'Grooming', durationMin: 45, price: '500', gender: 'unisex' },
];

export function serviceToForm(s: ServiceDTO): ServiceFormValues {
  return {
    name: s.name,
    category: s.category,
    durationMin: s.durationMin,
    price: paiseToRupeesInput(s.pricePaise),
    gender: s.gender,
    description: s.description ?? '',
    active: s.active,
  };
}

type FieldKey = 'name' | 'category' | 'durationMin' | 'price' | 'description';

/** Checks the form and builds the API body (price in paise). */
export function buildServiceBody(v: ServiceFormValues): { body: CreateServiceBody | null; errors: Partial<Record<FieldKey, string>> } {
  const errors: Partial<Record<FieldKey, string>> = {};
  if (v.name.trim().length < 2) errors.name = 'Enter a name (at least 2 letters)';
  if (!v.category) errors.category = 'Pick a category';
  if (v.durationMin < DURATION_MIN || v.durationMin > DURATION_MAX || v.durationMin % 5 !== 0) {
    errors.durationMin = 'Pick a time between 15 min and 8 hours';
  }
  const pricePaise = parseRupees(v.price);
  if (pricePaise === null) errors.price = 'Enter the price in rupees, e.g. 399';
  if (Object.keys(errors).length || !v.category || pricePaise === null) return { body: null, errors };
  const description = v.description.trim();
  return {
    body: {
      name: v.name.trim(),
      category: v.category,
      durationMin: v.durationMin,
      pricePaise,
      gender: v.gender,
      ...(description ? { description } : {}),
    },
    errors,
  };
}

const GENDER_LABEL: Record<ServiceGender, string> = { unisex: 'Everyone', men: 'Men', women: 'Women' };

export interface ServiceSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  salonId: string;
  /** edit this service; undefined = add a new one */
  service?: ServiceDTO;
  /** prefill for a new service (templates) */
  initial?: Partial<ServiceFormValues>;
  /** The salon's stylists. When some are active, the sheet asks who does this service and updates them. */
  staff?: readonly StaffDTO[];
  onSaved: (service: ServiceDTO, mode: 'created' | 'updated') => void;
}

/** Add / edit a service in a bottom sheet (centred dialog on wide screens). */
export function ServiceSheet({ open, onOpenChange, salonId, service, initial, staff = [], onSaved }: ServiceSheetProps) {
  // The parent gives the sheet a new `key` for each service, so this state starts fresh every time.
  const [values, setValues] = useState<ServiceFormValues>(() => (service ? serviceToForm(service) : { ...EMPTY_SERVICE, ...initial }));
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const activeStaff = staff.filter((s) => s.active);
  // Until the owner taps a stylist, follow the data (the staff list may still be loading when the sheet opens).
  // New service: every active stylist by default, otherwise nobody could be booked for it.
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const doneBy: ReadonlySet<string> = picked ?? new Set(service ? activeStaffDoing(staff, service.id) : activeStaff.map((s) => s.id));
  const set = <K extends keyof ServiceFormValues>(k: K, v: ServiceFormValues[K]) => {
    setValues((p) => ({ ...p, [k]: v }));
    if (k in errors) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const save = async () => {
    setFormError(null);
    const { body, errors: localErrors } = buildServiceBody(values);
    setErrors(localErrors);
    if (!body) return;
    setSaving(true);
    try {
      let saved: ServiceDTO;
      if (service) {
        const patch: UpdateServiceBody = { ...body, description: values.description.trim(), active: values.active };
        saved = await api<ServiceDTO>(`/biz/salons/${salonId}/services/${service.id}`, { method: 'PATCH', body: patch });
      } else {
        saved = await api<ServiceDTO>(`/biz/salons/${salonId}/services`, { method: 'POST', body });
      }
      const failed = await updateStylists(saved.id);
      if (failed.length) {
        toast.warning(`${saved.name} saved, but not updated for ${failed.join(', ')}`, {
          description: 'Set it from their page in Staff.',
        });
      } else {
        toast.success(service ? 'Service saved' : `${saved.name} added`);
      }
      onSaved(saved, service ? 'updated' : 'created');
      onOpenChange(false);
    } catch (err) {
      const fe = fieldErrorsOf(err);
      const mapped: Partial<Record<FieldKey, string>> = {
        name: fe.name,
        category: fe.category,
        durationMin: fe.durationMin,
        price: fe.pricePaise,
        description: fe.description,
      };
      setErrors(mapped);
      if (!Object.values(mapped).some(Boolean)) setFormError(formErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  /** Gives the service to the picked stylists (and takes it from the others). Returns names that failed. */
  const updateStylists = async (serviceId: string): Promise<string[]> => {
    const updates = staffServiceUpdates(staff, serviceId, doneBy);
    const results = await Promise.allSettled(
      updates.map((u) => {
        const body: UpdateStaffBody = { serviceIds: u.serviceIds };
        return api<StaffDTO>(`/biz/salons/${salonId}/staff/${u.staffId}`, { method: 'PATCH', body });
      }),
    );
    return updates.filter((_, i) => results[i]!.status === 'rejected').map((u) => u.name);
  };

  const pricePaise = parseRupees(values.price);

  return (
    <BottomSheet
      open={open}
      onOpenChange={(o) => !saving && onOpenChange(o)}
      title={service ? 'Edit service' : 'Add a service'}
      dismissible={!saving}
      footer={
        <>
          <Button variant="outline" size="md" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button size="md" onClick={() => void save()} loading={saving}>
            {service ? 'Save' : 'Add service'}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-5 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="Service name" required error={errors.name}>
          <Input value={values.name} onChange={(e) => set('name', e.target.value)} maxLength={80} placeholder="e.g. Haircut" />
        </Field>

        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium text-muted">
            Category <span className="text-danger" aria-hidden="true">*</span>
          </p>
          <CategoryChips single aria-label="Category" value={values.category ? [values.category] : []} onChange={(c) => set('category', c[0] ?? null)} />
          {errors.category && <p className="text-[13px] font-medium text-danger">{errors.category}</p>}
        </div>

        <div className="flex flex-col gap-1.5">
          <p id="duration-label" className="text-sm font-medium text-muted">
            How long it takes <span className="text-danger" aria-hidden="true">*</span>
          </p>
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label="15 minutes less"
              onClick={() => set('durationMin', stepDuration(values.durationMin, -1))}
              disabled={values.durationMin <= DURATION_MIN}
            >
              <Minus aria-hidden="true" />
            </Button>
            <output aria-labelledby="duration-label" aria-live="polite" className="min-w-0 flex-1 text-center text-[17px] font-semibold tabular-nums">
              {durationLabel(values.durationMin)}
            </output>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label="15 minutes more"
              onClick={() => set('durationMin', stepDuration(values.durationMin, 1))}
              disabled={values.durationMin >= DURATION_MAX}
            >
              <Plus aria-hidden="true" />
            </Button>
          </div>
          {errors.durationMin ? (
            <p className="text-[13px] font-medium text-danger">{errors.durationMin}</p>
          ) : (
            <p className="text-[13px] text-muted">The calendar holds time in 15-minute slots.</p>
          )}
        </div>

        <Field label="Price" required error={errors.price} hint={pricePaise !== null ? 'Customers see this price.' : undefined}>
          <Input
            value={values.price}
            onChange={(e) => set('price', e.target.value)}
            inputMode="decimal"
            prefix="₹"
            placeholder="399"
            maxLength={10}
          />
        </Field>

        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium text-muted">For</p>
          <div role="group" aria-label="For" className="flex flex-wrap gap-2">
            {SERVICE_GENDERS.map((g) => (
              <Chip key={g} selected={values.gender === g} onClick={() => set('gender', g)}>
                {GENDER_LABEL[g]}
              </Chip>
            ))}
          </div>
        </div>

        <Field label="Short description" error={errors.description} hint="Optional.">
          <Textarea
            value={values.description}
            onChange={(e) => set('description', e.target.value)}
            maxLength={500}
            rows={2}
            placeholder="e.g. Includes wash and blow dry"
          />
        </Field>

        {activeStaff.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <p className="text-sm font-medium text-muted">Who does it</p>
            <div role="group" aria-label="Who does it" className="flex flex-wrap gap-2">
              {activeStaff.map((s) => (
                <Chip
                  key={s.id}
                  selected={doneBy.has(s.id)}
                  onClick={() => {
                    const next = new Set(doneBy);
                    if (next.has(s.id)) next.delete(s.id);
                    else next.add(s.id);
                    setPicked(next);
                  }}
                >
                  {s.name}
                </Chip>
              ))}
            </div>
            <p className={doneBy.size === 0 ? 'text-[13px] font-medium text-pending-fg' : 'text-[13px] text-muted'}>
              {doneBy.size === 0 ? 'Nobody picked, so customers cannot book this service yet.' : 'Customers can book these stylists for it.'}
            </p>
          </div>
        )}

        {service && (
          <Switch
            checked={values.active}
            onChange={(on) => set('active', on)}
            label="Show to customers"
            hint={values.active ? 'Customers can book this service.' : 'Hidden. Old bookings keep it.'}
          />
        )}
        <FormError>{formError}</FormError>
        {/* Enter in a text box submits the form. */}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </BottomSheet>
  );
}
