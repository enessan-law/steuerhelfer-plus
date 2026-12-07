/**
 * Domainmodell. Grundsatz: Gespeichert werden nur TATSACHEN und ausdrücklich
 * bestätigte RECHTSANNAHMEN. Steuerliche Beträge werden nie gespeichert, sondern
 * von der Tax Engine deterministisch abgeleitet.
 */
import type { Cents } from './money';
import type { IsoDate, IsoInstant } from './time';

export type Id = string;
export type TriState = 'YES' | 'NO' | 'UNKNOWN';

// ── Stammdaten ──────────────────────────────────────────────
export interface UserProfile {
  id: Id;
  name: string;
  homeLocationId: Id;
  taxYear: 2026;
}

export type LocationKind = 'HOME' | 'COURT' | 'AUTHORITY' | 'LAW_FIRM' | 'AG_VENUE' | 'LIBRARY' | 'REPETITORIUM' | 'OTHER';

export interface Location {
  id: Id;
  label: string;
  address?: string;
  kind: LocationKind;
  /** ISO-3166-Alpha-2; 'DE' = Inland */
  country: string;
}

export type StationType = 'EINFUEHRUNG' | 'ZIVIL' | 'STRAF' | 'VERWALTUNG' | 'ANWALT' | 'WAHL';

export interface Station {
  id: Id;
  type: StationType;
  label: string;
  from: IsoDate;
  to: IsoDate;
  trainingLocationId?: Id;
  /**
   * § 4 Abs. 5 S. 1 Nr. 6c S. 2 EStG: Steht für die Tätigkeit dauerhaft kein anderer
   * (für büromäßige Arbeiten geeigneter) Arbeitsplatz zur Verfügung?
   * Tatsachenfrage je Station – wird vom Nutzer beantwortet.
   */
  otherWorkplaceAvailable: TriState;
}

export type VehicleKind = 'CAR' | 'MOTORBIKE' | 'OTHER_MOTORIZED';
export interface Vehicle { id: Id; label: string; kind: VehicleKind; }

/** Distanz/Fahrpreis je Ortspaar (gerichtete Kante), einmal erfasst, wiederverwendet. */
export interface RouteEntry {
  fromLocationId: Id;
  toLocationId: Id;
  routedKm?: number;
  manualKm?: number;             // Vorrang vor routedKm; UI zeigt „Manuell angepasste Entfernung“
  source?: 'ROUTED' | 'MANUAL';
  /** Einzelfahrpreis ÖPNV (für den Deutschlandticket-Amortisationsvergleich) */
  singleFareCents?: Cents;
}

// ── Rechtsannahmen (versioniert, zeitraumbezogen) ───────────
export type FirstWorkplaceAssumption = { kind: 'NONE' } | { kind: 'LOCATION'; locationId: Id };

export interface LegalAssumptions {
  firstWorkplace: {
    value: FirstWorkplaceAssumption;
    validFrom: IsoDate;
    validUntil: IsoDate;
    rationale: string;
    confirmedByUser: boolean;
  };
  /**
   * Dreimonatsfrist: vom Nutzer BESTÄTIGTER Fristablauf je Tätigkeitsort.
   * Die Engine erkennt nur Kandidaten (Warnung); gekürzt wird erst nach Bestätigung.
   */
  threeMonthExpiries: { locationId: Id; expiredFrom: IsoDate; confirmedByUser: true }[];
  /** Häusliches Arbeitszimmer = Mittelpunkt der gesamten Tätigkeit (je Monat 'YYYY-MM'). */
  homeOfficeCenterMonths: string[];
}

// ── Tagesablauf ─────────────────────────────────────────────
export type TransportMode =
  | 'CAR' | 'MOTORBIKE' | 'BICYCLE' | 'PUBLIC_TRANSPORT' | 'TRAIN' | 'DEUTSCHLANDTICKET'
  | 'TAXI' | 'RENTAL_CAR' | 'FLIGHT' | 'WALK' | 'OTHER';

export type BusinessTripStatus = 'ORDERED' | 'NOT_ORDERED' | 'NOT_REQUIRED' | 'UNKNOWN';

interface EventBase { id: Id; }

export interface LeaveHomeEvent extends EventBase { type: 'LEAVE_HOME'; at: IsoInstant; }
export interface ArriveHomeEvent extends EventBase { type: 'ARRIVE_HOME'; at: IsoInstant; }

export interface TripEvent extends EventBase {
  type: 'TRIP';
  start: IsoInstant;
  end?: IsoInstant;
  fromLocationId: Id;
  toLocationId: Id;
  mode: TransportMode;
  vehicleId?: Id;
  /** Tatsächlich gefahrene km, falls abweichend von der RouteEntry (z. B. Umleitung) */
  actualKmOverride?: number;
  businessTripStatus: BusinessTripStatus;
  /** Tatsächliche Kosten dieser Fahrt (Ticket, Taxi …) */
  costCents?: Cents;
}

export interface StayEvent extends EventBase {
  type: 'STAY';
  locationId: Id;
  stationId?: Id;
  activity: string;
  start: IsoInstant;
  end: IsoInstant;
}

/** Berufliche Tätigkeit in der Wohnung (Grundlage der Tagespauschale). */
export interface WorkAtHomeEvent extends EventBase {
  type: 'WORK_AT_HOME';
  date: IsoDate;
  /** Nur relevant für § 4 Abs. 5 S. 1 Nr. 6c S. 1: vom Nutzer bestätigt, nicht berechnet. */
  predominantlyAtHome?: boolean;
}

