# Rechtsmatrix 2026 – Verifikationsprotokoll (Stand 23.09.2026)

Status: **VERIFIED** = an Gesetz, LStR/LStH oder BMF-Schreiben geprüft · **USER_DECISION** = vom Nutzer festgelegte Rechtsauffassung · **PRACTICE** = Praxis ohne Norm · **OPEN** = wird nicht berechnet.

| Regel (ruleId) | Rechtsgrundlage | Wert | Status | Geprüft an |
|---|---|---|---|---|
| FIRST_WORKPLACE_ASSUMPTION_2026 | § 9 Abs. 4 EStG | keine erste Tätigkeitsstätte | USER_DECISION | – (ungeklärt; Nutzerentscheidung) |
| TRAVEL_CAR_PER_KM_2026 | § 9 Abs. 1 S. 3 Nr. 4a S. 2 EStG i. V. m. § 5 Abs. 2 BRKG | 0,30 €/gefahrener km | VERIFIED | § 5 BRKG (gesetze-im-internet.de) |
| TRAVEL_OTHER_MOTORIZED_PER_KM_2026 | § 9 Abs. 1 S. 3 Nr. 4a S. 2 EStG i. V. m. § 5 Abs. 1 BRKG | 0,20 €/km | VERIFIED | § 5 BRKG |
| TRAVEL_ACTUAL_COSTS_2026 | § 9 Abs. 1 S. 3 Nr. 4a S. 1 EStG | tatsächliche Kosten; Fahrrad ohne Kilometersatz | VERIFIED | BMF 25.11.2020; BRKG enthält keinen Fahrrad-Satz |
| DEUTSCHLANDTICKET_AMORTIZATION_2026 | § 9 Abs. 1 S. 3 Nr. 4a EStG; § 12 Nr. 1 EStG | min(Ticket, Σ Einzelfahrpreise) je Monat | PRACTICE | Beraterpraxis; Nutzerentscheidung |
| MEAL_ALLOWANCE_DOMESTIC_2026 | § 9 Abs. 4a S. 3 EStG | 28 € / 14 €; > 8 h; Nachtregel | VERIFIED | EStG; BMF 25.11.2020 Rz. 46–48 |
| MEAL_REDUCTION_2026 | § 9 Abs. 4a S. 8–10 EStG | 5,60 € / 11,20 € / 11,20 €; Zuzahlung mindert | VERIFIED | EStG; BMF 25.11.2020 |
| THREE_MONTH_RULE_2026 | § 9 Abs. 4a S. 6–7 EStG | ≥ 3 Tage/Woche; Neubeginn nach ≥ 4 Wochen; Abzug der Tätigkeitszeit nach Ablauf | VERIFIED | BMF 25.11.2020 Rz. 52–55 (LStH 2025 Anh. 25 III) |
| MEAL_ALLOWANCE_FOREIGN_2026 | § 9 Abs. 4a S. 5 EStG | Ländertabelle | OPEN | BMF 05.12.2025 – Import ausstehend |
| ACCOMMODATION_2026 | § 9 Abs. 1 S. 3 Nr. 5a EStG; R 9.7 Abs. 1, 2 LStR | nur tatsächliche Kosten; Frühstück 20 % / Mahlzeiten 40 % von 28 € bei Gesamtpreis | VERIFIED | R 9.7 LStR; 20-€-Pauschale nur AG-Erstattung (R 9.7 Abs. 3) |
| GWG_IMMEDIATE_2026 | § 9 Abs. 1 S. 3 Nr. 7 S. 2, § 6 Abs. 2 EStG; R 9.12 S. 1 LStR | netto ≤ 800 € → brutto sofort | VERIFIED | R 9.12 LStR |
| COMPUTER_ONE_YEAR_2026 | § 7 Abs. 1 EStG; BMF 22.02.2022 | ND 1 Jahr; voller Abzug im Anschaffungsjahr | VERIFIED | BMF 22.02.2022, BStBl I S. 187, Rz. 1.3, 1.4, 2 |
| DEPRECIATION_LINEAR_2026 | § 7 Abs. 1 S. 1, 4 EStG; R 9.12 S. 2 LStR | monatsgenau; ND aus AfA-Tabelle AV (Nutzereingabe) | VERIFIED | R 9.12 LStR |
| HOME_OFFICE_DAY_2026 | § 4 Abs. 5 S. 1 Nr. 6c EStG | 6 €/Tag, max. 210 Tage; S. 2 ohne „überwiegend“ | VERIFIED | EStG; BMF 15.08.2023 |
| HOME_OFFICE_ROOM_2026 | § 4 Abs. 5 S. 1 Nr. 6b EStG | 1.260 €, 1/12 je Monat ohne Voraussetzungen | VERIFIED | EStG; BMF 15.08.2023 |
| TELECOM_2026 | R 9.1 Abs. 5 LStR | 20 %, max. 20 €/Monat; Ø 3 Monate; Einzelnachweis | VERIFIED | R 9.1 Abs. 5 S. 2–6 LStR |
| REIMBURSEMENT_OFFSET_2026 | § 3 Nr. 13, 16, § 3c EStG | steuerfreie Erstattungen mindern | VERIFIED | EStG |
| EMPLOYEE_ALLOWANCE_2026 | § 9a S. 1 Nr. 1a EStG | 1.230 € (nur Vergleich) | VERIFIED | EStG |

## Bewusst nicht implementiert (OPEN oder nicht erforderlich)
- Auslandspauschalen (Import der BMF-Tabelle 05.12.2025 + Sonderregeln R 9.6 Abs. 3 LStR)
- Entfernungspauschale (nur relevant bei erster Tätigkeitsstätte – ausgeschlossen durch USER_DECISION)
- Kürzung auf 0 bei beruflichem Anteil < 10 %: nur Warnung, keine automatische Kürzung
- Nachtregel bei exakt gleichen Tagesanteilen → OPEN_LEGAL_QUESTION
- Fundstelle BStBl des BMF-Schreibens vom 15.08.2023 vor Release nachtragen

## Verhalten bei Unsicherheit
Posten mit Status NEEDS_INPUT oder OPEN_LEGAL_QUESTION fließen **nicht** in die Summen ein und werden als offene Punkte angezeigt.
