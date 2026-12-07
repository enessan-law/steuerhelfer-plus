import { describe, expect, it } from 'vitest';
import type { TaxYearData } from '../src/domain/types';
import {
  RemoteConflict, SyncManager, type CacheEntry, type LocalCache, type Remote, type RemoteRow,
} from '../src/app/sync';
import { baseData } from './fixture';

/** Simulierte Cloud (verhält sich wie Tabelle tax_years inkl. Revisions-Trigger). */
class FakeRemote implements Remote {
  row: RemoteRow | null = null;
  online = true;
  calls: string[] = [];
  private check() { if (!this.online) throw new Error('Netzwerkfehler'); }
  async fetch() { this.calls.push('fetch'); this.check(); return this.row ? structuredClone(this.row) : null; }
  async insert(_y: number, data: TaxYearData) {
    this.calls.push('insert'); this.check();
    if (this.row) throw new RemoteConflict();
    this.row = { data: structuredClone(data), revision: 1, updatedAt: 't1' };
    return 1;
  }
  async update(_y: number, data: TaxYearData, expected: number) {
    this.calls.push('update'); this.check();
    if (!this.row || this.row.revision !== expected) throw new RemoteConflict();
    this.row = { data: structuredClone(data), revision: this.row.revision + 1, updatedAt: `t${this.row.revision + 1}` };
    return this.row.revision;
  }
  /** Ein anderes Gerät speichert */
  otherDeviceSaves(data: TaxYearData) {
    this.row = { data: structuredClone(data), revision: (this.row?.revision ?? 0) + 1, updatedAt: 'other' };
  }
}

class MemCache implements LocalCache {
  m = new Map<string, CacheEntry>();
  async get(u: string, y: number) { const e = this.m.get(`${u}:${y}`); return e ? structuredClone(e) : undefined; }
  async put(e: CacheEntry) { this.m.set(`${e.userId}:${e.year}`, structuredClone(e)); }
  async delete(u: string, y: number) { this.m.delete(`${u}:${y}`); }
}

/** Manuelle Timer, damit Tests deterministisch sind */
function timers() {
  let q: { fn: () => void; ms: number }[] = [];
  return {
    setTimer: (fn: () => void, ms: number) => { const t = { fn, ms }; q.push(t); return t; },
    clearTimer: (t: unknown) => { q = q.filter(x => x !== t); },
    async runAll() { while (q.length) { const t = q.shift()!; t.fn(); await new Promise(r => setTimeout(r, 0)); } },
    async runNext() { const t = q.shift(); if (t) { t.fn(); await new Promise(r => setTimeout(r, 0)); } },
    get pending() { return q.length; },
  };
}

const withName = (name: string): TaxYearData => { const d = baseData(); d.profile.name = name; return d; };

function setup() {
  const remote = new FakeRemote();
  const cache = new MemCache();
  const t = timers();
  const make = (user = 'u1') => new SyncManager(user, 2026, remote, cache, () => withName('leer'), { setTimer: t.setTimer, clearTimer: t.clearTimer });
  return { remote, cache, t, make };
}

describe('Erstes Laden', () => {
  it('leere Cloud, leeres Gerät → leerer Bestand wird angelegt', async () => {
    const { remote, make } = setup();
    const s = make();
    await s.init();
    expect(remote.row?.revision).toBe(1);
    expect(remote.row?.data.profile.name).toBe('leer');
    expect(s.snapshot.status).toBe('synced');
  });

  it('Cloud hat Daten → werden übernommen und lokal gespeichert', async () => {
    const { remote, cache, make } = setup();
    remote.otherDeviceSaves(withName('cloud'));
    const s = make();
    await s.init();
    expect(s.snapshot.data?.profile.name).toBe('cloud');
    expect((await cache.get('u1', 2026))?.baseRevision).toBe(1);
  });

  it('offline mit lokaler Kopie → Kopie wird angezeigt, Status offline', async () => {
    const { remote, cache, make } = setup();
    await cache.put({ userId: 'u1', year: 2026, data: withName('lokal'), baseRevision: 3, dirty: false, updatedAt: 'x' });
    remote.online = false;
    const s = make();
    await s.init();
    expect(s.snapshot.data?.profile.name).toBe('lokal');
    expect(s.snapshot.status).toBe('offline');
  });

  it('offline ohne lokale Kopie → verständlicher Hinweis, keine Daten', async () => {
    const { remote, make } = setup();
    remote.online = false;
    const s = make();
    await s.init();
    expect(s.snapshot.data).toBeNull();
    expect(s.snapshot.error).toMatch(/Keine Verbindung/);
  });

  it('lokale ungesicherte Änderungen auf aktuellem Stand → werden hochgeladen', async () => {
    const { remote, cache, make } = setup();
    remote.otherDeviceSaves(withName('alt'));
    await cache.put({ userId: 'u1', year: 2026, data: withName('offline geändert'), baseRevision: 1, dirty: true, updatedAt: 'x' });
    const s = make();
    await s.init();
    expect(remote.row?.data.profile.name).toBe('offline geändert');
    expect(remote.row?.revision).toBe(2);
    expect(s.snapshot.status).toBe('synced');
  });

  it('lokale Änderungen, aber Cloud inzwischen von anderem Gerät geändert → Konflikt, nichts überschrieben', async () => {
    const { remote, cache, make } = setup();
    remote.otherDeviceSaves(withName('v1'));
    remote.otherDeviceSaves(withName('anderes Gerät'));
    await cache.put({ userId: 'u1', year: 2026, data: withName('dieses Gerät'), baseRevision: 1, dirty: true, updatedAt: 'x' });
    const s = make();
    await s.init();
    expect(s.snapshot.status).toBe('conflict');
    expect(remote.row?.data.profile.name).toBe('anderes Gerät');
    expect(s.snapshot.data?.profile.name).toBe('dieses Gerät');
  });

  it('Nutzer sind getrennt: Kopie von Nutzer A wird für Nutzer B nicht verwendet', async () => {
    const { remote, cache, make } = setup();
    await cache.put({ userId: 'A', year: 2026, data: withName('von A'), baseRevision: 0, dirty: true, updatedAt: 'x' });
    const s = make('B');
    await s.init();
    expect(s.snapshot.data?.profile.name).toBe('leer');
    expect(remote.row?.data.profile.name).toBe('leer');
  });
});