export type MealType = 'BREAKFAST' | 'LUNCH' | 'DINNER';
export interface ProvidedMealEvent extends EventBase {
  type: 'PROVIDED_MEAL';
  date: IsoDate;
  meal: MealType;
  /** Nur Gestellung durch Dienstherrn bzw. auf dessen Veranlassung durch Dritte kürzt (§ 9 Abs. 4a S. 8 EStG). */
  providedBy: 'EMPLOYER_OR_ON_BEHALF' | 'OTHER_THIRD_PARTY';
  copaymentCents?: Cents;
}

export interface OvernightEvent extends EventBase {
  type: 'OVERNIGHT';
  night: IsoDate;                 // Datum des Abends
  locationId: Id;
  accommodation: 'HOTEL' | 'HOLIDAY_FLAT' | 'OTHER_PAID' | 'PRIVATE';
  costCents: Cents;
  breakfast: 'NOT_INCLUDED' | 'INCLUDED_PRICE_KNOWN' | 'INCLUDED_PRICE_UNKNOWN';
  breakfastPriceCents?: Cents;
  otherMealsIncludedUnknownPrice?: ('LUNCH' | 'DINNER')[];
  receipt: boolean;
}

export type TimelineEvent =
  | LeaveHomeEvent | ArriveHomeEvent | TripEvent | StayEvent
  | WorkAtHomeEvent | ProvidedMealEvent | OvernightEvent;

// ── Ausgaben, Anlagegüter, Erstattungen ─────────────────────
export type ExpenseCategory =
  | 'TRAVEL_INCIDENTAL'   // Parken, Maut, Gepäck (Reisenebenkosten)
  | 'TRAINING'            // Fortbildung
  | 'LITERATURE'
  | 'WORK_EQUIPMENT_SMALL'
  | 'PROFESSIONAL_ASSOC'
  | 'APPLICATION'
  | 'TAX_ADVICE'
  | 'OTHER';

export interface Expense {
  id: Id;
  date: IsoDate;
  category: ExpenseCategory;
  description: string;
  provider?: string;
  grossCents: Cents;
  businessReason: string;
  businessSharePct: number;       // 0–100, vom Nutzer
  linkedEventIds?: Id[];
  receipt: boolean;
}

export type AssetCategory =
  | 'COMPUTER_HARDWARE'   // BMF 22.02.2022 Rz. 2 (inkl. Peripherie)
  | 'SOFTWARE'            // BMF 22.02.2022 Rz. 5
  | 'SMARTPHONE'          // nicht im BMF-Katalog → allgemeine Regeln
  | 'FURNITURE' | 'BOOKS' | 'OTHER';

export interface Asset {
  id: Id;
  name: string;
  category: AssetCategory;
  purchaseDate: IsoDate;
  netCents: Cents;
  vatCents: Cents;
  businessUsePct: number;
  /** Pflicht außerhalb der Sofortabzugsfälle; Quelle: amtliche AfA-Tabelle AV */
  usefulLifeMonths?: number;
}

export interface TelecomBill {
  id: Id;
  month: string;               // YYYY-MM
  kind: 'INTERNET' | 'MOBILE' | 'LANDLINE' | 'COMBINED';
  grossCents: Cents;
}

export type TelecomMethod =
  | { kind: 'FLAT_20_PCT' }                                   // R 9.1 Abs. 5 S. 4 LStR
  | { kind: 'FLAT_20_PCT_AVG_3M'; months: [string, string, string] } // R 9.1 Abs. 5 S. 5 LStR
  | { kind: 'PROVEN_SHARE'; businessSharePct: number };        // R 9.1 Abs. 5 S. 2 LStR

export interface HomeOfficeRoomData {
  totalAreaSqm: number;
  roomAreaSqm: number;
  /** Jährliche raumbezogene Kosten (Miete inkl. NK, Heizung, Strom …) – ohne Doppelzählung */
  annualCostsCents: Cents;
}

export type ReimbursementTarget =
  | { kind: 'TRIP'; eventId: Id }
  | { kind: 'OVERNIGHT'; eventId: Id }
  | { kind: 'MEAL_ALLOWANCE'; date: IsoDate }
  | { kind: 'EXPENSE'; expenseId: Id }
  | { kind: 'ASSET'; assetId: Id }
  | { kind: 'TELECOM'; month: string }
  | { kind: 'DEUTSCHLANDTICKET'; month: string };

export interface Reimbursement {
  id: Id;
  payer: 'DIENSTHERR' | 'OTHER';
  type: 'TRAVEL_BAYRKG' | 'SEPARATION_ALLOWANCE' | 'OTHER';
  date: IsoDate;
  amountCents: Cents;
  taxFree: TriState;
  target: ReimbursementTarget;
}

export interface DeutschlandticketMonth { month: string; priceCents: Cents; }

// ── Gesamtdatenbestand eines Steuerjahres ───────────────────
export interface TaxYearData {
  year: 2026;
  profile: UserProfile;
  locations: Location[];
  stations: Station[];
  vehicles: Vehicle[];
  routes: RouteEntry[];
  assumptions: LegalAssumptions;
  events: TimelineEvent[];
  expenses: Expense[];
  assets: Asset[];
  telecomBills: TelecomBill[];
  telecomMethod?: TelecomMethod;
  homeOfficeRoom?: HomeOfficeRoomData;
  deutschlandticket: DeutschlandticketMonth[];
  reimbursements: Reimbursement[];
}
