import type { AppointmentDTO } from '@salonos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AppointmentActions } from './AppointmentActions';
import { StylistFitCard } from './StylistFitCard';

function booking(over: Partial<AppointmentDTO> = {}): AppointmentDTO {
  // started 5 minutes ago, so the time rules allow start / complete / no-show
  const start = new Date(Date.now() - 5 * 60_000);
  return {
    id: 'a1',
    salonId: 's1',
    salonName: 'Luxe',
    salonSlug: 'luxe',
    timezone: 'Asia/Kolkata',
    stylistId: 'rohan',
    stylistName: 'Rohan',
    source: 'walkin',
    status: 'confirmed',
    anyStylistRequested: false,
    overrideRules: false,
    customer: { name: 'Vikram S.', phone: null, salonCustomerId: null, userId: null },
    items: [{ serviceId: 'x', name: 'Haircut', durationMin: 45, pricePaise: 39900 }],
    startAt: start.toISOString(),
    endAt: new Date(start.getTime() + 45 * 60_000).toISOString(),
    blockEndAt: new Date(start.getTime() + 45 * 60_000).toISOString(),
    totalDurationMin: 45,
    subtotalPaise: 39900,
    discountPaise: 0,
    totalPaise: 39900,
    couponCode: null,
    notes: null,
    pendingExpiresAt: null,
    paymentStatus: 'unpaid',
    invoiceId: null,
    canCustomerChange: false,
    changeDeadline: start.toISOString(),
    reviewed: false,
    cancellation: null,
    history: [],
    createdAt: start.toISOString(),
    ...over,
  };
}

function renderActions(appt: AppointmentDTO, role: 'owner' | 'staff', staffId: string | null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AppointmentActions appt={appt} salonId="s1" viewer={{ role, staffId }} />
    </QueryClientProvider>,
  );
}

describe('AppointmentActions', () => {
  it('owner sees every allowed action, including cancel and reschedule', () => {
    renderActions(booking(), 'owner', null);
    for (const name of ['Start', 'Mark completed', 'Reschedule', "Customer didn't come", 'Cancel booking']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('staff never see owner-only buttons on their own booking', () => {
    renderActions(booking(), 'staff', 'rohan');
    expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled();
    expect(screen.getByRole('button', { name: "Customer didn't come" })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reschedule' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument();
  });

  it('staff see nothing on another stylist’s booking', () => {
    const { container } = renderActions(booking(), 'staff', 'meera');
    expect(container).toBeEmptyDOMElement();
  });

  it('pending request: staff cannot accept or reject', () => {
    const { container } = renderActions(booking({ status: 'pending' }), 'staff', 'rohan');
    expect(container).toBeEmptyDOMElement();
  });

  it('shows a greyed Start with the time it opens when it is too early', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-19T03:30:00.000Z')); // 9:00 AM IST
      // starts 11:00 AM IST the same day
      renderActions(booking({ startAt: '2026-12-19T05:30:00.000Z' }), 'owner', null);
      expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled();
      expect(screen.getByText('Can start from 10:30 AM')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: "Customer didn't come" })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Mark completed' })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('StylistFitCard', () => {
  it('a grey card cannot be picked and shows why', () => {
    const onSelect = vi.fn();
    render(
      <StylistFitCard
        name="Meera"
        view={{ tag: "Doesn't do Beard trim", tone: 'none', note: null, selectable: false, startAt: null }}
        selected={false}
        onSelect={onSelect}
      />,
    );
    const card = screen.getByRole('radio', { name: /Meera/ });
    expect(card).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText("Doesn't do Beard trim")).toBeInTheDocument();
    fireEvent.click(card);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('a free card can be picked', () => {
    const onSelect = vi.fn();
    render(
      <StylistFitCard
        name="Imran"
        view={{ tag: 'Free now · fits 65 min', tone: 'fits', note: null, selectable: true, startAt: '2026-12-19T06:15:00.000Z' }}
        selected={false}
        onSelect={onSelect}
      />,
    );
    fireEvent.click(screen.getByRole('radio', { name: /Imran/ }));
    expect(onSelect).toHaveBeenCalledOnce();
  });
});
