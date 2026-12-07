/**
 * Synchronisierung zwischen lokaler Kopie (Browser) und Supabase.
 *
 * Grundsätze:
 * - Jede Änderung wird SOFORT lokal gespeichert (funktioniert auch offline) und danach gebündelt hochgeladen.
 * - Hochladen nur, wenn der Cloud-Stand noch der ist, auf dem die Änderung beruht (Revision).
 *   Hat ein anderes Gerät inzwischen gespeichert, entsteht ein KONFLIKT – es wird nichts überschrieben,
 *   der Nutzer entscheidet, welcher Stand gilt.
 * - Diese Datei kennt weder React noch Supabase direkt; beides wird über Schnittstellen angebunden (testbar).
 */
import type { TaxYearData } from '../domain/types';

export interface RemoteRow { data: TaxYearData; revision: number; updatedAt: string }

export class RemoteConflict extends Error { constructor() { super('Konflikt: Cloud-Stand wurde zwischenzeitlich geändert'); } }
export class RemoteAuthError extends Error {}

/** Zugriff auf die Cloud. Netzwerkfehler werfen einen normalen Error. */
export interface Remote {
  fetch(year: number): Promise<RemoteRow | null>;
  insert(year: number, data: TaxYearData): Promise<number>;              // → Revision; RemoteConflict, wenn schon vorhanden
  update(year: number, data: TaxYearData, expectedRevision: number): Promise<number>; // → neue Revision; RemoteConflict bei Abweichung
}

export interface CacheEntry {
  userId: string;
  year: number;
  data: TaxYearData;
  /** Cloud-Revision, auf der die lokale Kopie beruht (0 = noch nie hochgeladen) */
  baseRevision: number;
  /** Lokale Änderungen, die noch nicht in der Cloud sind */
  dirty: boolean;
  updatedAt: string;
}

export interface LocalCache {
  get(userId: string, year: number): Promise<CacheEntry | undefined>;
  put(entry: CacheEntry): Promise<void>;
  delete(userId: string, year: number): Promise<void>;
}

export type SyncStatus = 'loading' | 'synced' | 'pending' | 'saving' | 'offline' | 'conflict' | 'error' | 'local';

export type InitOutcome = 'created-from-start' | 'created-from-cache' | 'adopted' | 'pushed' | 'conflict' | 'offline' | 'error';

export interface SyncState {
  status: SyncStatus;
  data: TaxYearData | null;
  lastSyncedAt: string | null;
  error: string | null;
  /** Bei Konflikt: der abweichende Cloud-Stand */
  conflict: RemoteRow | null;
}

export interface SyncOptions {
  debounceMs?: number;
  retryMs?: number;
  now?: () => Date;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
}

export class SyncManager {
  private state: SyncState = { status: 'loading', data: null, lastSyncedAt: null, error: null, conflict: null };
  private listeners = new Set<(s: SyncState) => void>();
  private baseRevision = 0;
  private dirty = false;
  /** steigt bei jeder lokalen Änderung; verhindert, dass ein laufender Upload neuere Änderungen als „gesichert“ markiert */
  private localVersion = 0;
  private pushTimer: unknown = null;
  private pushing: Promise<void> | null = null;
  private disposed = false;
  private readonly o: Required<SyncOptions>;

