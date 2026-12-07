import type { SyncStatus } from './sync';
import type {
  BusinessTripStatus, LocationKind, MealType, StationType, TransportMode, TriState, VehicleKind,
} from '../domain/types';
import type { IconName } from './icons';

export const MODE_LABEL: Record<TransportMode, string> = {
  CAR: 'Eigener Pkw',
  MOTORBIKE: 'Eigenes Motorrad',
  BICYCLE: 'Fahrrad',
  PUBLIC_TRANSPORT: 'ÖPNV (Einzelticket)',
  TRAIN: 'Bahn',
  DEUTSCHLANDTICKET: 'Deutschlandticket',
  TAXI: 'Taxi',
  RENTAL_CAR: 'Mietwagen',
  FLIGHT: 'Flug',
  WALK: 'Zu Fuß',
  OTHER: 'Sonstiges',
};

export const MODE_ICON: Record<TransportMode, IconName> = {
  CAR: 'car', MOTORBIKE: 'car', BICYCLE: 'bike', PUBLIC_TRANSPORT: 'train', TRAIN: 'train',
  DEUTSCHLANDTICKET: 'train', TAXI: 'car', RENTAL_CAR: 'car', FLIGHT: 'plane', WALK: 'walk', OTHER: 'pin',
};

/** Verkehrsmittel, bei denen tatsächliche Kosten je Fahrt erfasst werden. */
export const MODES_WITH_COST: TransportMode[] = ['PUBLIC_TRANSPORT', 'TRAIN', 'TAXI', 'RENTAL_CAR', 'FLIGHT', 'OTHER', 'BICYCLE'];
/** Verkehrsmittel mit Kilometersatz (Entfernung erforderlich). */
export const MODES_WITH_KM: TransportMode[] = ['CAR', 'MOTORBIKE'];

export const LOCATION_KIND_LABEL: Record<LocationKind, string> = {
  HOME: 'Wohnung',
  COURT: 'Gericht',
  AUTHORITY: 'Behörde / Staatsanwaltschaft',
  LAW_FIRM: 'Kanzlei',
  AG_VENUE: 'Arbeitsgemeinschaft',
  LIBRARY: 'Bibliothek',
  REPETITORIUM: 'Repetitorium / Kurs',
  OTHER: 'Sonstiger Ort',
};

export const STATION_TYPE_LABEL: Record<StationType, string> = {
  EINFUEHRUNG: 'Einführungslehrgang',
  ZIVIL: 'Zivilstation',
  STRAF: 'Strafstation',
  VERWALTUNG: 'Verwaltungsstation',
  ANWALT: 'Anwaltsstation',
  WAHL: 'Wahlstation',
};

export const VEHICLE_KIND_LABEL: Record<VehicleKind, string> = {
  CAR: 'Pkw (Kraftwagen)',
  MOTORBIKE: 'Motorrad / Motorroller',
  OTHER_MOTORIZED: 'Anderes motorbetriebenes Fahrzeug',
};

export const TRISTATE_LABEL: Record<TriState, string> = { YES: 'Ja', NO: 'Nein', UNKNOWN: 'Unbekannt' };

export const TRIP_STATUS_LABEL: Record<BusinessTripStatus, string> = {
  ORDERED: 'angeordnet/genehmigt',
  NOT_ORDERED: 'nicht angeordnet/genehmigt',
  NOT_REQUIRED: 'nicht erforderlich',
  UNKNOWN: 'unbekannt',
};

export const MEAL_LABEL: Record<MealType, string> = { BREAKFAST: 'Frühstück', LUNCH: 'Mittagessen', DINNER: 'Abendessen' };

export const STATUS_TEXT = {
  OK: 'berechnet',
  NEEDS_INPUT: 'Angaben fehlen',
  OPEN_LEGAL_QUESTION: 'rechtlich offen',
} as const;

export const TRIP_DOC_HINT =
  'Hinweis: Bei einer Dienstreise können die dienstrechtlichen Voraussetzungen bzw. eine entsprechende Anordnung/Genehmigung des Dienstherrn relevant sein. Bewahre die entsprechenden Unterlagen auf.';

export const RECEIPT_HINT =
  'Hinweis: Bewahre die entsprechenden Rechnungen, Aufzeichnungen und sonstigen Nachweise auf. Die Anwendung ersetzt keine steuerliche Beleg-/Nachweisführung.';

export const SYNC_TEXT: Record<SyncStatus, string> = {
  loading: 'Lade …',
  synced: 'In der Cloud gespeichert',
  pending: 'Änderungen werden gespeichert …',
  saving: 'Speichere in der Cloud …',
  offline: 'Offline – auf diesem Gerät gespeichert',
  conflict: 'Konflikt zwischen Geräten',
  error: 'Synchronisierung gestört',
  local: 'Gastmodus – nur auf diesem Gerät',
};
