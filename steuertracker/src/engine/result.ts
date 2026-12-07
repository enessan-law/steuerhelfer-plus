import type { Cents } from '../domain/money';
import type { Id } from '../domain/types';

export type CalcStatus = 'OK' | 'NEEDS_INPUT' | 'OPEN_LEGAL_QUESTION';

export type WarningCode =
  | 'MISSING_INPUT'
  | 'THREE_MONTH_CANDIDATE'
  | 'FOREIGN_TABLE_MISSING'
  | 'MIDNIGHT_EQUAL_SPLIT'
  | 'LOW_BUSINESS_SHARE'
  | 'KEEP_RECEIPTS'
  | 'BUSINESS_TRIP_DOCS'
  | 'MANUAL_DISTANCE'
  | 'REIMBURSEMENT_TAX_STATUS_UNKNOWN'
  | 'ROOM_CENTER_NOT_CONFIRMED'
  | 'SMARTPHONE_NOT_IN_BMF_LIST'
  | 'CAP_REACHED';

export interface Warning {
  code: WarningCode;
  severity: 'WARN' | 'INFO';
  message: string;
  relatedIds?: Id[];
}

/** Ein nachvollziehbarer Einzelposten – Grundlage für Drill-down und Excel-Export. */
export interface LineItem {
  id: string;
  category: Category;
  date?: string;
  label: string;
  grossCents: Cents;          // Aufwand vor Erstattung
  reimbursedCents: Cents;     // steuerfreie Erstattung
  deductibleCents: Cents;     // verbleibender Werbungskostenbetrag
  status: CalcStatus;
  ruleIds: string[];
  trace: string[];            // Begründungsschritte in Klartext
  sourceIds: Id[];
}

export type Category =
  | 'TRAVEL' | 'MEALS' | 'ACCOMMODATION' | 'EQUIPMENT' | 'DEPRECIATION'
  | 'TRAINING' | 'HOME_OFFICE' | 'TELECOM' | 'OTHER';

export const CATEGORY_LABEL: Record<Category, string> = {
  TRAVEL: 'Reisekosten (Fahrten & Nebenkosten)',
  MEALS: 'Verpflegungsmehraufwand',
  ACCOMMODATION: 'Übernachtungen',
  EQUIPMENT: 'Arbeitsmittel (Sofortabzug)',
  DEPRECIATION: 'AfA',
  TRAINING: 'Fortbildung',
  HOME_OFFICE: 'Arbeitszimmer / Tagespauschale',
  TELECOM: 'Telefon / Internet',
  OTHER: 'Sonstige Werbungskosten',
};

export interface EngineOutput {
  items: LineItem[];
  warnings: Warning[];
}

export const merge = (...outs: EngineOutput[]): EngineOutput => ({
  items: outs.flatMap(o => o.items),
  warnings: outs.flatMap(o => o.warnings),
});
