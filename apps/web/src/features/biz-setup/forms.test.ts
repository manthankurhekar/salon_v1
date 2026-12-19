import { describe, expect, it } from 'vitest';
import {
  bpsToPercentInput,
  durationLabel,
  formatDuration,
  generateTempPassword,
  paiseToRupeesInput,
  parsePercentToBps,
  parseRupees,
  phoneForInput,
  formatPhoneDisplay,
  stepDuration,
} from './forms';
import { buildServiceBody, EMPTY_SERVICE } from './ServiceSheet';

describe('rupees ↔ paise', () => {
  it('turns typed rupees into whole paise', () => {
    expect(parseRupees('399')).toBe(39900);
    expect(parseRupees('399.5')).toBe(39950);
    expect(parseRupees('399.50')).toBe(39950);
    expect(parseRupees('0.1')).toBe(10);
    expect(parseRupees('1,299')).toBe(129900);
    expect(parseRupees(' ₹ 450 ')).toBe(45000);
    expect(parseRupees('0')).toBe(0);
  });

  it('never has float errors (19.99 is exactly 1999 paise)', () => {
    expect(parseRupees('19.99')).toBe(1999);
    expect(parseRupees('1.15')).toBe(115);
    expect(parseRupees('8450.07')).toBe(845007);
  });

  it('refuses junk, negatives and more than 2 decimals', () => {
    for (const bad of ['', ' ', 'abc', '-5', '1.234', '1.', '.5', '12a', '1e3']) expect(parseRupees(bad)).toBeNull();
  });

  it('fills a rupees box from paise and round-trips', () => {
    expect(paiseToRupeesInput(39900)).toBe('399');
    expect(paiseToRupeesInput(39950)).toBe('399.50');
    expect(paiseToRupeesInput(5)).toBe('0.05');
    expect(paiseToRupeesInput(0)).toBe('0');
    for (const p of [0, 1, 99, 100, 19999, 845007]) expect(parseRupees(paiseToRupeesInput(p))).toBe(p);
  });
});

describe('percent ↔ basis points', () => {
  it('converts GST percents', () => {
    expect(parsePercentToBps('18')).toBe(1800);
    expect(parsePercentToBps('2.5')).toBe(250);
    expect(parsePercentToBps('12.34')).toBe(1234);
    expect(parsePercentToBps('0')).toBe(0);
    expect(parsePercentToBps('')).toBeNull();
    expect(parsePercentToBps('5.555')).toBeNull();
  });

  it('shows bps as a short percent', () => {
    expect(bpsToPercentInput(1800)).toBe('18');
    expect(bpsToPercentInput(250)).toBe('2.5');
    expect(bpsToPercentInput(1234)).toBe('12.34');
    expect(bpsToPercentInput(5)).toBe('0.05');
  });
});

describe('duration labels (15-minute slots)', () => {
  it('counts the 15-minute slots a service holds', () => {
    expect(durationLabel(45)).toBe('45 min (3 slots)');
    expect(durationLabel(15)).toBe('15 min (1 slot)');
    expect(durationLabel(20)).toBe('20 min (2 slots)');
    expect(durationLabel(60)).toBe('1 hr (4 slots)');
    expect(durationLabel(90)).toBe('1 hr 30 min (6 slots)');
  });

  it('formats long durations in hours', () => {
    expect(formatDuration(50)).toBe('50 min');
    expect(formatDuration(120)).toBe('2 hr');
    expect(formatDuration(135)).toBe('2 hr 15 min');
  });

  it('steps in 15 minutes, snapping odd values onto the grid and staying in range', () => {
    expect(stepDuration(30, 1)).toBe(45);
    expect(stepDuration(30, -1)).toBe(15);
    expect(stepDuration(20, 1)).toBe(30); // 20 → snaps down to 15, then +15
    expect(stepDuration(20, -1)).toBe(15); // 20 → snaps up to 30, then −15
    expect(stepDuration(15, -1)).toBe(15);
    expect(stepDuration(480, 1)).toBe(480);
  });
});

describe('service form → API body', () => {
  it('sends the price in paise', () => {
    const { body, errors } = buildServiceBody({ ...EMPTY_SERVICE, name: ' Haircut ', category: 'Haircut', durationMin: 45, price: '399.50' });
    expect(errors).toEqual({});
    expect(body).toEqual({ name: 'Haircut', category: 'Haircut', durationMin: 45, pricePaise: 39950, gender: 'unisex' });
  });

  it('reports each missing field', () => {
    const { body, errors } = buildServiceBody({ ...EMPTY_SERVICE, name: 'H', price: 'free' });
    expect(body).toBeNull();
    expect(Object.keys(errors).sort()).toEqual(['category', 'name', 'price']);
  });
});

describe('small helpers', () => {
  it('drops +91 for the phone box', () => {
    expect(phoneForInput('+919876543210')).toBe('9876543210');
    expect(phoneForInput('+912226000000')).toBe('2226000000');
    expect(phoneForInput(null)).toBe('');
  });

  it('shows Indian mobiles as +91 98765 43210 and leaves other numbers alone', () => {
    expect(formatPhoneDisplay('9897688804')).toBe('+91 98976 88804');
    expect(formatPhoneDisplay('+919876543210')).toBe('+91 98765 43210');
    expect(formatPhoneDisplay('022 2600 0000')).toBe('022 2600 0000');
    expect(formatPhoneDisplay(undefined)).toBe('');
  });

  it('makes 10-character temporary passwords without look-alike letters', () => {
    const pw = generateTempPassword();
    expect(pw).toHaveLength(10);
    expect(pw).not.toMatch(/[01OIl]/);
    expect(generateTempPassword()).not.toBe(pw);
  });
});
