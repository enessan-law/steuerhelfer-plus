/** Minimaler Hash-Router: funktioniert auf jedem statischen Hosting ohne Server-Konfiguration. */
import { useEffect, useState } from 'react';

export type Route =
  | { page: 'dashboard' }
  | { page: 'kalender'; month: string }
  | { page: 'tag'; date: string }
  | { page: 'einstellungen'; section?: string }
  | { page: 'werbungskosten' | 'arbeitsmittel' | 'fortbildung' | 'arbeitszimmer' | 'jahresauswertung' | 'steuer-check' };

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [p, arg] = parts;
  if (p === 'kalender') return { page: 'kalender', month: /^2026-\d{2}$/.test(arg ?? '') ? arg! : defaultMonth() };
  if (p === 'tag' && /^2026-\d{2}-\d{2}$/.test(arg ?? '')) return { page: 'tag', date: arg! };
  if (p === 'einstellungen') return { page: 'einstellungen', section: arg };
  if (p && ['werbungskosten', 'arbeitsmittel', 'fortbildung', 'arbeitszimmer', 'jahresauswertung', 'steuer-check'].includes(p)) {
    return { page: p as never };
  }
  if (p === 'dashboard') return { page: 'dashboard' };
  return { page: 'kalender', month: defaultMonth() };
}

function defaultMonth(): string {
  const now = new Date();
  return now.getFullYear() === 2026 ? `2026-${String(now.getMonth() + 1).padStart(2, '0')}` : '2026-01';
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parseHash(window.location.hash));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export const go = (path: string) => {
  window.location.hash = `#/${path}`;
};
