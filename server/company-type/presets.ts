import {
  LEGAL_SEED,
  LegalParameterMissing,
  legalNumber,
  legalRow,
  legalUpcoming,
  type LegalLookupRow,
} from './legal-data.js';

/**
 * Loại công ty: the two pure functions of docs/design/loai-cong-ty-plan.md (đợt 2) and the data of the presets. Nothing here reads
 * a database, a clock or the manifest: the thresholds come from a table of {@link LegalLookupRow} passed in (the seed by default),
 * so a test, the migration that infers a type and the route all answer alike.
 */

export const INDUSTRIES = [
  'trade',
  'service',
  'manufacturing',
  'construction',
] as const;
export type Industry = (typeof INDUSTRIES)[number];

/** Nghị định 80/2021 Điều 5: the industries that share a revenue ceiling (3 tỷ for production and building, 10 tỷ for trade and services). */
const PRODUCTION_GROUP: readonly Industry[] = ['manufacturing', 'construction'];
const isProduction = (industry: Industry): boolean =>
  PRODUCTION_GROUP.includes(industry);

export type Scale = 'household' | 'micro' | 'company';
export type Regime = 'tt152' | 'tt58' | 'tt133' | 'tt99';
export type Entity = 'company' | 'household';
export type EmployeesBand = 'upTo10' | 'over10';
/**
 * The yearly revenue the person picks. A company of trade or services has `under1`, `1to3`, `3to10`, `over10`; of production or
 * building `under1`, `1to3`, `over3` (above 3 tỷ it is past the micro ceiling). A household has `under1`, `1to3`, `3to50`, `over50`
 * (Luật 109 Điều 7: the tiers of the personal income tax). Edges follow the law of each reading: a household at exactly 1 tỷ is
 * `under1` ("từ 01 tỷ đồng trở xuống"), a company at exactly 1 tỷ is `1to3` ("từ 01 tỷ đồng trở lên"); {@link revenueBandOf} does it.
 */
export type RevenueBand =
  'under1' | '1to3' | '3to10' | '3to50' | 'over10' | 'over50' | 'over3';
export type TaxBasis = 'profit' | 'revenue';
export type VatMethod = 'deduction' | 'direct';

export const REVENUE_BANDS: readonly RevenueBand[] = [
  'under1',
  '1to3',
  '3to10',
  '3to50',
  'over10',
  'over50',
  'over3',
];

export interface ScaleAnswers {
  readonly entity: Entity;
  readonly industries: readonly Industry[];
  /** Ngành chính on the registration paper: needed when the industries belong to both revenue ceilings. */
  readonly primaryIndustry?: Industry | null;
  readonly employeesBand?: EmployeesBand | null;
  readonly revenueBand?: RevenueBand | null;
  /** Only asked when the revenue is past the ceiling of the primary industry. */
  readonly capitalOver3?: boolean | null;
  /** A micro company: true is its own books (TT58), false is an accountant on the app (TT133). */
  readonly selfBooked?: boolean | null;
  readonly incomeTaxBasis?: TaxBasis | null;
  /** A company that is neither micro: the books it picks. */
  readonly regime?: 'tt133' | 'tt99' | null;
  /** `MM-DD` the fiscal year starts; `01-01` when absent. */
  readonly fiscalYearStart?: string | null;
  /** The day the company was founded, when it was founded after TT58 came into force. */
  readonly foundedOn?: string | null;
}

/** The next thing to ask, in the order the screen asks it. */
export type Question =
  | 'industries'
  | 'primaryIndustry'
  | 'employees'
  | 'revenue'
  | 'capital'
  | 'selfBooked'
  | 'incomeTaxBasis';

