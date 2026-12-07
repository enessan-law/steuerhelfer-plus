# Steuertracker Referendariat 2026

Web-App zur Erfassung und Berechnung von Werbungskosten eines Rechtsreferendars **ohne erste Tätigkeitsstätte** (Steuerjahr 2026).

- **Gastmodus:** Beim ersten Besuch startet die App direkt ohne Anmeldung; Eingaben bleiben nur im Browser. Beim Login werden sie ins Konto übernommen (hat das Konto schon Daten, wird gefragt – der nicht gewählte Stand wird als Datei gesichert).
- **Anmeldung und Speicherung über Supabase** (Projekt STEUERHELFER+, Region eu-west-1/Irland). Daten werden zwischen Geräten abgeglichen.
- **Zugriffsschutz in der Datenbank** (Row Level Security): Jeder Nutzer kann ausschließlich seine eigenen Zeilen lesen und ändern. Getestet mit zwei Testnutzern und anonymem Zugriff.
- **Offline-fähig:** Lokale Kopie im Browser (IndexedDB); Änderungen werden nachgeholt, sobald wieder Verbindung besteht.
- **Konflikte zwischen Geräten** werden erkannt (Revision je Datensatz) – es wird nie still überschrieben; der nicht gewählte Stand wird als Datei gesichert.
- **Verlauf:** Die Datenbank bewahrt automatisch die letzten 50 Stände je Jahr auf (Tabelle `tax_year_history`).
- Die **Steuerberechnung läuft im Browser**; gespeichert werden nur Eingaben, nie berechnete Beträge.
- Steuerregeln zentral und versioniert in `src/rules/2026/`, Nachweise in `docs/RECHTSMATRIX_2026.md`.
- Keine Anfragen an andere Server als die eigene Seite und Supabase (Content-Security-Policy).

## Einmalige Einstellungen im Supabase-Dashboard

Diese drei Punkte lassen sich nicht aus der App heraus setzen:

1. **Authentication → URL Configuration**
   - *Site URL*: die Netlify-Adresse, z. B. `https://steuertracker-enes.netlify.app`
   - *Redirect URLs*: dieselbe Adresse hinzufügen.
   Sonst führen Bestätigungs- und „Passwort vergessen“-Links nicht zurück in die App.
2. **Nach der eigenen Registrierung:** *Authentication → Sign In / Providers →* „Allow new users to sign up“ **ausschalten**. Dann kann sich niemand Fremdes ein Konto in deinem Projekt anlegen.
3. Das **Datenbank-Passwort** gehört nie in die App. Falls es irgendwo geteilt wurde: *Project Settings → Database → Reset database password*.

## Veröffentlichen

1. https://app.netlify.com/drop öffnen.
2. ZIP entpacken, den Ordner `steuertracker-website` ins Browserfenster ziehen.
3. Adresse unter „Site configuration“ festlegen und in Supabase als Site URL eintragen (siehe oben).

Wird die Netlify-Seite gelöscht oder umbenannt, sind die Daten **nicht** betroffen – sie liegen in Supabase. Nur die Site URL in Supabase anpassen.

## Datenbank

Die SQL-Migrationen liegen in `supabase/migrations/` (bereits auf das Projekt angewendet):

- `tax_years` – ein Datensatz je Nutzer und Jahr (`data` als JSON, `revision` für Konflikterkennung)
- `tax_year_history` – automatische Sicherung früherer Stände (nur lesbar für den Eigentümer)

## Entwicklung

```bash
npm install
npm test          # 82 Tests (Steuer-Engine, Zeitlogik, Sicherung, Synchronisierung)
npm run dev       # lokale Entwicklungsversion
npm run build     # Typprüfung + fertige Website in dist/
```

Supabase-Adresse und öffentlicher Schlüssel stehen in `src/app/config.ts` (der „publishable key“ ist bewusst öffentlich; geschützt wird über Login und Row Level Security).

## Stand

| Phase | Inhalt | Status |
|---|---|---|
| 1–4 | Rechtsmatrix, Domainmodell, Tax Engine, Tests | fertig |
| 5 | Einstellungen, Kalender, Tageserfassung, Datensicherung | fertig |
| 5b | Supabase: Login, Synchronisierung, Offline, Konflikte, Verlauf, Gastmodus | fertig |
| 6 | Arbeitsmittel, Fortbildung, Arbeitszimmer, Telefon, Erstattungen | offen |
| 7 | Jahresauswertung mit Drill-down, Steuer-Check | teilweise (Dashboard) |
| 8 | Excel-Export | offen |
| 9–10 | Feinschliff, Datenschutz-/Sicherheitscheck, automatisches Routing | offen |
