import { LEGAL_SEED } from '../../../../server/company-type/legal-data.js';
import {
  activeCeiling,
  activeIndustries,
  activeSetupParts,
} from '../../../../server/features/project.js';
import {
  INDUSTRY_NEEDS,
  MODULES_BUILT,
  ScaleAnswerError,
  presetFor,
  readyIndustries,
  resolveScale,
  revenueBandsFor,
  type EmployeesBand,
  type Industry,
  type PeriodKind,
  type Preset,
  type RevenueBand,
  type ScaleResult,
  type ValuationMethod,
  type VatMethod,
} from '../../../../server/company-type/presets.js';
import type { Tone } from '#components/tone';

/**
 * What the person has answered on the three steps, and the pure rules that read it (docs/design/loai-cong-ty-plan.md, đợt 7 and 8).
 * The table of the law is `resolveScale` of the server, used here as it is, so the screen and the server cannot disagree; the server
 * works the type out again from the same answers and never trusts the screen's result.
 */

export interface Draft {
  readonly industries: readonly Industry[];
  readonly primary: Industry | null;
  readonly employees: EmployeesBand | null;
  readonly revenue: RevenueBand | null;
  readonly capitalOver3: boolean | null;
  readonly bookkeeper: 'app' | 'elsewhere';
  readonly regime: 'tt133' | 'tt99';
  readonly companyName: string;
  readonly taxId: string;
  readonly address: string;
  /** `YYYY-MM-DD`. */
  readonly start: string;
  /** Null until the person picks: the preset's choice stands. */
  readonly valuation: ValuationMethod | null;
  readonly period: PeriodKind | null;
  readonly vat: VatMethod | null;
  readonly foreign: boolean;
  /** The switches the person touched; the others follow the preset. */
  readonly parts: Readonly<Record<string, boolean>>;
}

export const emptyDraft = (today: Date = new Date()): Draft => ({
  // Project edition: the industry this repository selects in advance (features/project.ts; none in the core).
  industries: activeIndustries() as readonly Industry[],
  primary: null,
  employees: null,
  revenue: null,
  capitalOver3: null,
  // Project edition: with Kế toán out of the ceiling, 'app' would ask the hidden books to open the first year and the setup stops (
  // 'You may not create fiscalYear'); 'elsewhere' takes the unattended path (features/project.ts).
  bookkeeper: activeCeiling().includes('accounting') ? 'elsewhere' : 'app',
  regime: 'tt133',
  companyName: '',
  taxId: '',
  address: '',
  start: `${today.getFullYear()}-01-01`,
  valuation: null,
  period: null,
  vat: null,
  foreign: false,
  // Project edition: Tài sản starts ticked (features/project.ts; none in the core).
  parts: { ...activeSetupParts() },
});

/** The industries step 1 offers: every one whose modules are all built (`MODULES_BUILT`). */
export const offeredIndustries = (): readonly Industry[] => readyIndustries();

export type ModuleKey =
  | 'accounting'
  | 'purchasing'
  | 'stock'
  | 'sales'
  | 'manufacturing';
/** The order the modules are listed in, and their identity tones. */
export const MODULE_ORDER: readonly ModuleKey[] = [
  'purchasing',
  'stock',
  'sales',
  'manufacturing',
  'accounting',
];
export const MODULE_TONE: Readonly<Record<ModuleKey, Tone>> = {
  purchasing: 'blue',
  stock: 'teal',
  sales: 'orange',
  manufacturing: 'amber',
  accounting: 'green',
};

/** The modules the chosen industries need and that are built, in the listed order (the line "App sẽ có" of step 1). */
export function modulesOf(industries: readonly Industry[]): ModuleKey[] {
  const needed = new Set(industries.flatMap((key) => INDUSTRY_NEEDS[key]));
  return MODULE_ORDER.filter(
    (key) =>
      key !== 'accounting' &&
      needed.has(key) &&
      MODULES_BUILT.includes(key),
  );
}

