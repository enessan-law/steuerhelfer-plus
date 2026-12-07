/**
 * Steuerliche Regeln für das Steuerjahr 2026.
 * Dieses Modul wird für spätere Jahre NICHT verändert; 2027 erhält einen eigenen Ordner.
 * Alle Beträge in Cent.
 */
import type { TaxRule } from '../types';

const Y = { validFrom: '2026-01-01', validUntil: '2026-12-31' } as const;

const BMF_REISEKOSTEN_2020 = {
  title: 'BMF-Schreiben Steuerliche Behandlung der Reisekosten von Arbeitnehmern',
  ref: 'BMF v. 25.11.2020, IV C 5 – S 2353/19/10011 :006, BStBl I 2020 S. 1228',
  url: 'https://lsth.bundesfinanzministerium.de/lsth/2025/B-Anhaenge/Anhang-25/III/anhang-25-III.html',
};

export const RULES_2026 = {
  FIRST_WORKPLACE_ASSUMPTION: {
    ruleId: 'FIRST_WORKPLACE_ASSUMPTION_2026', ...Y,
    legalBasis: '§ 9 Abs. 4 EStG',
    shortTitle: 'Keine erste Tätigkeitsstätte',
    description:
      'Vom Nutzer festgelegte Rechtsauffassung: Referendar ohne dauerhafte Zuordnung zu einer ortsfesten Einrichtung; ' +
      'Tätigkeit wechselt stationsabhängig. Alle beruflichen Fahrten sind Auswärtstätigkeit. ' +
      'Die Rechtsfrage ist nicht höchstrichterlich geklärt; die Finanzverwaltung kann abweichen.',
    status: 'USER_DECISION',
    sources: [],
    params: {},
  },

  TRAVEL_CAR_PER_KM: {
    ruleId: 'TRAVEL_CAR_PER_KM_2026', ...Y,
    legalBasis: '§ 9 Abs. 1 S. 3 Nr. 4a S. 2 EStG i. V. m. § 5 Abs. 2 BRKG',
    shortTitle: 'Kilometersatz Kraftwagen (Auswärtstätigkeit)',
    description: 'Pauschaler Kilometersatz je tatsächlich gefahrenem Kilometer anstelle der tatsächlichen Kosten.',
    status: 'VERIFIED',
    sources: [{ title: '§ 5 BRKG', ref: 'BRKG § 5 Abs. 2', url: 'https://www.gesetze-im-internet.de/brkg_2005/__5.html' }],
    params: { centsPerKm: 30 },
  },

  TRAVEL_OTHER_MOTORIZED_PER_KM: {
    ruleId: 'TRAVEL_OTHER_MOTORIZED_PER_KM_2026', ...Y,
    legalBasis: '§ 9 Abs. 1 S. 3 Nr. 4a S. 2 EStG i. V. m. § 5 Abs. 1 BRKG',
    shortTitle: 'Kilometersatz andere motorbetriebene Fahrzeuge',
    description: 'Pauschaler Kilometersatz je gefahrenem Kilometer (z. B. Motorrad, Motorroller).',
    status: 'VERIFIED',
    sources: [{ title: '§ 5 BRKG', ref: 'BRKG § 5 Abs. 1', url: 'https://www.gesetze-im-internet.de/brkg_2005/__5.html' }],
    params: { centsPerKm: 20 },
  },

  TRAVEL_ACTUAL_COSTS: {
    ruleId: 'TRAVEL_ACTUAL_COSTS_2026', ...Y,
    legalBasis: '§ 9 Abs. 1 S. 3 Nr. 4a S. 1 EStG',
    shortTitle: 'Tatsächliche Fahrtkosten',
    description:
      'ÖPNV, Bahn, Taxi, Mietwagen, Flug sowie Fahrrad (für Fahrräder sieht das BRKG keinen pauschalen Kilometersatz vor): Ansatz der tatsächlichen Kosten.',
    status: 'VERIFIED',
    sources: [BMF_REISEKOSTEN_2020],
    params: {},
  },

  DEUTSCHLANDTICKET_AMORTIZATION: {
    ruleId: 'DEUTSCHLANDTICKET_AMORTIZATION_2026', ...Y,
    legalBasis: '§ 9 Abs. 1 S. 3 Nr. 4a S. 1 EStG; Aufteilungsgebot § 12 Nr. 1 EStG',
    shortTitle: 'Deutschlandticket – Amortisationsvergleich',
    description:
      'Je Monat wird der niedrigere Betrag aus Ticketpreis und Summe der Einzelfahrpreise der beruflichen ÖPNV-Fahrten angesetzt. ' +
      'Beraterpraxis ohne ausdrückliche Norm; entschieden vom Nutzer.',
    status: 'PRACTICE',
    sources: [],
    params: {},
  },

  MEAL_ALLOWANCE_DOMESTIC: {
    ruleId: 'MEAL_ALLOWANCE_DOMESTIC_2026', ...Y,
    legalBasis: '§ 9 Abs. 4a S. 3 EStG',
    shortTitle: 'Verpflegungspauschalen Inland',
    description:
      '28 € je Kalendertag mit 24 h Abwesenheit; 14 € für An- und Abreisetag einer mehrtägigen Auswärtstätigkeit mit Übernachtung ' +
      '(ohne Mindestdauer) sowie bei eintägiger Abwesenheit von MEHR als 8 Stunden. Mitternachtsübergreifend ohne Übernachtung: ' +
      '14 € für den Tag mit dem überwiegenden Teil der insgesamt mehr als 8 Stunden.',
    status: 'VERIFIED',
    sources: [BMF_REISEKOSTEN_2020],
    params: { fullDayCents: 2800, partialDayCents: 1400, minAbsenceMinutesExclusive: 8 * 60 },
  },

  MEAL_ALLOWANCE_FOREIGN: {
    ruleId: 'MEAL_ALLOWANCE_FOREIGN_2026', ...Y,
    legalBasis: '§ 9 Abs. 4a S. 5 EStG',
    shortTitle: 'Verpflegungspauschalen Ausland',
    description: 'Länderweise Pauschbeträge laut BMF-Schreiben vom 05.12.2025. Tabelle ist noch zu importieren.',
    status: 'OPEN',
    sources: [{
      title: 'BMF-Schreiben Auslandsreisekosten ab 1.1.2026',
      ref: 'BMF v. 05.12.2025',
      url: 'https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Lohnsteuer/2025-12-05-steuerliche-behandlung-reisekosten-2026.pdf',
    }],
    /** country → { fullDayCents, partialDayCents }; bewusst leer bis zum geprüften Import */
    params: { table: {} as Record<string, { fullDayCents: number; partialDayCents: number }> },
  },

  MEAL_REDUCTION: {
    ruleId: 'MEAL_REDUCTION_2026', ...Y,
    legalBasis: '§ 9 Abs. 4a S. 8–10 EStG',
    shortTitle: 'Kürzung bei gestellten Mahlzeiten',
    description:
      'Kürzung um 20 % (Frühstück) bzw. je 40 % (Mittag-/Abendessen) der Pauschale für 24 h Abwesenheit; ' +
      'nur bei Gestellung durch den Dienstherrn oder auf dessen Veranlassung; Zuzahlungen mindern die Kürzung; nicht unter 0 €.',
    status: 'VERIFIED',
    sources: [BMF_REISEKOSTEN_2020],
    params: { breakfastPct: 20, lunchPct: 40, dinnerPct: 40 },
  },

  THREE_MONTH_RULE: {
    ruleId: 'THREE_MONTH_RULE_2026', ...Y,
    legalBasis: '§ 9 Abs. 4a S. 6–7 EStG; BMF v. 25.11.2020 Rz. 52 ff.',
    shortTitle: 'Dreimonatsfrist',
    description:
      'Beschränkung der Verpflegungspauschalen auf die ersten drei Monate einer längerfristigen Tätigkeit an derselben Tätigkeitsstätte. ' +
      'Längerfristig erst ab Tätigkeit an mindestens drei Tagen pro Woche; Unterbrechung von mindestens vier Wochen (Grund unerheblich) ' +
      'lässt die Frist neu beginnen; Ex-post-Betrachtung. Nach Fristablauf ist die Tätigkeitszeit an diesem Ort von der Abwesenheitszeit abzuziehen.',
    status: 'VERIFIED',
    sources: [BMF_REISEKOSTEN_2020],
    params: { minDaysPerWeek: 3, interruptionDays: 28, months: 3 },
  },

  ACCOMMODATION: {
    ruleId: 'ACCOMMODATION_2026', ...Y,
    legalBasis: '§ 9 Abs. 1 S. 3 Nr. 5a EStG; R 9.7 Abs. 1, 2 LStR',
    shortTitle: 'Übernachtungskosten',
    description:
      'Werbungskosten nur in Höhe der tatsächlichen Kosten (20-€-Pauschale gilt nur für die Arbeitgebererstattung, R 9.7 Abs. 3 LStR). ' +
      'Frühstück gehört nicht zu den Übernachtungskosten; bei Gesamtpreis ohne feststellbaren Frühstückspreis Kürzung um 20 % ' +
      '(Mittag-/Abendessen je 40 %) der für den Unterkunftsort maßgebenden 24-h-Verpflegungspauschale.',
    status: 'VERIFIED',
    sources: [{ title: 'R 9.7 LStR', ref: 'LStR 2023 R 9.7' }, BMF_REISEKOSTEN_2020],
    params: { breakfastPct: 20, lunchPct: 40, dinnerPct: 40 },
  },

  TRAVEL_INCIDENTAL: {
    ruleId: 'TRAVEL_INCIDENTAL_2026', ...Y,
    legalBasis: '§ 9 Abs. 1 S. 1 EStG; R 9.8 LStR',
    shortTitle: 'Reisenebenkosten',
    description: 'Parkgebühren, Maut u. Ä. bei Auswärtstätigkeit in tatsächlicher Höhe.',
    status: 'VERIFIED',
    sources: [BMF_REISEKOSTEN_2020],
    params: {},
  },

  GWG_IMMEDIATE: {
    ruleId: 'GWG_IMMEDIATE_2026', ...Y,
    legalBasis: '§ 9 Abs. 1 S. 3 Nr. 7 S. 2 i. V. m. § 6 Abs. 2 EStG; R 9.12 S. 1 LStR',
    shortTitle: 'Geringwertige Arbeitsmittel',
    description:
      'Sofortabzug der Anschaffungskosten einschließlich Umsatzsteuer, wenn die Kosten OHNE Umsatzsteuer 800 € nicht übersteigen.',
    status: 'VERIFIED',
    sources: [{ title: 'R 9.12 LStR', ref: 'LStR 2023 R 9.12 S. 1' }],
    params: { netThresholdCents: 80000 },
  },

  COMPUTER_ONE_YEAR: {
    ruleId: 'COMPUTER_ONE_YEAR_2026', ...Y,
    legalBasis: '§ 7 Abs. 1 EStG; BMF v. 22.02.2022 Rz. 1, 1.3, 1.4, 2, 5',
    shortTitle: 'Computerhardware und Software – Nutzungsdauer 1 Jahr',
    description:
      'Betriebsgewöhnliche Nutzungsdauer 1 Jahr für Computerhardware inkl. Peripherie und Betriebs-/Anwendersoftware; gilt auch bei ' +
      'Überschusseinkünften; nicht beanstandet wird die volle Abschreibung im Anschaffungsjahr.',
    status: 'VERIFIED',
    sources: [{
      title: 'BMF-Schreiben Nutzungsdauer Computerhardware und Software',
      ref: 'BMF v. 22.02.2022, IV C 3 – S 2190/21/10002 :025, BStBl I 2022 S. 187',
      url: 'https://esth.bundesfinanzministerium.de/esth/2022/C-Anhaenge/Anhang-01/V/anhang-1-V.html',
    }],
    params: {},
  },

  DEPRECIATION_LINEAR: {
    ruleId: 'DEPRECIATION_LINEAR_2026', ...Y,
    legalBasis: '§ 9 Abs. 1 S. 3 Nr. 7 S. 1 i. V. m. § 7 Abs. 1 S. 1, 4 EStG; R 9.12 S. 2 LStR',
    shortTitle: 'Lineare AfA',
    description:
      'Verteilung der Anschaffungskosten (inkl. USt) auf die Nutzungsdauer; im Anschaffungsjahr zeitanteilig nach vollen Monaten ' +
      '(Anschaffungsmonat zählt mit). Nutzungsdauer aus der amtlichen AfA-Tabelle AV – wird nicht vorbelegt.',
    status: 'VERIFIED',
    sources: [{ title: 'R 9.12 LStR', ref: 'LStR 2023 R 9.12 S. 2' }],
    params: {},
  },

  HOME_OFFICE_DAY: {
    ruleId: 'HOME_OFFICE_DAY_2026', ...Y,
    legalBasis: '§ 4 Abs. 5 S. 1 Nr. 6c i. V. m. § 9 Abs. 5 S. 1 EStG; BMF v. 15.08.2023',
    shortTitle: 'Tagespauschale häusliche Tätigkeit',
    description:
      '6 € je Kalendertag, höchstens 1.260 € (210 Tage). S. 1: überwiegende Tätigkeit in der Wohnung und keine erste Tätigkeitsstätte aufgesucht. ' +
      'S. 2: Steht dauerhaft kein anderer Arbeitsplatz zur Verfügung, genügt Tätigwerden in der Wohnung – auch wenn am selben Tag ' +
      'auswärts gearbeitet wird. Ausgeschlossen, soweit ein Abzug nach Nr. 6b (Arbeitszimmer) vorgenommen wird.',
    status: 'VERIFIED',
    sources: [{ title: 'BMF-Schreiben häusliches Arbeitszimmer / Tagespauschale', ref: 'BMF v. 15.08.2023 (Fundstelle BStBl vor Release nachtragen)' }],
    params: { perDayCents: 600, maxDays: 210, maxCents: 126000 },
  },

  HOME_OFFICE_ROOM: {
    ruleId: 'HOME_OFFICE_ROOM_2026', ...Y,
    legalBasis: '§ 4 Abs. 5 S. 1 Nr. 6b i. V. m. § 9 Abs. 5 S. 1 EStG',
    shortTitle: 'Häusliches Arbeitszimmer',
    description:
      'Nur wenn das Arbeitszimmer den Mittelpunkt der gesamten beruflichen Betätigung bildet: tatsächliche Kosten oder ' +
      'Jahrespauschale 1.260 €, gekürzt um 1/12 je vollem Monat ohne Voraussetzungen.',
    status: 'VERIFIED',
    sources: [{ title: 'BMF-Schreiben häusliches Arbeitszimmer / Tagespauschale', ref: 'BMF v. 15.08.2023 (Fundstelle BStBl vor Release nachtragen)' }],
    params: { annualFlatCents: 126000 },
  },

  TELECOM: {
    ruleId: 'TELECOM_2026', ...Y,
    legalBasis: '§ 9 Abs. 1 S. 1 EStG; R 9.1 Abs. 5 LStR',
    shortTitle: 'Telekommunikationsaufwendungen',
    description:
      'Einzelnachweis des beruflichen Anteils (repräsentativer Dreimonatszeitraum) oder vereinfacht 20 % des Rechnungsbetrags, ' +
      'höchstens 20 € monatlich; alternativ Durchschnitt eines repräsentativen Dreimonatszeitraums für das ganze Jahr.',
    status: 'VERIFIED',
    sources: [{ title: 'R 9.1 Abs. 5 LStR', ref: 'LStR 2023 R 9.1 Abs. 5 S. 2–6' }],
    params: { flatPct: 20, flatMaxPerMonthCents: 2000 },
  },

  GENERAL_EXPENSES: {
    ruleId: 'GENERAL_EXPENSES_2026', ...Y,
    legalBasis: '§ 9 Abs. 1 S. 1, S. 3 Nr. 3 EStG',
    shortTitle: 'Sonstige Werbungskosten',
    description: 'Fortbildung, Fachliteratur, Berufsverbände, Bewerbungen u. a. in tatsächlicher Höhe, soweit beruflich veranlasst.',
    status: 'VERIFIED',
    sources: [],
    params: {},
  },

  REIMBURSEMENT_OFFSET: {
    ruleId: 'REIMBURSEMENT_OFFSET_2026', ...Y,
    legalBasis: '§ 3 Nr. 13, 16 EStG; § 3c Abs. 1 EStG',
    shortTitle: 'Minderung durch steuerfreie Erstattungen',
    description: 'Steuerfreie Erstattungen mindern den Werbungskostenabzug des jeweiligen Vorgangs.',
    status: 'VERIFIED',
    sources: [],
    params: {},
  },

  EMPLOYEE_ALLOWANCE: {
    ruleId: 'EMPLOYEE_ALLOWANCE_2026', ...Y,
    legalBasis: '§ 9a S. 1 Nr. 1 Buchst. a EStG',
    shortTitle: 'Arbeitnehmer-Pauschbetrag',
    description: 'Wird angesetzt, wenn keine höheren Werbungskosten nachgewiesen werden. Nur Vergleichsanzeige.',
    status: 'VERIFIED',
    sources: [],
    params: { cents: 123000 },
  },
} satisfies Record<string, TaxRule<any>>;