  constructor(
    private readonly userId: string,
    private readonly year: number,
    private readonly remote: Remote,
    private readonly cache: LocalCache,
    private readonly makeEmpty: () => TaxYearData,
    opts: SyncOptions = {},
  ) {
    this.o = {
      debounceMs: opts.debounceMs ?? 800,
      retryMs: opts.retryMs ?? 30_000,
      now: opts.now ?? (() => new Date()),
      setTimer: opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms)),
      clearTimer: opts.clearTimer ?? (t => clearTimeout(t as ReturnType<typeof setTimeout>)),
    };
  }

  get snapshot(): SyncState { return this.state; }

  subscribe(fn: (s: SyncState) => void): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<SyncState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l(this.state);
  }

  private async saveCache(data: TaxYearData) {
    await this.cache.put({
      userId: this.userId, year: this.year, data, baseRevision: this.baseRevision, dirty: this.dirty,
      updatedAt: this.o.now().toISOString(),
    });
  }

  /**
   * Erstes Laden: lokale Kopie anzeigen, dann mit der Cloud abgleichen.
   * Ergebnis:
   * - 'created-from-start'  Cloud war leer; der Startbestand (makeEmpty, z. B. Gastdaten) wurde angelegt
   * - 'created-from-cache'  Cloud war leer; die lokale Kopie dieses Nutzers wurde hochgeladen
   * - 'adopted'             Cloud-Stand übernommen
   * - 'pushed'              lokale Änderungen hochgeladen
   * - 'conflict' | 'offline' | 'error'
   */
  async init(): Promise<InitOutcome> {
    const cached = await this.cache.get(this.userId, this.year);
    if (cached) {
      this.baseRevision = cached.baseRevision;
      this.dirty = cached.dirty;
      this.set({ data: cached.data, status: cached.dirty ? 'pending' : 'loading' });
    }

    let remote: RemoteRow | null;
    try {
      remote = await this.remote.fetch(this.year);
    } catch (e) {
      if (e instanceof RemoteAuthError) { this.set({ status: 'error', error: e.message }); return 'error'; }
      // Offline: mit lokaler Kopie weiterarbeiten
      if (!cached) {
        this.set({ status: 'offline', error: 'Keine Verbindung und noch keine Daten auf diesem Gerät.' });
        return 'offline';
      }
      this.set({ status: 'offline', error: null });
      this.scheduleRetry();
      return 'offline';
    }

    if (!remote) {
      // Noch nichts in der Cloud: lokale Kopie (falls vorhanden) oder Startbestand hochladen
      const data = cached?.data ?? this.makeEmpty();
      this.set({ data });
      this.dirty = true;
      this.baseRevision = 0;
      await this.saveCache(data);
      await this.push();
      return cached ? 'created-from-cache' : 'created-from-start';
    }

    if (!cached || !cached.dirty) {
      await this.adopt(remote);
      return 'adopted';
    }

    // Lokale ungesicherte Änderungen vorhanden
    if (cached.baseRevision === remote.revision) {
      await this.push();
      return 'pushed';
    }
    this.set({ status: 'conflict', conflict: remote });
    return 'conflict';
  }

  private async adopt(remote: RemoteRow) {
    this.baseRevision = remote.revision;
    this.dirty = false;
    await this.saveCache(remote.data);
    this.set({ data: remote.data, status: 'synced', lastSyncedAt: remote.updatedAt, conflict: null, error: null });
  }

  /** Lokale Änderung übernehmen: sofort lokal speichern, gebündelt hochladen. */
  async change(data: TaxYearData): Promise<void> {
    this.localVersion++;
    this.dirty = true;
    this.set({ data, status: this.state.status === 'conflict' ? 'conflict' : 'pending' });
    await this.saveCache(data);
    if (this.state.status !== 'conflict') this.schedulePush(this.o.debounceMs);
  }

  private schedulePush(ms: number) {
    if (this.disposed) return;
    if (this.pushTimer) this.o.clearTimer(this.pushTimer);
    this.pushTimer = this.o.setTimer(() => { this.pushTimer = null; void this.push(); }, ms);
  }

  private scheduleRetry() { this.schedulePush(this.o.retryMs); }

  /** Ausstehende Änderungen sofort hochladen (z. B. beim Verlassen der Seite oder „Jetzt synchronisieren“). */
  async flush(): Promise<void> {
    if (this.pushTimer) { this.o.clearTimer(this.pushTimer); this.pushTimer = null; }
    await this.push();
  }

  async push(): Promise<void> {
    if (this.pushing) { await this.pushing; if (!this.dirty) return; }
    if (!this.dirty || !this.state.data || this.state.status === 'conflict') return;
    this.pushing = this.doPush().finally(() => { this.pushing = null; });
    await this.pushing;
  }

  private async doPush() {
    const data = this.state.data!;
    const versionAtStart = this.localVersion;
    this.set({ status: 'saving' });
    try {
      const rev = this.baseRevision === 0
        ? await this.remote.insert(this.year, data)
        : await this.remote.update(this.year, data, this.baseRevision);
      this.baseRevision = rev;
      const unchanged = versionAtStart === this.localVersion;
      if (unchanged) this.dirty = false;
      await this.saveCache(this.state.data!);
      this.set({ status: unchanged ? 'synced' : 'pending', lastSyncedAt: this.o.now().toISOString(), error: null });
      if (!unchanged) this.schedulePush(this.o.debounceMs);
    } catch (e) {
      if (e instanceof RemoteConflict) {
        try {
          const remote = await this.remote.fetch(this.year);
          this.set({ status: 'conflict', conflict: remote });
        } catch {
          this.set({ status: 'offline' });
          this.scheduleRetry();
        }
        return;
      }
      if (e instanceof RemoteAuthError) { this.set({ status: 'error', error: e.message }); return; }
      this.set({ status: 'offline', error: null });
      this.scheduleRetry();
    }
  }

  /** Konflikt auflösen: welcher Stand soll gelten? Der andere bleibt über die zurückgegebenen Daten sicherbar. */
  async resolveConflict(keep: 'cloud' | 'device'): Promise<TaxYearData | null> {
    const remote = this.state.conflict;
    if (!remote) return null;
    if (keep === 'cloud') {
      const discarded = this.state.data;
      await this.adopt(remote);
      return discarded;
    }
    this.baseRevision = remote.revision;
    this.dirty = true;
    this.set({ status: 'pending', conflict: null });
    await this.saveCache(this.state.data!);
    await this.push();
    return remote.data;
  }

  /** Beim Zurückkehren zur App: neuere Cloud-Stände (anderes Gerät) übernehmen. */
  async refresh(): Promise<void> {
    if (this.state.status === 'conflict') return;
    if (this.dirty) { await this.push(); return; }
    try {
      const remote = await this.remote.fetch(this.year);
      if (remote && remote.revision > this.baseRevision) await this.adopt(remote);
      else if (this.state.status === 'offline') this.set({ status: 'synced', error: null });
    } catch {
      this.set({ status: 'offline' });
    }
  }

  get hasUnsyncedChanges(): boolean { return this.dirty; }

  dispose() {
    this.disposed = true;
    if (this.pushTimer) this.o.clearTimer(this.pushTimer);
    this.listeners.clear();
  }
}
