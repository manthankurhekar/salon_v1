import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Label } from './Label';

export interface FieldProps {
  label: ReactNode;
  /** One control: <Input/>, <Textarea/> or a native element. Field gives it id, aria-describedby, aria-invalid. */
  children: ReactElement;
  /** Shown in red under the control; also marks the control invalid. */
  error?: ReactNode;
  /** Help text under the control (hidden while there is an error). */
  hint?: ReactNode;
  /** Adds a small "*" after the label. */
  required?: boolean;
  /** Control id (default: auto). */
  id?: string;
  className?: string;
}

type ControlProps = { id?: string; 'aria-describedby'?: string; 'aria-invalid'?: unknown };

/** Label + control + hint/error text, wired together for screen readers. */
export function Field({ label, children, error, hint, required, id, className }: FieldProps) {
  const autoId = useId();
  const childProps = (isValidElement(children) ? children.props : {}) as ControlProps;
  const controlId = id ?? childProps.id ?? `field-${autoId}`;
  const showHint = Boolean(hint) && !error;
  const hintId = showHint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = [childProps['aria-describedby'], hintId, errorId].filter(Boolean).join(' ') || undefined;

  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<ControlProps>, {
        id: controlId,
        'aria-describedby': describedBy,
        ...(error ? { 'aria-invalid': true } : {}),
      })
    : children;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={controlId}>
        {label}
        {required && (
          <span aria-hidden="true" className="text-danger">
            {' '}
            *
          </span>
        )}
      </Label>
      {control}
      {showHint && (
        <p id={hintId} className="text-[13px] text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-[13px] font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
