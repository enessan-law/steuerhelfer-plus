/** Datensicherung: Export/Import des gesamten Datenbestands als JSON-Datei (zusätzlich zur Cloud). */
import type { TaxYearData } from '../domain/types';
import { SCHEMA_VERSION } from './db';

export interface BackupFile {
  app: 'steuertracker-referendariat';
  schemaVersion: number;
  exportedAt: string;
  data: TaxYearData;
}

export function makeBackup(data: TaxYearData): BackupFile {
  return { app: 'steuertracker-referendariat', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), data };
}

const ARRAYS: (keyof TaxYearData)[] = [
  'locations', 'stations', 'vehicles', 'routes', 'events', 'expenses', 'assets', 'telecomBills', 'deutschlandticket', 'reimbursements',
];

/** Prüft eine Sicherungsdatei. Wirft einen verständlichen Fehler, wenn sie nicht passt. */
export function parseBackup(text: string): TaxYearData {
  let obj: unknown;
  try { obj = JSON.parse(text); } catch { throw new Error('Die Datei ist kein gültiges JSON.'); }
  const f = obj as Partial<BackupFile>;
  if (!f || f.app !== 'steuertracker-referendariat') throw new Error('Die Datei ist keine Sicherung dieses Steuertrackers.');
  if (typeof f.schemaVersion !== 'number' || f.schemaVersion > SCHEMA_VERSION) {
    throw new Error('Die Sicherung stammt aus einer neueren Version der Anwendung.');
  }
  const d = f.data as TaxYearData | undefined;
  if (!d || d.year !== 2026) throw new Error('Die Sicherung enthält keine Daten für das Steuerjahr 2026.');
  for (const k of ARRAYS) if (!Array.isArray(d[k])) throw new Error(`Die Sicherung ist unvollständig (${String(k)} fehlt).`);
  if (!d.profile || !d.assumptions?.firstWorkplace) throw new Error('Die Sicherung ist unvollständig (Grunddaten fehlen).');
  if (!d.locations.some(l => l.id === d.profile.homeLocationId)) throw new Error('Die Sicherung enthält keine Wohnung.');
  return d;
}

export function backupFileName(suffix = 'sicherung'): string {
  const now = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `steuertracker-2026-${suffix}-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.json`;
}

/** Lädt einen Datenbestand als Sicherungsdatei herunter (nur im Browser). */
export function downloadBackup(data: TaxYearData, suffix = 'sicherung'): void {
  const blob = new Blob([JSON.stringify(makeBackup(data), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = backupFileName(suffix);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