describe('Änderungen speichern', () => {
  it('Änderungen werden gebündelt hochgeladen', async () => {
    const { remote, t, make } = setup();
    const s = make();
    await s.init();
    await s.change(withName('a'));
    await s.change(withName('ab'));
    expect(s.snapshot.status).toBe('pending');
    expect(t.pending).toBe(1);
    await t.runAll();
    expect(remote.row?.data.profile.name).toBe('ab');
    expect(remote.calls.filter(c => c === 'update')).toHaveLength(1);
    expect(s.snapshot.status).toBe('synced');
  });

  it('offline: Änderung bleibt lokal und wird später nachgeholt', async () => {
    const { remote, cache, t, make } = setup();
    const s = make();
    await s.init();
    remote.online = false;
    await s.change(withName('unterwegs'));
    await t.runNext();
    expect(s.snapshot.status).toBe('offline');
    expect(t.pending).toBe(1); // erneuter Versuch ist eingeplant
    expect((await cache.get('u1', 2026))?.dirty).toBe(true);
    remote.online = true;
    await s.flush();
    expect(remote.row?.data.profile.name).toBe('unterwegs');
    expect(s.snapshot.status).toBe('synced');
    expect((await cache.get('u1', 2026))?.dirty).toBe(false);
  });

  it('anderes Gerät hat zwischendurch gespeichert → Konflikt statt Überschreiben', async () => {
    const { remote, make } = setup();
    const s = make();
    await s.init();
    remote.otherDeviceSaves(withName('Laptop'));
    await s.change(withName('Handy'));
    await s.flush();
    expect(s.snapshot.status).toBe('conflict');
    expect(remote.row?.data.profile.name).toBe('Laptop');
  });

  it('Änderung während laufendem Upload geht nicht verloren', async () => {
    const { remote, make } = setup();
    const s = make();
    await s.init();
    let release!: () => void;
    const orig = remote.update.bind(remote);
    remote.update = async (y, d, e) => { await new Promise<void>(r => { release = r; }); return orig(y, d, e); };
    await s.change(withName('erste'));
    const p = s.flush();
    await new Promise(r => setTimeout(r, 0));
    await s.change(withName('zweite'));
    release();
    await p;
    expect(s.hasUnsyncedChanges).toBe(true);
    remote.update = orig;
    await s.flush();
    expect(remote.row?.data.profile.name).toBe('zweite');
    expect(s.hasUnsyncedChanges).toBe(false);
  });
});

describe('Konflikt auflösen', () => {
  async function conflicted() {
    const env = setup();
    const s = env.make();
    await s.init();
    env.remote.otherDeviceSaves(withName('Laptop'));
    await s.change(withName('Handy'));
    await s.flush();
    return { ...env, s };
  }

  it('„Cloud-Stand behalten“ übernimmt Laptop-Stand und gibt Handy-Stand zum Sichern zurück', async () => {
    const { s, remote } = await conflicted();
    const discarded = await s.resolveConflict('cloud');
    expect(s.snapshot.data?.profile.name).toBe('Laptop');
    expect(discarded?.profile.name).toBe('Handy');
    expect(remote.row?.data.profile.name).toBe('Laptop');
    expect(s.snapshot.status).toBe('synced');
  });

  it('„Diesen Stand behalten“ lädt Handy-Stand hoch und gibt Laptop-Stand zum Sichern zurück', async () => {
    const { s, remote } = await conflicted();
    const discarded = await s.resolveConflict('device');
    expect(remote.row?.data.profile.name).toBe('Handy');
    expect(discarded?.profile.name).toBe('Laptop');
    expect(s.snapshot.status).toBe('synced');
  });
});

describe('Aktualisieren', () => {
  it('übernimmt neueren Stand eines anderen Geräts', async () => {
    const { remote, make } = setup();
    const s = make();
    await s.init();
    remote.otherDeviceSaves(withName('neu vom Laptop'));
    await s.refresh();
    expect(s.snapshot.data?.profile.name).toBe('neu vom Laptop');
  });
});

describe('Start-Ergebnis (Grundlage für die Übernahme der Gastdaten)', () => {
  it('leeres Konto ohne lokale Kopie → Startbestand (Gastdaten) wird angelegt', async () => {
    const { remote, make } = setup();
    const s = make();
    expect(await s.init()).toBe('created-from-start');
    expect(remote.row?.data.profile.name).toBe('leer');
  });
  it('Konto mit Daten → adopted (Gastdaten werden NICHT still übernommen)', async () => {
    const { remote, make } = setup();
    remote.otherDeviceSaves(withName('Konto'));
    const s = make();
    expect(await s.init()).toBe('adopted');
    expect(remote.row?.data.profile.name).toBe('Konto');
  });
  it('offline → offline (Gastdaten bleiben liegen)', async () => {
    const { remote, make } = setup();
    remote.online = false;
    expect(await make().init()).toBe('offline');
  });
});
