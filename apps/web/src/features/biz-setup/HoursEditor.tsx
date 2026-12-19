import { weekdayLong } from '@salonos/shared';
import { Copy } from 'lucide-react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import { Switch, TimeSelect } from './controls';
import { WEEK_ORDER, type DayRow } from './hours';

export interface HoursEditorProps {
  value: DayRow[];
  onChange: (rows: DayRow[]) => void;
  /** per weekday, from validateWeek() or the API */
  errors?: Record<number, string>;
  /** "salon" says Open/Closed; "staff" says Working/Day off. */
  mode?: 'salon' | 'staff';
  disabled?: boolean;
}

/**
 * Weekly hours editor: one row per day (Monday first) with an open switch and start/end times
 * on the 15-minute grid. Used for salon opening hours and a stylist's working hours.
 */
export function HoursEditor({ value, onChange, errors = {}, mode = 'salon', disabled }: HoursEditorProps) {
  const openWord = mode === 'salon' ? 'Open' : 'Working';
  const offWord = mode === 'salon' ? 'Closed' : 'Day off';

  const update = (day: number, patch: Partial<DayRow>) =>
    onChange(value.map((r) => (r.day === day ? { ...r, ...patch } : r)));

  const firstOpen = WEEK_ORDER.map((d) => value.find((r) => r.day === d)).find((r) => r && !r.off);
  const copyToAll = () => {
    if (!firstOpen) return;
    onChange(value.map((r) => (r.off ? r : { ...r, start: firstOpen.start, end: firstOpen.end })));
  };

  return (
    <div>
      {firstOpen && (
        <div className="mb-2 flex justify-end">
          <Button type="button" variant="ghost" size="sm" onClick={copyToAll} disabled={disabled} className="-mr-2">
            <Copy aria-hidden="true" /> Use {weekdayLong(firstOpen.day)}&apos;s times for all open days
          </Button>
        </div>
      )}
      <ul className="divide-y divide-line">
        {WEEK_ORDER.map((day) => {
          const row = value.find((r) => r.day === day);
          if (!row) return null;
          const error = errors[day];
          const name = weekdayLong(day);
          return (
            <li key={day} className="py-3 first:pt-0 last:pb-0">
              <div className="grid grid-cols-1 gap-2 md:grid-cols-[11rem_1fr] md:items-center md:gap-4">
                <Switch
                  checked={!row.off}
                  onChange={(on) => update(day, { off: !on })}
                  label={name}
                  hint={row.off ? offWord : openWord}
                  disabled={disabled}
                />
                {row.off ? (
                  <p className="hidden text-sm text-muted md:block">{offWord} all day</p>
                ) : (
                  <div className="flex items-center gap-2">
                    <TimeSelect
                      aria-label={`${name} ${mode === 'salon' ? 'opening' : 'start'} time`}
                      value={row.start}
                      onChange={(v) => update(day, { start: v })}
                      disabled={disabled}
                      invalid={!!error}
                      wrapperClassName="min-w-0 flex-1"
                    />
                    <span className="shrink-0 text-sm text-muted">to</span>
                    <TimeSelect
                      aria-label={`${name} ${mode === 'salon' ? 'closing' : 'end'} time`}
                      value={row.end}
                      onChange={(v) => update(day, { end: v })}
                      disabled={disabled}
                      invalid={!!error}
                      wrapperClassName="min-w-0 flex-1"
                    />
                  </div>
                )}
              </div>
              {error && (
                <p role="alert" className={cn('mt-1.5 text-[13px] font-medium text-danger md:pl-[12rem]')}>
                  {error}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