/** Day `YYYY-MM-DD` as `DD/MM/YYYY`. */
export function dayText(day: string): string {
  const [year, month, date] = day.split('-');
  return `${date}/${month}/${year}`;
}

/** The day before `day`, `YYYY-MM-DD`; empty for a day that does not exist. */
export function dayBefore(day: string): string {
  const time = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(time)) return '';
  return new Date(time - 86_400_000).toISOString().slice(0, 10);
}

export const todayText = (now: Date = new Date()): string =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

/** What the table of the law answers for the answers so far; null when they contradict each other (a stale band after a change). */
export function readScale(draft: Draft, onDate: string): ScaleResult | null {
  if (!draft.industries.length) return null;
  try {
    return resolveScale(
      {
        entity: 'company',
        industries: draft.industries,
        primaryIndustry: draft.primary,
        employeesBand: draft.employees,
        revenueBand: draft.revenue,
        capitalOver3: draft.capitalOver3,
        // Own books (the simple books of TT58) are not built: the accountant works on the app or elsewhere.
        selfBooked: false,
        incomeTaxBasis: null,
        regime: draft.regime,
      },
      onDate,
      LEGAL_SEED,
    );
  } catch (error) {
    if (error instanceof ScaleAnswerError) return null;
    throw error;
  }
}

/** Whether the chosen industries belong to both revenue ceilings, so the main industry is asked. */
export function isMixed(industries: readonly Industry[]): boolean {
  const production = industries.filter(
    (key) => key === 'manufacturing' || key === 'construction',
  );
  return production.length > 0 && production.length < industries.length;
}

export interface Questions {
  readonly primary: boolean;
  readonly employees: boolean;
  readonly revenue: boolean;
  readonly capital: boolean;
  readonly books: boolean;
  readonly regime: boolean;
  readonly bands: readonly RevenueBand[];
}

/** The questions to show: each appears only when the one before is not enough to conclude. */
export function questionsOf(
  draft: Draft,
  result: ScaleResult | null,
): Questions {
  const mixed = isMixed(draft.industries);
  const primary = mixed;
  const employees = !mixed || draft.primary !== null;
  const revenue = employees && draft.employees === 'upTo10';
  const capital =
    revenue &&
    (result?.next === 'capital' || draft.capitalOver3 !== null);
  const done = Boolean(result?.complete);
  return {
    primary,
    employees,
    revenue,
    capital,
    books: done,
    regime: done && (result?.regimeOptions.length ?? 0) > 1,
    bands: revenueBandsFor('company', draft.primary ?? draft.industries[0] ?? null),
  };
}

/** Whether step 2 has what the next step needs. */
export const scaleDone = (result: ScaleResult | null): boolean =>
  Boolean(result?.complete && result.scale && result.regime);

/**
 * What this installation does not have at all (the keys the screen reads off `GET /api/features`; at the first setup nothing is
 * switched off by a toggle, so what is off is what the project's ceiling leaves out). A part that is off is not asked about, not
 * listed, and not sent.
 */
export interface Availability {
  /** Kế toán is off: the books are kept underneath and the person is not asked about them. */
  readonly booksHidden: boolean;
  readonly foreignOff: boolean;
  readonly taxGroupsOff: boolean;
  /** Keys the setup lists that are off, whatever the reason. */
  readonly off: ReadonlySet<string>;
}

export const EVERYTHING: Availability = {
  booksHidden: false,
  foreignOff: false,
  taxGroupsOff: false,
  off: new Set(),
};

export interface Choices {
  readonly preset: Preset;
  readonly valuation: ValuationMethod | null;
  readonly period: PeriodKind;
  readonly vat: VatMethod;
  /** The modules listed in "Phần sẽ bật", the small items, and whether each is on. */
  readonly modules: readonly ModuleKey[];
  readonly on: Readonly<Record<string, boolean>>;
  /** The keys that are off in this installation, so they are neither shown nor sent. */
  readonly off: ReadonlySet<string>;
}