export interface ScaleResult {
  /** True when no question is left. */
  readonly complete: boolean;
  /** The one question to ask next, or null when complete. */
  readonly next: Question | null;
  readonly scale: Scale | null;
  readonly regime: Regime | null;
  /** Books the person may pick; the first is the one chosen for them. */
  readonly regimeOptions: readonly Regime[];
  readonly selfBooked: boolean | null;
  /** Null when no income tax is due on a basis (a household under 1 tỷ) or not asked (a company). */
  readonly incomeTaxBasis: TaxBasis | null;
  /** The bases the person may choose between (two only where the law gives a choice). */
  readonly incomeTaxChoices: readonly TaxBasis[];
  /** The method chosen for them; they may change it in step 3. */
  readonly vatMethod: VatMethod | null;
  /** The books of TT58 (micro, own books) or TT152 (household) the answers lead to. */
  readonly books: readonly string[];
  /** The first day the books follow TT58 (the first fiscal year that begins on or after 01/07/2026), or null. */
  readonly booksFrom: string | null;
  /** The ceilings of the primary industry, for the reason shown beside the result. */
  readonly limits: {
    readonly employeesMax: number;
    readonly revenueMax: number;
    readonly capitalMax: number;
  } | null;
  /** Codes of the reasons the screen words, in order. */
  readonly reasons: readonly string[];
}

/** A contradiction in the answers (a band the primary industry does not have, a household with no revenue band…). */
export class ScaleAnswerError extends Error {
  constructor(
    readonly code:
      | 'NO_INDUSTRY'
      | 'PRIMARY_NOT_SELECTED'
      | 'BAND_NOT_FOR_ENTITY'
      | 'BAND_NOT_FOR_INDUSTRY'
      | 'BASIS_NOT_ALLOWED'
      | 'REGIME_NOT_ALLOWED'
      | 'SELF_BOOKED_NOT_ALLOWED',
    message: string,
  ) {
    super(message);
    this.name = 'ScaleAnswerError';
  }
}

const TRADE_BANDS: readonly RevenueBand[] = [
  'under1',
  '1to3',
  '3to10',
  'over10',
];
const PRODUCTION_BANDS: readonly RevenueBand[] = ['under1', '1to3', 'over3'];
const HOUSEHOLD_BANDS: readonly RevenueBand[] = [
  'under1',
  '1to3',
  '3to50',
  'over50',
];

/** The bands a screen offers for this kind of person and primary industry. */
export function revenueBandsFor(
  entity: Entity,
  primary: Industry | null,
): readonly RevenueBand[] {
  if (entity === 'household') return HOUSEHOLD_BANDS;
  return primary && isProduction(primary) ? PRODUCTION_BANDS : TRADE_BANDS;
}

/** The band an exact yearly revenue (đồng) falls in; the edges are the law's (see {@link RevenueBand}). */
export function revenueBandOf(
  entity: Entity,
  primary: Industry | null,
  revenue: number,
  onDate: string,
  legal: readonly LegalLookupRow[] = LEGAL_SEED,
): RevenueBand {
  const oneBillion =
    entity === 'household'
      ? legalNumber(legal, 'household.vatExemptRevenue', onDate)
      : legalNumber(legal, 'company.vatDeductionRevenue', onDate);
  if (entity === 'household') {
    if (revenue <= oneBillion) return 'under1';
    const tier1 = legalNumber(legal, 'household.pit.profitTier1Max', onDate);
    if (revenue <= tier1) return '1to3';
    const tier2 = legalNumber(legal, 'household.pit.profitTier2Max', onDate);
    return revenue <= tier2 ? '3to50' : 'over50';
  }
  if (revenue < oneBillion) return 'under1';
  const production = primary !== null && isProduction(primary);
  const three = legalNumber(legal, 'micro.revenueMax.production', onDate);
  if (revenue <= three) return '1to3';
  if (production) return 'over3';
  const ten = legalNumber(legal, 'micro.revenueMax.service', onDate);
  return revenue <= ten ? '3to10' : 'over10';
}

/** `YYYY-MM-DD` of the first day of the first fiscal year beginning on or after `from`. */
function firstFiscalYearStartOnOrAfter(from: string, monthDay: string): string {
  const year = Number(from.slice(0, 4));
  const thisYear = `${year}-${monthDay}`;
  return thisYear >= from ? thisYear : `${year + 1}-${monthDay}`;
}

/**
 * The decision table of the setup screen, step 2 (docs/design/loai-cong-ty-ui.md, 1). Asks nothing it does not need: `next` is the
 * one question still open, and a result with `complete: false` carries what is already known. Throws {@link ScaleAnswerError} for
 * answers that contradict each other, {@link LegalParameterMissing} when `onDate` is before a threshold's first row.
 */
