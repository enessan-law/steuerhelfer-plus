/** Geldbeträge ausschließlich als ganzzahlige Cent. Keine Floats. */
export type Cents = number;

export const cents = (euro: number): Cents => Math.round(euro * 100);

/** Prozentanteil (0–100) auf Cent anwenden; kaufmännisch gerundet. */
export const applyPct = (amount: Cents, pct: number): Cents => Math.round((amount * pct) / 100);

export const fmt = (c: Cents): string =>
  (c / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });

export const sum = (xs: Cents[]): Cents => xs.reduce((a, b) => a + b, 0);