export type Rules2026 = typeof RULES_2026;

/** Verwaltungs-/Beraterpraxis: nur Anzeige im Steuer-Check, keine automatische Berechnung. */
export const PRACTICE_FLATS_2026 = [
  {
    id: 'ACCOUNT_FEES', label: 'Kontoführungsgebühren', amountCents: 1600, unit: 'pro Jahr',
    origin: 'Verwaltungspraxis, keine gesetzliche Grundlage',
    meaning: 'Abgeltung des beruflichen Anteils der Kontoführung (Gehaltseingang). Wird regelmäßig ohne Nachweis akzeptiert; kein Anspruch.',
  },
  {
    id: 'APPLICATION_FOLDER', label: 'Bewerbung (Mappe / online)', amountCents: 850, altAmountCents: 250, unit: 'je Bewerbung',
    origin: 'Schätzungen aus der Finanzgerichtspraxis, nicht bindend',
    meaning: 'Für Bewerbungen, wenn Einzelbelege fehlen. Das Finanzamt kann Nachweise verlangen.',
  },
  {
    id: 'EQUIPMENT_NO_RECEIPT', label: 'Arbeitsmittel ohne Belege', amountCents: 11000, unit: 'pro Jahr',
    origin: 'Informelle Nichtbeanstandung einzelner Finanzämter, keine Rechtsgrundlage',
    meaning: 'Wird nur als Information angezeigt und nie eingerechnet.',
    neverApplied: true,
  },
] as const;
