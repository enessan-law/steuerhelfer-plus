import type { IsoDate } from '../domain/time';

export type RuleStatus =
  | 'VERIFIED'              // am Primärtext / amtlicher Quelle geprüft
  | 'USER_DECISION'         // Rechtsauffassung vom Nutzer festgelegt
  | 'PRACTICE'              // Verwaltungs-/Beraterpraxis ohne Norm – nur Anzeige bzw. ausdrücklich gekennzeichnet
  | 'OPEN';                 // OPEN_LEGAL_QUESTION – wird nicht als sichere Regel angewendet

export interface Source {
  title: string;
  ref: string;              // Fundstelle, z. B. „BStBl I 2022 S. 187“
  url?: string;
}

export interface TaxRule<P = Record<string, unknown>> {
  ruleId: string;
  validFrom: IsoDate;
  validUntil: IsoDate;
  legalBasis: string;
  shortTitle: string;
  description: string;
  status: RuleStatus;
  sources: Source[];
  params: P;
}
