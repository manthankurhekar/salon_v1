import { formatTime12, todayIn, type CalendarDTO, type CalendarStylistDTO } from '@salonos/shared';
import type { MouseEvent } from 'react';
import { Avatar } from '@/components/ui';
import { cn } from '@/lib/cn';
import { AppointmentBlock } from './AppointmentBlock';
import {
  PX_PER_MIN,
  blockGeometry,
  hourLabel,
  hourMarks,
  instantAt,
  minuteFromOffset,
  minuteOnDate,
  needsOverride,
  outsideRanges,
  timelineHeight,
  windowRanges,
  type MinuteRange,
} from './logic';

export interface EmptyTap {
  stylistId: string;
  /** UTC ISO start of the tapped 15-minute slot */
  startAt: string;
  /** the slot is outside working hours or over a break */
  override: boolean;
  /** the slot has already started */
  past: boolean;
}

export interface DayTimelineProps {
  cal: CalendarDTO;
  /** Columns to draw (one on phones, all on wide screens). */
  stylists: CalendarStylistDTO[];
  range: MinuteRange;
  /** Names above each column (wide screens). */
  showHeaders?: boolean;
  now: Date;
  /** Owner only: tapping empty time books it. */
  onEmptyTap?: (tap: EmptyTap) => void;
}

/** Day view: hour labels, one column per stylist, shaded closed time, dashed breaks, bookings, "now" line. */
export function DayTimeline({ cal, stylists, range, showHeaders = false, now, onEmptyTap }: DayTimelineProps) {
  const tz = cal.timezone;
  const height = timelineHeight(range);
  const marks = hourMarks(range);
  const isToday = cal.date === todayIn(tz, now);
  const nowMin = minuteOnDate(now.toISOString(), cal.date, tz);
  const showNow = isToday && nowMin >= range.startMin && nowMin <= range.endMin;
  const cols = { gridTemplateColumns: `repeat(${Math.max(1, stylists.length)}, minmax(0, 1fr))` };

  return (
    <div>
      {showHeaders && (
        <div className="sticky top-0 z-30 -mx-1 mb-2 flex bg-bg/95 px-1 py-2 backdrop-blur-sm">
          <div className="w-14 shrink-0" />
          <div className="grid flex-1 gap-2" style={cols}>
            {stylists.map((s) => (
              <div key={s.stylistId} className="flex min-w-0 items-center gap-2">
                <Avatar name={s.name} initials={s.initials} size="sm" />
                <span className="truncate text-[15px] font-semibold text-ink">{s.name}</span>
                {!s.working && <span className="shrink-0 text-xs text-muted">Off today</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex">
        <div aria-hidden="true" className="relative w-14 shrink-0" style={{ height }}>
          {marks
            .filter((m) => m < range.endMin)
            .map((m) => (
              <span key={m} className="absolute left-0 text-[13px] leading-none text-muted" style={{ top: (m - range.startMin) * PX_PER_MIN + 4 }}>
                {hourLabel(m)}
              </span>
            ))}
        </div>

        <div className="relative grid flex-1 gap-2" style={cols}>
          {stylists.map((s) => (
            <StylistColumn key={s.stylistId} cal={cal} stylist={s} range={range} marks={marks} now={now} onEmptyTap={onEmptyTap} />
          ))}
          {showNow && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 z-20 -translate-y-1/2"
              style={{ top: (nowMin - range.startMin) * PX_PER_MIN }}
            >
              <div className="relative h-0.5 bg-danger">
                <span className="absolute -top-[3px] -left-1 size-2 rounded-full bg-danger" />
              </div>
            </div>
          )}
        </div>
      </div>
      {showNow && <p className="sr-only">The red line is the time now, {formatTime12(now, tz)}.</p>}
    </div>
  );
}

interface StylistColumnProps {
  cal: CalendarDTO;
  stylist: CalendarStylistDTO;
  range: MinuteRange;
  marks: number[];
  now: Date;
  onEmptyTap?: (tap: EmptyTap) => void;
}

function StylistColumn({ cal, stylist, range, marks, now, onEmptyTap }: StylistColumnProps) {
  const tz = cal.timezone;
  const height = timelineHeight(range);
  const outside = outsideRanges(windowRanges(stylist, cal.date, tz), range);

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!onEmptyTap) return;
    if ((e.target as HTMLElement).closest('a,button')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const minute = minuteFromOffset(e.clientY - rect.top, range);
    const startAt = instantAt(cal.date, minute, tz);
    onEmptyTap({
      stylistId: stylist.stylistId,
      startAt,
      override: needsOverride(stylist, cal.date, tz, minute),
      past: new Date(startAt).getTime() < now.getTime(),
    });
  };

  return (
    <div
      role="group"
      aria-label={`${stylist.name}'s day`}
      onClick={onClick}
      className={cn('relative overflow-hidden rounded-xl border border-line bg-white', onEmptyTap && 'cursor-pointer')}
      style={{ height }}
    >
      {outside.map((r) => (
        <div
          key={r.startMin}
          aria-hidden="true"
          title="Outside working hours"
          className="absolute inset-x-0 bg-beige/55"
          style={{ top: (r.startMin - range.startMin) * PX_PER_MIN, height: (r.endMin - r.startMin) * PX_PER_MIN }}
        />
      ))}
      {marks
        .filter((m) => m > range.startMin && m < range.endMin)
        .map((m) => (
          <div key={m} aria-hidden="true" className="absolute inset-x-0 border-t border-line" style={{ top: (m - range.startMin) * PX_PER_MIN }} />
        ))}
      {!stylist.working && (
        <p className="absolute inset-x-0 top-3 z-10 text-center text-sm font-medium text-muted">Not working today</p>
      )}
      {stylist.breaks.map((b) => {
        const g = blockGeometry(b.start, b.end, cal.date, tz, range);
        if (g.height <= 0) return null;
        return (
          <div
            key={b.start}
            className="pointer-events-none absolute inset-x-1.5 flex items-start overflow-hidden rounded-[10px] border-2 border-dashed border-line-strong px-2.5 py-0.5 text-[13px] font-medium text-muted"
            style={{ top: g.top + 1, height: Math.max(16, g.height - 2) }}
          >
            <span className="truncate">
              {b.label || 'Break'} · {formatTime12(b.start, tz)} – {formatTime12(b.end, tz)}
            </span>
          </div>
        );
      })}
      {stylist.appointments.map((a) => (
        <AppointmentBlock key={a.id} appt={a} date={cal.date} range={range} />
      ))}
    </div>
  );
}
