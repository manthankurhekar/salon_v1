import { APPOINTMENT_STATUSES, type AppointmentStatus } from '@salonos/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { getStatusMeta, StatusTag } from './StatusTag';

const LABELS: Record<AppointmentStatus, string> = {
  pending: 'Needs approval',
  confirmed: 'Confirmed',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
  rejected: 'Rejected',
  expired: 'Expired',
  no_show: 'No-show',
};

describe('StatusTag', () => {
  it.each(APPOINTMENT_STATUSES)('always renders a text label for "%s"', (status) => {
    render(<StatusTag status={status} />);
    const tag = screen.getByText(LABELS[status]);
    expect(tag).toBeInTheDocument();
    expect(tag.textContent?.trim().length).toBeGreaterThan(0);
  });

  it('shows "Walk-in" for a confirmed walk-in', () => {
    render(<StatusTag status="confirmed" source="walkin" />);
    expect(screen.getByText('Walk-in')).toBeInTheDocument();
  });

  it('shows the status itself for walk-ins in other states', () => {
    render(<StatusTag status="completed" source="walkin" />);
    expect(screen.getByText('Completed')).toBeInTheDocument();
  });

  it('accepts a label override (customer side "Pending")', () => {
    render(<StatusTag status="pending" label="Pending" />);
    expect(screen.getByText('Pending')).toBeInTheDocument();
  });

  it('still shows text for a status the app does not know', () => {
    const meta = getStatusMeta('on_hold' as AppointmentStatus);
    expect(meta.label).toBe('on hold');
  });
});
