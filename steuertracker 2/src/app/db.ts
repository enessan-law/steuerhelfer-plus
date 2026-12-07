/**
 * Lokale Kopie im Browser (IndexedDB über Dexie) – je angemeldetem Nutzer und Steuerjahr.
 * Dient als Offline-Zwischenspeicher; maßgeblicher Stand liegt in Supabase.
 */
import Dexie, { type Table } from 'dexie';
import type { TaxYearData } from '../domain/types';
import type { CacheEntry, LocalCache } from './sync';

export const SCHEMA_VERSION = 1;

/** Alter, rein lokaler Speicher aus Version 1 (vor Supabase) – nur noch für die Übernahme gelesen. */
export interface StoredYear { year: number; data: TaxYearData; updatedAt: string; schemaVersion: number }

class TrackerDB extends Dexie {
  years!: Table<StoredYear, number>;
  cache!: Table<CacheEntry, [string, number]>;
  constructor() {
    super('steuertracker-referendariat');
    this.version(1).stores({ years: 'year' });
    this.version(2).stores({ years: 'year', cache: '[userId+year]' });
  }
}

export const db = new TrackerDB();

export const dexieCache: LocalCache = {
  get: (userId, year) => db.cache.get([userId, year]),
  put: async entry => { await db.cache.put(entry); },
  delete: (userId, year) => db.cache.delete([userId, year]),
};

/* ---------- Gastmodus: Daten nur auf diesem Gerät (Tabelle „years“) ---------- */

const GUEST_FLAG = 'steuertracker.guest';

/**
 * Gastmodus ist beim ersten Besuch Standard (direkt in die App, ohne Anmeldung).
 * „0“ wird gesetzt, sobald jemand bewusst zur Anmeldung wechselt oder angemeldet war –
 * danach erscheint nach dem Abmelden die Login-Seite.
 */
export const guestFlag = {
  get(): boolean { try { return localStorage.getItem(GUEST_FLAG) !== '0'; } catch { return true; } },
  set(on: boolean) { try { localStorage.setItem(GUEST_FLAG, on ? '1' : '0'); } catch { /* ohne Speicher */ } },
};

/** Zugang freigeschaltet (gültiger Zugangscode eingegeben oder einmal angemeldet gewesen)? */
const ACCESS_FLAG = 'steuertracker.zugang';
export const accessFlag = {
  get(): boolean { try { return localStorage.getItem(ACCESS_FLAG) === 'ok'; } catch { return false; } },
  set() { try { localStorage.setItem(ACCESS_FLAG, 'ok'); } catch { /* ohne Speicher */ } },
};

export async function loadGuestData(): Promise<TaxYearData | undefined> {
  return (await db.years.get(2026).catch(() => undefined))?.data;
}

export async function saveGuestData(data: TaxYearData): Promise<void> {
  await db.years.put({ year: data.year, data, updatedAt: new Date().toISOString(), schemaVersion: SCHEMA_VERSION });
}

export async function clearGuestData(): Promise<void> {
  await db.years.delete(2026);
}

/** Hat der Bestand irgendeine Eingabe? (Ein unberührter Startbestand zählt nicht.) */
export function hasContent(d: TaxYearData | undefined | null): boolean {
  if (!d) return false;
  return Boolean(
    d.profile.name || d.locations.length > 1 || d.locations.some(l => l.id === 'home' && l.address)
    || d.stations.length || d.vehicles.length || d.routes.length || d.events.length || d.expenses.length
    || d.assets.length || d.telecomBills.length || d.deutschlandticket.length || d.reimbursements.length
    || d.homeOfficeRoom || d.telecomMethod,
  );
}

/** Entfernt alle lokalen Kopien (beim Abmelden auf diesem Gerät). */
export async function clearLocalCopies(): Promise<void> {
  await db.cache.clear();
}

export function emptyYear(): TaxYearData {
  return {
    year: 2026,
    profile: { id: 'user', name: '', homeLocationId: 'home', taxYear: 2026 },
    locations: [{ id: 'home', label: 'Wohnung', kind: 'HOME', country: 'DE' }],
    stations: [],
    vehicles: [],
    routes: [],
    assumptions: {
      firstWorkplace: {
        value: { kind: 'NONE' },
        validFrom: '2026-01-01',
        validUntil: '2026-12-31',
        rationale:
          'Referendar ohne dauerhafte Zuordnung zu einer ortsfesten Einrichtung; Tätigkeit wechselt stationsabhängig und bezieht sich auf einzelne Tage.',
        confirmedByUser: true,
      },
      threeMonthExpiries: [],
      homeOfficeCenterMonths: [],
    },
    events: [],
    expenses: [],
    assets: [],
    telecomBills: [],
    deutschlandticket: [],
    reimbursements: [],
  };
}
