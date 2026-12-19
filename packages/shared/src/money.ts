/** All money is integer paise. ₹598 = 59800. Percentages are basis points (1% = 100 bps). */

const inrWhole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0, minimumFractionDigits: 0 });
const inrExact = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 845000 → "₹8,450"; 59950 → "₹599.50" (Indian digit grouping). */
export function formatINR(paise: number): string {
  return paise % 100 === 0 ? inrWhole.format(paise / 100) : inrExact.format(paise / 100);
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

/** amount × bps / 10000, rounded half-up to whole paise. */
export function applyBps(amountPaise: number, bps: number): number {
  return Math.floor((amountPaise * bps) / 10000 + 0.5);
}
