import type { ServiceDTO } from '@salonos/shared';
import { Button, Chip, Field, Input } from '@/components/ui';
import { PhoneInput } from './controls';
import { formatDuration, isIndianMobile } from './forms';

export interface StaffBasicsValues {
  name: string;
  title: string;
  /** typed digits, without +91 */
  phone: string;
}

export type StaffBasicsErrors = Partial<Record<keyof StaffBasicsValues | 'serviceIds', string>>;

export function validateStaffBasics(v: StaffBasicsValues): StaffBasicsErrors {
  const e: StaffBasicsErrors = {};
  if (!v.name.trim()) e.name = 'Enter a name';
  if (v.phone.trim() && !isIndianMobile(v.phone)) e.phone = 'Enter a 10-digit mobile number, or leave it empty';
  return e;
}

export interface StaffBasicsFieldsProps {
  value: StaffBasicsValues;
  onChange: (v: StaffBasicsValues) => void;
  errors?: StaffBasicsErrors;
  disabled?: boolean;
  /** say why the phone matters (e.g. needed for a login) */
  phoneHint?: string;
}

/** Name, job title and mobile number of a stylist. */
export function StaffBasicsFields({ value, onChange, errors = {}, disabled, phoneHint }: StaffBasicsFieldsProps) {
  const set = (k: keyof StaffBasicsValues, v: string) => onChange({ ...value, [k]: v });
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Field label="Name" required error={errors.name} className="md:col-span-2">
        <Input value={value.name} onChange={(e) => set('name', e.target.value)} maxLength={60} placeholder="e.g. Rohan" disabled={disabled} />
      </Field>
      <Field label="Job title" error={errors.title} hint="Optional, e.g. Senior stylist">
        <Input value={value.title} onChange={(e) => set('title', e.target.value)} maxLength={60} placeholder="Stylist" disabled={disabled} />
      </Field>
      <Field label="Mobile number" error={errors.phone} hint={phoneHint ?? 'Optional. Needed later if they get their own login.'}>
        <PhoneInput value={value.phone} onChange={(e) => set('phone', e.target.value)} placeholder="98765 43210" disabled={disabled} />
      </Field>
    </div>
  );
}

export interface ServicePickerProps {
  services: ServiceDTO[];
  value: string[];
  onChange: (ids: string[]) => void;
  error?: string;
  disabled?: boolean;
}

/** "Services they do": one chip per service, plus Select all / Clear. Hidden services are not offered. */
export function ServicePicker({ services, value, onChange, error, disabled }: ServicePickerProps) {
  const active = services.filter((s) => s.active || value.includes(s.id));
  const allOn = active.length > 0 && active.every((s) => value.includes(s.id));
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-muted">
          Services they do <span className="text-subtle">({value.length} of {active.length})</span>
        </p>
        {active.length > 1 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-mr-2"
            disabled={disabled}
            onClick={() => onChange(allOn ? [] : active.map((s) => s.id))}
          >
            {allOn ? 'Clear all' : 'Select all'}
          </Button>
        )}
      </div>
      {active.length === 0 ? (
        <p className="text-sm text-muted">Add services first, then pick who does them.</p>
      ) : (
        <div role="group" aria-label="Services they do" className="flex flex-wrap gap-2">
          {active.map((s) => {
            const on = value.includes(s.id);
            return (
              <Chip
                key={s.id}
                selected={on}
                disabled={disabled}
                onClick={() => onChange(on ? value.filter((x) => x !== s.id) : [...value, s.id])}
              >
                {s.name} · {formatDuration(s.durationMin)}
                {!s.active && ' (hidden)'}
              </Chip>
            );
          })}
        </div>
      )}
      {error && <p className="text-[13px] font-medium text-danger">{error}</p>}
    </div>
  );
}
