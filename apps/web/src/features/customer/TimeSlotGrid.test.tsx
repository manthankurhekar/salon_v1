import type { SlotDTO } from '@salonos/shared';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TimeSlotGrid } from './TimeSlotGrid';

const slots: SlotDTO[] = [
  { startAt: '2026-12-20T04:30:00.000Z', time: '10:00', available: true, stylistIds: ['r'] },
  { startAt: '2026-12-20T06:00:00.000Z', time: '11:30', available: false, stylistIds: [] },
  { startAt: '2026-12-20T07:00:00.000Z', time: '12:30', available: true, stylistIds: ['r'] },
  { startAt: '2026-12-20T09:30:00.000Z', time: '15:00', available: true, stylistIds: ['r'] },
];

describe('TimeSlotGrid', () => {
  it('shows 12-hour times and strikes out taken ones (with a text label, not colour alone)', () => {
    render(<TimeSlotGrid slots={slots} value={null} onChange={() => {}} />);
    expect(screen.getByRole('button', { name: '10:00 AM' })).toBeEnabled();
    const taken = screen.getByRole('button', { name: '11:30 AM, not available' });
    expect(taken).toBeDisabled();
    expect(taken.className).toContain('line-through');
    expect(screen.getByRole('button', { name: '3:00 PM' })).toBeEnabled();
  });

  it('marks the chosen time and reports clicks on free times only', () => {
    const onChange = vi.fn();
    render(<TimeSlotGrid slots={slots} value="2026-12-20T07:00:00.000Z" onChange={onChange} />);
    expect(screen.getByRole('button', { name: '12:30 PM' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '10:00 AM' })).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('button', { name: '10:00 AM' }));
    expect(onChange).toHaveBeenCalledWith('2026-12-20T04:30:00.000Z');

    fireEvent.click(screen.getByRole('button', { name: '11:30 AM, not available' }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('shows the current time of a booking being moved, but it cannot be picked', () => {
    const onChange = vi.fn();
    render(<TimeSlotGrid slots={slots} value={null} onChange={onChange} currentStartAt="2026-12-20T04:30:00.000Z" />);
    const current = screen.getByRole('button', { name: '10:00 AM, your current time' });
    expect(current).toBeDisabled();
    expect(current).toHaveTextContent('Your time');
  });
});