export function resolveScale(
  answers: ScaleAnswers,
  onDate: string,
  legal: readonly LegalLookupRow[] = LEGAL_SEED,
): ScaleResult {
  const empty: ScaleResult = {
    complete: false,
    next: null,
    scale: null,
    regime: null,
    regimeOptions: [],
    selfBooked: null,
    incomeTaxBasis: null,
    incomeTaxChoices: [],
    vatMethod: null,
    books: [],
    booksFrom: null,
    limits: null,
    reasons: [],
  };
  const open = (
    next: Question,
    known: Partial<ScaleResult> = {},
  ): ScaleResult => ({
    ...empty,
    ...known,
    next,
  });
  if (!answers.industries.length) return open('industries');
  const groups = new Set(answers.industries.map(isProduction));
  const mixed = groups.size > 1;
  const primary: Industry | null =
    answers.primaryIndustry ?? (mixed ? null : (answers.industries[0] ?? null));
  if (
    answers.primaryIndustry &&
    !answers.industries.includes(answers.primaryIndustry)
  )
    throw new ScaleAnswerError(
      'NO_INDUSTRY',
      'The primary industry must be one of the industries.',
    );

  // A household: books of TT152, no accounting module, VAT direct.
  if (answers.entity === 'household') {
    const band = answers.revenueBand ?? null;
    if (band && !HOUSEHOLD_BANDS.includes(band))
      throw new ScaleAnswerError(
        'BAND_NOT_FOR_ENTITY',
        `A household has the revenue bands ${HOUSEHOLD_BANDS.join(', ')}.`,
      );
    if (answers.selfBooked === false)
      throw new ScaleAnswerError(
        'SELF_BOOKED_NOT_ALLOWED',
        'A household always keeps its own books.',
      );
    const base: Partial<ScaleResult> = {
      scale: 'household',
      regime: 'tt152',
      regimeOptions: ['tt152'],
      selfBooked: true,
      vatMethod: 'direct',
    };
    if (!band) return open('revenue', base);
    const choices: readonly TaxBasis[] =
      band === 'under1'
        ? []
        : band === '1to3'
          ? ['profit', 'revenue']
          : ['profit'];
    if (answers.incomeTaxBasis && !choices.includes(answers.incomeTaxBasis))
      throw new ScaleAnswerError(
        'BASIS_NOT_ALLOWED',
        'This tax basis is not open to a household of this revenue.',
      );
    if (band === '1to3' && !answers.incomeTaxBasis)
      return open('incomeTaxBasis', {
        ...base,
        incomeTaxChoices: choices,
      });
    const basis: TaxBasis | null = choices.length
      ? (answers.incomeTaxBasis ?? 'profit')
      : null;
    return {
      ...empty,
      ...base,
      complete: true,
      incomeTaxBasis: basis,
      incomeTaxChoices: choices,
      books: householdBooks(band, basis),
      reasons: [
        band === 'under1' ? 'HOUSEHOLD_EXEMPT' : 'HOUSEHOLD_TAXED',
        'HOUSEHOLD_TT152',
      ],
    };
  }

  // A company.
  if (mixed && !answers.primaryIndustry) return open('primaryIndustry');
  const employees = answers.employeesBand ?? null;
  if (!employees) return open('employees');
  const revenueMax = (industry: Industry | null): number =>
    legalNumber(
      legal,
      industry && isProduction(industry)
        ? 'micro.revenueMax.production'
        : 'micro.revenueMax.service',
      onDate,
    );
  const limits = {
    employeesMax: legalNumber(legal, 'micro.employeesMax', onDate),
    revenueMax: revenueMax(primary),
    capitalMax: legalNumber(legal, 'micro.capitalMax', onDate),
  };

  const bigCompany = (reasons: readonly string[]): ScaleResult => {
    const wanted = answers.regime ?? 'tt133';
    if (wanted !== 'tt133' && wanted !== 'tt99')
      throw new ScaleAnswerError('REGIME_NOT_ALLOWED', 'Pick TT133 or TT99.');
    if (answers.selfBooked === true)
      throw new ScaleAnswerError(
        'SELF_BOOKED_NOT_ALLOWED',
        'Only a micro company keeps its own books without the app.',
      );
    return {
      ...empty,
      complete: true,
      scale: 'company',
      regime: wanted,
      regimeOptions: ['tt133', 'tt99'],
      limits,
      vatMethod: 'deduction',
      reasons,
    };
  };

  // Over 10 people: not micro, whatever the revenue (no revenue question).
  if (employees === 'over10') return bigCompany(['EMPLOYEES_OVER']);

  const band = answers.revenueBand ?? null;
  if (!band) return open('revenue', { limits });
  const allowed = revenueBandsFor('company', primary);
  if (!allowed.includes(band))
    throw new ScaleAnswerError(
      band === '3to50' || band === 'over50'
        ? 'BAND_NOT_FOR_ENTITY'
        : 'BAND_NOT_FOR_INDUSTRY',
      `The revenue bands of this primary industry are ${allowed.join(', ')}.`,
    );
  const revenueWithin = !(band === 'over3' || band === 'over10');
  let microReason = 'MICRO_BY_REVENUE';
  if (!revenueWithin) {
    if (answers.capitalOver3 === undefined || answers.capitalOver3 === null)
      return open('capital', { limits });
    if (answers.capitalOver3)
      return bigCompany(['REVENUE_OVER', 'CAPITAL_OVER']);
    microReason = 'MICRO_BY_CAPITAL';
  }

  // Micro.
  if (answers.selfBooked === undefined || answers.selfBooked === null)
    return open('selfBooked', { scale: 'micro', limits });
  const vatMethod: VatMethod = band === 'under1' ? 'direct' : 'deduction';
  if (!answers.selfBooked) {
    if (answers.regime && answers.regime !== 'tt133')
      throw new ScaleAnswerError(
        'REGIME_NOT_ALLOWED',
        'A micro company with an accountant on the app keeps TT133 books.',
      );
    if (answers.incomeTaxBasis === 'revenue')
      throw new ScaleAnswerError(
        'BASIS_NOT_ALLOWED',
        'Income tax on revenue is only for books kept by hand.',
      );
    return {
      ...empty,
      complete: true,
      scale: 'micro',
      regime: 'tt133',
      regimeOptions: ['tt133'],
      selfBooked: false,
      vatMethod,
      limits,
      reasons: [microReason, 'MICRO_ON_APP'],
    };
  }
  // Own books: income tax on revenue is only open to revenue up to 3 tỷ (Nghị định 320 Điều 12 khoản 4).
  const revenueBasisMax = legalNumber(
    legal,
    'micro.cit.revenueBasisMax',
    onDate,
  );
  const upToThree = band === 'under1' || band === '1to3';
  const choices: readonly TaxBasis[] = upToThree
    ? ['profit', 'revenue']
    : ['profit'];
  if (answers.incomeTaxBasis && !choices.includes(answers.incomeTaxBasis))
    throw new ScaleAnswerError(
      'BASIS_NOT_ALLOWED',
      `Income tax on revenue is only open up to ${revenueBasisMax} đồng a year.`,
    );
  if (upToThree && !answers.incomeTaxBasis)
    return open('incomeTaxBasis', {
      scale: 'micro',
      regime: 'tt58',
      regimeOptions: ['tt58'],
      selfBooked: true,
      incomeTaxChoices: choices,
      vatMethod,
      limits,
    });
  const basis: TaxBasis = answers.incomeTaxBasis ?? 'profit';
  return {
    ...empty,
    complete: true,
    scale: 'micro',
    regime: 'tt58',
    regimeOptions: ['tt58'],
    selfBooked: true,
    incomeTaxBasis: basis,
    incomeTaxChoices: choices,
    vatMethod,
    books: microBooks(vatMethod, basis),
    booksFrom: tt58BooksFrom(answers, onDate, legal),
    limits,
    reasons: [microReason, 'MICRO_OWN_BOOKS'],
  };
}

