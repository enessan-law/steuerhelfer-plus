import type { Cents } from '../domain/money';

export const eur = (c: Cents): string =>
  (c / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });

/** „8“, „8,5“, „8,50“, „1.234,56“ → Cent. Leere Eingabe → undefined. Ungültig → NaN. */
export function parseEuro(s: string): Cents | undefined {
  const t = s.trim().replace(/\s|€/g, '');
  if (!t) return undefined;
  const norm = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  if (!/^\d+(\.\d{1,2})?$/.test(norm)) return NaN;
  return Math.round(Number(norm) * 100);
}

export const centsToInput = (c?: Cents): string =>
  c == null ? '' : (c / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function parseKm(s: string): number | undefined {
  const t = s.trim().replace(',', '.');
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

export const kmToInput = (k?: number): string => (k == null ? '' : String(k).replace('.', ','));

export const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
