import { describe, expect, it } from 'vitest';
import { cancellationNote, customerStatusLabel } from './BookingCard';

const at = '2026-12-19T14:00:00.000Z';

describe('cancellationNote', () => {
  it('is empty while the booking is still on', () => {
    expect(cancellationNote({ status: 'confirmed', cancellation: null })).toBeNull();
  });

  it('says the customer cancelled it (their own reason is not repeated)', () => {
    expect(cancellationNote({ status: 'cancelled', cancellation: { by: 'customer', reason: 'Plans changed', at } })).toBe(
      'You cancelled this booking',
    );
  });

  it('names the salon and adds its reason', () => {
    expect(cancellationNote({ status: 'cancelled', cancellation: { by: 'salon', reason: 'Stylist is unwell', at } })).toBe(
      'Cancelled by the salon · Stylist is unwell',
    );
    expect(cancellationNote({ status: 'rejected', cancellation: { by: 'salon', reason: null, at } })).toBe('Declined by the salon');
    expect(cancellationNote({ status: 'cancelled', cancellation: { by: 'salon', reason: '   ', at } })).toBe('Cancelled by the salon');
  });

  it('explains a request that ended on its own', () => {
    expect(cancellationNote({ status: 'expired', cancellation: { by: 'system', reason: 'Not approved in time', at } })).toBe(
      'Ended automatically · Not approved in time',
    );
  });
});

describe('customerStatusLabel', () => {
  it('uses friendly words for a waiting request and the tag default otherwise', () => {
    expect(customerStatusLabel('pending')).toBe('Waiting for approval');
    expect(customerStatusLabel('confirmed')).toBeUndefined();
  });
});