/** The small items of "Phần sẽ bật" that exist (the server's `SETUP_ITEMS` less the box of foreign currency). */
export const EXTRA_ITEMS = ['purchaseOrdering', 'fixedAssets'] as const;
/** The module an item belongs to: it cannot be on without it. */
const MODULE_OF_ITEM: Readonly<Record<string, ModuleKey | null>> = {
  purchaseOrdering: 'purchasing',
  fixedAssets: null,
};

/** The answers of step 3 as they stand, the preset's choice where the person did not touch it. */
export function choicesOf(
  draft: Draft,
  result: ScaleResult,
  periodValuation = true,
  available: Availability = EVERYTHING,
): Choices {
  const scale = result.scale ?? 'company';
  // Without the tax industry groups the direct method of VAT cannot be kept; a business under the revenue threshold pays by
  // deduction of its own accord (VAT law, Article 11 clause 2 point b). A household has no other way and is stopped on screen.
  const vatDefault: VatMethod | null =
    available.taxGroupsOff && scale !== 'household' ? 'deduction' : result.vatMethod;
  const preset = presetFor(draft.industries, scale, {
    foreignCurrency: draft.foreign && !available.foreignOff,
    vatMethod: draft.vat ?? vatDefault,
    selfBooked: result.selfBooked,
    valuationMethod: draft.valuation,
    periodValuation,
  });
  const modules = MODULE_ORDER.filter(
    (key) =>
      !available.off.has(key) &&
      (key === 'accounting' || preset.modules.includes(key)),
  );
  const on: Record<string, boolean> = {};
  for (const key of modules) {
    const preferred =
      key === 'accounting'
        ? preset.accounting && draft.bookkeeper === 'app'
        : true;
    on[key] = draft.parts[key] ?? preferred;
  }
  // Sản xuất needs Kho (the manifest's `needs: ['stock']`): with Kho off it is off too.
  if (on.stock === false && 'manufacturing' in on) on.manufacturing = false;
  for (const key of EXTRA_ITEMS) {
    const parent = MODULE_OF_ITEM[key];
    const preferred =
      key === 'purchaseOrdering' ? preset.items.purchaseOrdering : false;
    on[key] = (parent ? on[parent] !== false : true) && (draft.parts[key] ?? preferred);
  }
  const valuationMethod = on.stock
    ? (draft.valuation ?? preset.valuationMethod)
    : null;
  return {
    preset,
    valuation:
      valuationMethod && preset.valuationMethods.includes(valuationMethod)
        ? valuationMethod
        : (preset.valuationMethods[0] ?? null),
    period: draft.period ?? preset.valuationPeriodKind,
    vat:
      available.taxGroupsOff && scale !== 'household' && (draft.vat ?? preset.vatMethod) === 'direct'
        ? 'deduction'
        : (draft.vat ?? preset.vatMethod),
    modules,
    on,
    off: available.off,
  };
}

/** The body of `POST /api/erp/setup` (server/routes/erp-setup.ts, `Apply`). */
export function toBody(
  draft: Draft,
  result: ScaleResult,
  choices: Choices,
): Record<string, unknown> {
  const enable = [
    ...choices.modules.filter((key) => choices.on[key]),
    ...EXTRA_ITEMS.filter((key) => choices.on[key] && !choices.off.has(key)),
    ...(draft.foreign && !choices.off.has('foreignCurrency') ? ['foreignCurrency'] : []),
  ];
  const average = choices.valuation === 'Weighted Average (Period)';
  return {
    companyName: draft.companyName.trim(),
    taxId: draft.taxId.trim() || null,
    address: draft.address.trim() || null,
    fiscalYearStart: draft.start,
    industries: draft.industries,
    primaryIndustry: draft.primary,
    employeesBand: draft.employees,
    revenueBand: draft.revenue,
    capitalOver3: draft.capitalOver3,
    selfBooked: result.selfBooked,
    incomeTaxBasis: result.incomeTaxBasis,
    regime: result.regime === 'tt99' ? 'tt99' : 'tt133',
    valuationMethod: choices.on.stock ? choices.valuation : null,
    valuationPeriodKind: choices.on.stock && average ? choices.period : null,
    vatMethod: choices.vat,
    enable,
  };
}
