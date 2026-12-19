import { weekdayLong, weekdayShort, type BreakRule } from '@salonos/shared';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Chip, Input } from '@/components/ui';
import { TimeSelect } from './controls';
import { WEEK_ORDER } from './hours';

export interface BreaksEditorProps {
  value: BreakRule[];
  onChange: (breaks: BreakRule[]) => void;
  /** by break index, from validateBreaks() */
  errors?: Record<number, string>;
  disabled?: boolean;
}

const NEW_BREAK: BreakRule = { days: [1, 2, 3, 4, 5, 6], start: '14:00', end: '14:30', label: 'Lunch' };

/** Breaks that repeat every week (e.g. lunch 2:00–2:30 PM, Mon–Sat). Up to 20. */
export function BreaksEditor({ value, onChange, errors = {}, disabled }: BreaksEditorProps) {
  const update = (index: number, patch: Partial<BreakRule>) => onChange(value.map((b, i) => (i === index ? { ...b, ...patch } : b)));
  const remove = (index: number) => onChange(value.filter((_, i) => i !== index));

  return (
    <div className="flex flex-col gap-3">
      {value.length === 0 && <p className="text-sm text-muted">No breaks. Add one for lunch or tea time.</p>}
      {value.map((b, i) => {
        const error = errors[i];
        const label = b.label || 'Break';
        return (
          <div key={i} className="rounded-2xl border border-line bg-bg/60 p-3" role="group" aria-label={`Break ${i + 1}: ${label}`}>
            <div className="flex items-center gap-2">
              <Input
                aria-label={`Break ${i + 1} name`}
                value={b.label}
                maxLength={40}
                placeholder="Break"
                onChange={(e) => update(i, { label: e.target.value })}
                disabled={disabled}
                wrapperClassName="h-12 flex-1"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove ${label}`}
                onClick={() => remove(i)}
                disabled={disabled}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <TimeSelect
                aria-label={`${label} start`}
                value={b.start}
                onChange={(v) => update(i, { start: v })}
                disabled={disabled}
                invalid={!!error}
                wrapperClassName="min-w-0 flex-1"
              />
              <span className="shrink-0 text-sm text-muted">to</span>
              <TimeSelect
                aria-label={`${label} end`}
                value={b.end}
                onChange={(v) => update(i, { end: v })}
                disabled={disabled}
                invalid={!!error}
                wrapperClassName="min-w-0 flex-1"
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={`${label} days`}>
              {WEEK_ORDER.map((d) => {
                const on = b.days.includes(d);
                return (
                  <Chip
                    key={d}
                    selected={on}
                    disabled={disabled}
                    aria-label={weekdayLong(d)}
                    className="min-w-11 px-3 text-sm"
                    onClick={() => update(i, { days: on ? b.days.filter((x) => x !== d) : [...b.days, d].sort((x, y) => x - y) })}
                  >
                    {weekdayShort(d)}
                  </Chip>
                );
              })}
            </div>
            {error && (
              <p role="alert" className="mt-2 text-[13px] font-medium text-danger">
                {error}
              </p>
            )}
          </div>
        );
      })}
      {value.length < 20 && (
        <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => onChange([...value, { ...NEW_BREAK }])} disabled={disabled}>
          <Plus aria-hidden="true" /> Add break
        </Button>
      )}
    </div>
  );
}
