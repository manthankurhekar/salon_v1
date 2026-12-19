import { formatHHmm12, SERVICE_CATEGORIES, type ServiceCategory } from '@salonos/shared';
import { ChevronDown, Eye, EyeOff } from 'lucide-react';
import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { Card, Chip, Input, type InputProps } from '@/components/ui';
import { cn } from '@/lib/cn';
import { timeOptions } from './hours';

/* Small form controls shared by the owner setup screens. */

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Visible text next to the switch (also its accessible name). */
  label: ReactNode;
  /** Muted line under the label. */
  hint?: ReactNode;
  disabled?: boolean;
  className?: string;
  id?: string;
}

/** On/off switch with its label; the whole row is the touch target (at least 44px high). */
export function Switch({ checked, onChange, label, hint, disabled, className, id }: SwitchProps) {
  const autoId = useId();
  const labelId = `${id ?? autoId}-label`;
  const hintId = hint ? `${id ?? autoId}-hint` : undefined;
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked}
      aria-labelledby={labelId}
      aria-describedby={hintId}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'flex min-h-11 w-full items-center justify-between gap-4 py-1 text-left disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
    >
      <span className="min-w-0">
        <span id={labelId} className="block text-[15px] font-medium text-ink">
          {label}
        </span>
        {hint && (
          <span id={hintId} className="mt-0.5 block text-[13px] text-muted">
            {hint}
          </span>
        )}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors',
          checked ? 'bg-ink' : 'bg-line-strong',
        )}
      >
        <span
          className={cn(
            'inline-block size-5.5 rounded-full bg-white shadow-sm transition-transform',
            checked ? 'translate-x-[24px]' : 'translate-x-[3px]',
          )}
        />
      </span>
    </button>
  );
}

export interface SelectBoxProps extends ComponentProps<'select'> {
  invalid?: boolean;
  wrapperClassName?: string;
}

/** Native select styled like Input (best on phones: the system picker opens). */
export function SelectBox({ invalid, className, wrapperClassName, children, ...props }: SelectBoxProps) {
  const ariaInvalid = props['aria-invalid'];
  const isInvalid = Boolean(invalid) || ariaInvalid === true || ariaInvalid === 'true';
  return (
    <div className={cn('relative', wrapperClassName)}>
      <select
        {...props}
        aria-invalid={isInvalid || undefined}
        className={cn(
          'h-12 w-full appearance-none rounded-[14px] border border-line bg-white pr-9 pl-3.5 text-[15px] text-ink tabular-nums outline-none transition-colors',
          'focus:border-ink focus:ring-1 focus:ring-ink disabled:bg-bg disabled:opacity-70',
          isInvalid && 'border-danger focus:ring-danger',
          className,
        )}
      >
        {children}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" />
    </div>
  );
}

export interface TimeSelectProps extends Omit<SelectBoxProps, 'value' | 'onChange' | 'children'> {
  value: string;
  onChange: (value: string) => void;
  /** earliest choice (default 00:00) */
  from?: string;
  /** latest choice (default 23:45) */
  to?: string;
}

/** Time of day on the 15-minute grid, shown as "10:30 AM", stored as "10:30". */
export function TimeSelect({ value, onChange, from, to, ...props }: TimeSelectProps) {
  const options = timeOptions(from, to);
  const list = options.includes(value) || !value ? options : [value, ...options];
  return (
    <SelectBox value={value} onChange={(e) => onChange(e.target.value)} {...props}>
      {list.map((t) => (
        <option key={t} value={t}>
          {formatHHmm12(t)}
        </option>
      ))}
    </SelectBox>
  );
}

/** Password box with a Show/Hide button. */
export function PasswordInput(props: Omit<InputProps, 'type' | 'suffix'>) {
  const [shown, setShown] = useState(false);
  return (
    <Input
      {...props}
      type={shown ? 'text' : 'password'}
      suffix={
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? 'Hide password' : 'Show password'}
          aria-pressed={shown}
          className="-mr-2 inline-flex size-11 items-center justify-center rounded-full text-muted hover:text-ink"
        >
          {shown ? <EyeOff className="size-[18px]" aria-hidden="true" /> : <Eye className="size-[18px]" aria-hidden="true" />}
        </button>
      }
    />
  );
}

/** +91 mobile number box (10 digits). */
export function PhoneInput(props: Omit<InputProps, 'type' | 'prefix' | 'inputMode'>) {
  return <Input {...props} type="tel" inputMode="tel" autoComplete={props.autoComplete ?? 'tel-national'} prefix="+91" maxLength={14} />;
}

export interface CategoryChipsProps {
  value: readonly ServiceCategory[];
  onChange: (value: ServiceCategory[]) => void;
  /** one choice only (service form) */
  single?: boolean;
  'aria-label'?: string;
  'aria-describedby'?: string;
}

/** The 6 service categories as pill chips. */
export function CategoryChips({ value, onChange, single = false, ...aria }: CategoryChipsProps) {
  return (
    <div role="group" aria-label={aria['aria-label']} aria-describedby={aria['aria-describedby']} className="flex flex-wrap gap-2">
      {SERVICE_CATEGORIES.map((c) => {
        const on = value.includes(c);
        return (
          <Chip
            key={c}
            selected={on}
            onClick={() => {
              if (single) onChange([c]);
              else onChange(on ? value.filter((x) => x !== c) : [...value, c]);
            }}
          >
            {c}
          </Chip>
        );
      })}
    </div>
  );
}

export interface SectionCardProps {
  title: ReactNode;
  description?: ReactNode;
  /** right side of the title row (e.g. a small button) */
  action?: ReactNode;
  children?: ReactNode;
  /** Save button row under the content */
  footer?: ReactNode;
  className?: string;
  id?: string;
}

/** White card with a heading, used for each block of a settings / detail screen. */
export function SectionCard({ title, description, action, children, footer, className, id }: SectionCardProps) {
  return (
    <Card padding="none" className={cn('mb-4', className)} id={id}>
      <div className="flex items-start justify-between gap-3 px-4 pt-4 md:px-5 md:pt-5">
        <div className="min-w-0">
          <h2 className="text-[17px] leading-snug font-semibold text-ink">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
        </div>
        {action && <div className="-mt-1 shrink-0">{action}</div>}
      </div>
      {children && <div className="px-4 pt-3 pb-4 md:px-5 md:pb-5">{children}</div>}
      {footer && <div className="flex flex-wrap justify-end gap-3 border-t border-line px-4 py-3 md:px-5">{footer}</div>}
    </Card>
  );
}

/** Small muted text block for a form-level error that is not about one field. */
export function FormError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-xl bg-danger-bg px-3.5 py-2.5 text-sm font-medium text-danger">
      {children}
    </p>
  );
}