/**
 * The books of TT152 by how the household pays its tax (Thông tư 152/2025 Điều 4 khoản 1, 2 and 3; luật mục 1.1). The other taxes
 * book S3a is added by the person, not by the answers.
 */
function householdBooks(band: RevenueBand, basis: TaxBasis | null): string[] {
  if (band === 'under1') return ['S1a-HKD'];
  if (basis === 'revenue') return ['S2a-HKD'];
  return ['S2b-HKD', 'S2c-HKD', 'S2d-HKD', 'S2e-HKD'];
}

/** The books of TT58 Điều 5 to 8 by the way VAT and income tax are paid (luật mục 2.4). */
export function microBooks(vat: VatMethod, basis: TaxBasis): string[] {
  if (vat === 'direct' && basis === 'revenue') return ['S1-DNSN'];
  if (vat === 'direct') return ['S2a-DNSN', 'S2b-DNSN', 'S2c-DNSN', 'S2d-DNSN'];
  if (basis === 'revenue') return ['S3a-DNSN', 'S3b-DNSN'];
  return ['S2b-DNSN', 'S2c-DNSN', 'S2d-DNSN', 'S3b-DNSN'];
}

/**
 * The day the books start to follow TT58: the first fiscal year that begins on or after the day TT58 applies (01/07/2026), or the day
 * the company was founded when that was on or after it. A company on the calendar year that exists today gets 01/01/2027.
 */
