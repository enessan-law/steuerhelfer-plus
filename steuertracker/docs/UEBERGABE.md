# Übergabe an die nächste Claude-Sitzung (Stand 07.12.2026)

Diese Datei fasst den Stand aus der bisherigen Unterhaltung zusammen. Sie ist für Claude geschrieben, damit eine neue Sitzung ohne Vorwissen weiterarbeiten kann.

## Projekt
Steuertracker „Steuerhelfer+“: Web-App für Enes (Rechtsreferendar, Bayern), Werbungskosten 2026 ohne erste Tätigkeitsstätte.
Ursprüngliche Spezifikation: siehe Abschnitte unten und `docs/RECHTSMATRIX_2026.md`. Prioritäten: steuerliche Richtigkeit > Nachvollziehbarkeit > Architektur > Datenschutz > Bedienbarkeit > Design. Keine Normen, Pauschalen, Fristen oder AfA-Werte erfinden; Unklares als OPEN_LEGAL_QUESTION.

## Infrastruktur
- **GitHub:** `enessan-law/steuerhelfer-plus` (privat). Branch `main` = Produktion.
- **Netlify:** Projekt `steuerhelfer-plus` (Site-ID `3355847b-c8ea-465d-be74-7c8c39bc72a8`), https://steuerhelfer-plus.netlify.app, Zugriff „Public“. Build per `netlify.toml` (`npm run build`, Ausgabe `dist`). Ziel: Repository verknüpfen → jeder Push auf `main` wird automatisch live. Das Projekt `lehrerapp` NICHT anfassen.
- **Supabase:** Projekt STEUERHELFER+ (`pxjlhdgygqhifrwlnwcy`, eu-west-1). Tabellen `tax_years` (ein Datensatz je Nutzer und Jahr, JSON, `revision`) und `tax_year_history` (letzte 50 Stände). RLS geprüft (zwei Testnutzer, anonym). Migrationen in `supabase/migrations/`. Projekt `LehrerApp +` NICHT anfassen.
- Öffentlicher Schlüssel in `src/app/config.ts` (publishable key – bewusst öffentlich). Niemals DB-Passwort oder Service-Role-Key in den Code.

## Rechtsentscheidungen des Nutzers (verbindlich)
1. Keine erste Tätigkeitsstätte/Stammdienststelle im Referendariat (Tätigkeit stationsabhängig, einzelne Tage). Keine Alternativberechnung.
2. Tagespauschale (§ 4 Abs. 5 S. 1 Nr. 6c EStG) getrennt von Reisekosten prüfen; auch an Tagen mit Auswärtstätigkeit, wenn dauerhaft kein anderer Arbeitsplatz (je Station erfasst).
3. Computerhardware/Software: voller Abzug im Anschaffungsjahr (BMF 22.02.2022, Rz. 1.4).
4. Deutschlandticket: Amortisationsvergleich je Monat (min(Ticket, Σ Einzelfahrpreise beruflicher Fahrten)), gekennzeichnet als Praxisauffassung.
5. Übernachtung: tatsächliche Kosten. Auslandspauschalen und Dienstherrn-Erstattungen mitplanen.
6. Praxis-Pauschalen (Kontoführung 16 €, Bewerbung, Arbeitsmittel ohne Beleg) nur als erklärte Hinweise, nie automatisch.
7. Dreimonatsfrist: App erkennt Kandidaten und warnt; gekürzt erst nach Bestätigung des Nutzers.

## Stand
| Phase | Inhalt | Status |
|---|---|---|
| 1–4 | Rechtsmatrix, Domainmodell, Tax Engine, Tests | fertig |
| 5 | Einstellungen, Kalender, Tageserfassung, Schnellerfassung, Datensicherung | fertig |
| 5b | Supabase: Login, Sync, Offline, Konflikte, Verlauf, Gastmodus (Standard beim ersten Besuch, Übernahme beim Login) | fertig |
| 6 | Masken: Arbeitsmittel (GWG/Computer/AfA), Fortbildung, Arbeitszimmer (Vergleich tatsächliche Kosten / Jahrespauschale / Tagespauschale), Telefon/Internet, Erstattungsübersicht | **als Nächstes** |
| 7 | Jahresauswertung mit anklickbaren Beträgen (Drill-down), Werbungskosten-Liste, Steuer-Check mit Praxis-Pauschalen | teilweise (Dashboard) |
| 8 | Excel-Export (Jahresübersicht, Tagesübersicht, Fahrten, Verpflegung, Übernachtungen, Arbeitsmittel, AfA, Fortbildung, Arbeitszimmer, Sonstige, Erstattungen + Blatt Rechtsgrundlagen) | offen |
| 9–10 | Feinschliff, Datenschutz-/Sicherheitscheck, automatisches Routing (nur auf Klick, mit Hinweis) | offen |

Die Tax Engine (`src/engine`) enthält die Rechenlogik für Phase 6–8 bereits; es fehlen die Eingabemasken und Auswertungen.

## Offene Punkte beim Nutzer
- Supabase → Authentication → URL Configuration: Site URL und Redirect URL `https://steuerhelfer-plus.netlify.app`.
- Eigenes Konto anlegen, danach „Allow new users to sign up“ ausschalten.
- Datenbank-Passwort zurücksetzen (wurde im Chat genannt).
- Einen im Chat geteilten GitHub-Token widerrufen.
- Auslandspauschalen (BMF 05.12.2025) noch nicht importiert; BStBl-Fundstelle BMF 15.08.2023 nachtragen.

## Arbeitsweise
- Nach jeder Änderung: `npm test` (derzeit 82 Tests) und `npm run build`; bei UI-Änderungen Browsertest (Playwright, Supabase ggf. simulieren).
- Steuerliche Regeln nur in `src/rules/2026/`, jede mit Test.
- Kleine, verständliche Commits auf `main`; danach Netlify-Deploy über den Netlify-Connector prüfen.
- Kommunikation auf Deutsch, knapp, für einen Juristen ohne Programmierhintergrund.
