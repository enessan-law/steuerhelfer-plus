/**
 * Öffentliche API der Tax Engine. Rein funktional, ohne UI- oder DB-Abhängigkeit.
 */
import { sum, type Cents } from '../domain/money';
import type { TaxYearData } from '../domain/types';
import { RULES_2026 } from '../rules/2026';
import { calculateAccommodation } from './accommodation';
import { calculateEquipment, type DepreciationSchedule } from './equipment';
import { calculateGeneralExpenses, calculateTelecom } from './expenses';
import { calculateHomeOfficeDays, calculateHomeOfficeRoom } from './homeOffice';
import { calculateMealAllowances } from './mealAllowance';
import { CATEGORY_LABEL, merge, type Category, type LineItem, type Warning } from './result';
import { detectThreeMonthCandidates } from './threeMonth';
import { calculateTravelExpenses } from './travel';

export interface CategoryTotal {
  category: Category;
  label: string;
  deductibleCents: Cents;
  openItems: number;
  items: LineItem[];          // Drill-down: welche Vorgänge ergeben diesen Betrag?
}

export interface AnnualResult {
  year: 2026;
  categories: CategoryTotal[];
  totalCents: Cents;
  employeeAllowanceCents: Cents;
  exceedsAllowance: boolean;
  warnings: Warning[];
  schedules: DepreciationSchedule[];
  assumptionNote: string;
}

const ORDER: Category[] = ['TRAVEL', 'MEALS', 'ACCOMMODATION', 'EQUIPMENT', 'DEPRECIATION', 'TRAINING', 'HOME_OFFICE', 'TELECOM', 'OTHER'];

export function calculateAnnualExpenses(data: TaxYearData): AnnualResult {
  if (data.assumptions.firstWorkplace.value.kind !== 'NONE') {
    throw new Error('Version 1 unterstützt ausschließlich die Rechtsannahme „keine erste Tätigkeitsstätte“.');
  }
  const eq = calculateEquipment(data);
  const three = detectThreeMonthCandidates(data);
  const out = merge(
    calculateTravelExpenses(data),
    calculateMealAllowances(data),
    calculateAccommodation(data),
    eq,
    calculateGeneralExpenses(data),
    calculateTelecom(data),
    calculateHomeOfficeDays(data),
    calculateHomeOfficeRoom(data),
    { items: [], warnings: three.warnings },
  );

  const categories = ORDER.map(category => {
    const items = out.items.filter(i => i.category === category);
    return {
      category, label: CATEGORY_LABEL[category], items,
      deductibleCents: sum(items.filter(i => i.status === 'OK').map(i => i.deductibleCents)),
      openItems: items.filter(i => i.status !== 'OK').length,
    };
  });
  const totalCents = sum(categories.map(c => c.deductibleCents));
  const allowance = RULES_2026.EMPLOYEE_ALLOWANCE.params.cents;

  return {
    year: 2026, categories, totalCents,
    employeeAllowanceCents: allowance,
    exceedsAllowance: totalCents > allowance,
    warnings: dedupe(out.warnings),
    schedules: eq.schedules,
    assumptionNote: RULES_2026.FIRST_WORKPLACE_ASSUMPTION.description,
  };
}

const dedupe = (ws: Warning[]) => {
  const seen = new Set<string>();
  return ws.filter(w => {
    const k = w.code + w.message;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

export { calculateMealAllowances, calculateTravelExpenses, calculateAccommodation, calculateEquipment, calculateHomeOfficeDays, calculateHomeOfficeRoom, calculateTelecom, calculateGeneralExpenses, detectThreeMonthCandidates };