function tt58BooksFrom(
  answers: ScaleAnswers,
  onDate: string,
  legal: readonly LegalLookupRow[],
): string {
  // The row of Thông tư 58 may start after `onDate` (asked before 01/07/2026): its date is still the one.
  const row =
    legalRow(legal, 'tt58.firstFiscalYearStart', onDate) ??
    legalUpcoming(legal, 'tt58.firstFiscalYearStart', onDate);
  if (!row?.textValue)
    throw new LegalParameterMissing('tt58.firstFiscalYearStart', onDate);
  const applies = row.textValue;
  if (answers.foundedOn && answers.foundedOn >= applies)
    return answers.foundedOn;
  return firstFiscalYearStartOnOrAfter(
    applies,
    answers.fiscalYearStart ?? '01-01',
  );
}

/** Phân hệ (module-map keys of the manifest) each industry needs (plan 3.5). */
export const INDUSTRY_NEEDS: Readonly<Record<Industry, readonly string[]>> = {
  trade: ['purchasing', 'stock', 'sales'],
  service: ['sales', 'projects'],
  manufacturing: ['purchasing', 'stock', 'sales', 'manufacturing'],
  construction: ['purchasing', 'stock', 'sales', 'projects', 'estimating'],
};

/**
 * The modules that are built. Step 1 shows an industry only when everything it needs is here (docs/design/loai-cong-ty.md: "Ngành nào
 * chưa dựng xong phân hệ thì chưa hiện ở bước 1"); step 2 shows a household or a micro company with its own books only when
 * `simpleBooks` is here. Adding a module is one line here, not a change of a screen.
 */
export const MODULES_BUILT: readonly string[] = [
  'accounting',
  'purchasing',
  'stock',
  'sales',
  // The manufacturing core (rounds 0–6: BOM, work orders, materials, job cards, finished goods, period costing) is built
  // (coordinator 2026-12-21), so step 1 offers "Sản xuất".
  'manufacturing',
];

/** The industries whose every module is built, in the order of {@link INDUSTRIES}. */
export function readyIndustries(
  built: readonly string[] = MODULES_BUILT,
): readonly Industry[] {
  return INDUSTRIES.filter((industry) =>
    INDUSTRY_NEEDS[industry].every((module) => built.includes(module)),
  );
}

/** Whether the scale may be offered: the household and the micro company with its own books need the simple books. */
export function scaleReady(
  scale: Scale,
  selfBooked: boolean | null,
  built: readonly string[] = MODULES_BUILT,
): boolean {
  if (scale === 'company') return true;
  if (scale === 'micro' && selfBooked === false) return true;
  return built.includes('simpleBooks');
}

export const VALUATION_METHODS = [
  'FIFO',
  'Moving Average',
  'Weighted Average (Period)',
  'Specific Identification',
] as const;
export type ValuationMethod = (typeof VALUATION_METHODS)[number];
export type InventoryMethod = 'perpetual' | 'periodic';
export type PeriodKind = 'month' | 'quarter' | 'year';

export interface PresetAnswers {
  /** "Có mua bán bằng ngoại tệ". */
  readonly foreignCurrency?: boolean;
  /** The method of VAT the person picked, or the one {@link resolveScale} chose. */
  readonly vatMethod?: VatMethod | null;
  /** Tick chosen for "Thực tế đích danh" is not an answer: it follows `valuationMethod`. */
  readonly valuationMethod?: ValuationMethod | null;
  readonly selfBooked?: boolean | null;
  /**
   * `false` when the switch "Chốt giá theo kỳ" is off: Weighted Average (Period) is not offered. A household or a micro company then takes
   * Moving Average (the same weighted average, worked out at each receipt with no close of a period); a company, FIFO.
   */
  readonly periodValuation?: boolean;
}

export interface Preset {
  /** The modules to switch on: the union of what the industries need that is built. */
  readonly modules: readonly string[];
  /** Small items and their state in the "Phần sẽ bật" list; only keys that exist in the manifest today. */
  readonly items: Readonly<Record<string, boolean>>;
  /** Whether the Kế toán module is on (a household or a micro company with its own books keeps it off). */
  readonly accounting: boolean;
  readonly valuationMethod: ValuationMethod;
  /** The methods the screen offers: one for a household and a micro company (the one formula of TT152 and TT58). */
  readonly valuationMethods: readonly ValuationMethod[];
  readonly inventoryAccountingMethod: InventoryMethod;
  readonly valuationPeriodKind: PeriodKind;
  readonly vatMethod: VatMethod;
  /** The tax industry group a new item takes, from the first industry (Luật GTGT Điều 12.2 b). */
  readonly taxIndustryGroup: 'goods' | 'service' | 'production' | 'other';
  /** Hàng theo lô follows Specific Identification and is locked then. */
  readonly batchesFollowMethod: boolean;
}

/**
 * The "Phần sẽ bật" list and the chosen-for-you answers of step 3 (plan 3.5; docs/design/loai-cong-ty.md decisions 5 and 7).
 *
 * - `purchaseOrdering` on for trade, production and building, off for a household.
 * - `foreignCurrency` follows the box. `bankReconciliation` is always off; it has no key until đợt 4.
 * - A household and a micro company keep Weighted Average (Period) on perpetual stock (the one formula of TT152 and TT58, and the
 *   price needs perpetual books) with a quarter period; a company starts on FIFO and a month.
 * - `Specific Identification` brings Hàng theo lô with it.
 */
export function presetFor(
  industries: readonly Industry[],
  scale: Scale,
  answers: PresetAnswers = {},
): Preset {
  const built = new Set(MODULES_BUILT);
  const modules = [
    ...new Set(industries.flatMap((industry) => INDUSTRY_NEEDS[industry])),
  ].filter((module) => built.has(module));
  const ownBooks =
    scale === 'household' ||
    (scale === 'micro' && answers.selfBooked !== false);
  const accounting = !ownBooks;
  const simple = scale !== 'company';
  const closing = answers.periodValuation !== false;
  const asked = answers.valuationMethod;
  const valuationMethod: ValuationMethod = simple
    ? closing
      ? 'Weighted Average (Period)'
      : 'Moving Average'
    : asked && (closing || asked !== 'Weighted Average (Period)')
      ? asked
      : 'FIFO';
  const wantsOrders =
    scale !== 'household' &&
    industries.some((industry) => industry !== 'service');
  const first = industries[0];
  return {
    modules: accounting ? [...new Set(['accounting', ...modules])] : modules,
    items: {
      purchaseOrdering: wantsOrders && modules.includes('purchasing'),
      foreignCurrency: answers.foreignCurrency === true,
    },
    accounting,
    valuationMethod,
    valuationMethods: simple
      ? [valuationMethod]
      : VALUATION_METHODS.filter(
          (method) => closing || method !== 'Weighted Average (Period)',
        ),
    inventoryAccountingMethod: 'perpetual',
    valuationPeriodKind: simple ? 'quarter' : 'month',
    vatMethod:
      scale === 'household' ? 'direct' : (answers.vatMethod ?? 'deduction'),
    taxIndustryGroup:
      first === 'trade'
        ? 'goods'
        : first === 'service'
          ? 'service'
          : first === 'manufacturing' || first === 'construction'
            ? 'production'
            : 'other',
    batchesFollowMethod: valuationMethod === 'Specific Identification',
  };
}
