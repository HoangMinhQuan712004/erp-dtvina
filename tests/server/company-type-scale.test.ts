// @vitest-environment node
import { describe, expect, test } from 'vitest';

import { FEATURE_KEYS } from '../../server/features/manifest.js';
import {
  LEGAL_SEED,
  LegalParameterMissing,
  legalNumber,
  legalRow,
  type LegalRow,
} from '../../server/company-type/legal-data.js';
import {
  MODULES_BUILT,
  microBooks,
  presetFor,
  readyIndustries,
  resolveScale,
  revenueBandOf,
  revenueBandsFor,
  scaleReady,
  type ScaleAnswers,
} from '../../server/company-type/presets.js';

/** The day of the work: after TT58 was signed and before it applies, with every threshold of 2026 in force. */
const TODAY = '2026-12-19';

const company = (answers: Partial<ScaleAnswers>): ScaleAnswers => ({
  entity: 'company',
  industries: ['trade'],
  ...answers,
});
const household = (answers: Partial<ScaleAnswers>): ScaleAnswers => ({
  entity: 'household',
  industries: ['trade'],
  ...answers,
});
const resolve = (answers: ScaleAnswers, onDate = TODAY) =>
  resolveScale(answers, onDate);
/** The `code` of the error a call throws, or null when it does not throw. */
const codeOf = (call: () => unknown): string | null => {
  try {
    call();
  } catch (error) {
    return (error as { code?: string }).code ?? null;
  }
  return null;
};

/** The decision table of docs/design/loai-cong-ty-ui.md 1, "Bước 2", row by row. */
describe('the setup step 2: a company', () => {
  test('nothing picked yet asks for the industries', () => {
    const result = resolve(company({ industries: [] }));
    expect(result).toMatchObject({ complete: false, next: 'industries' });
  });

  test('more than 10 people insured: not micro, no revenue asked, TT133 chosen and TT99 beside it, VAT by deduction', () => {
    const result = resolve(company({ employeesBand: 'over10' }));
    expect(result).toMatchObject({
      complete: true,
      next: null,
      scale: 'company',
      regime: 'tt133',
      regimeOptions: ['tt133', 'tt99'],
      vatMethod: 'deduction',
      selfBooked: null,
      incomeTaxBasis: null,
      reasons: ['EMPLOYEES_OVER'],
    });
    expect(
      resolve(company({ employeesBand: 'over10', regime: 'tt99' })).regime,
    ).toBe('tt99');
  });

  test('up to 10 people: the first question left is the revenue', () => {
    const result = resolve(company({ employeesBand: 'upTo10' }));
    expect(result).toMatchObject({ complete: false, next: 'revenue' });
    expect(result.limits).toEqual({
      employeesMax: 10,
      revenueMax: 10_000_000_000,
      capitalMax: 3_000_000_000,
    });
  });

  test('people not answered yet: asked after the industries', () => {
    expect(resolve(company({})).next).toBe('employees');
  });

  test.each([
    ['under1', 'direct'],
    ['1to3', 'deduction'],
    ['3to10', 'deduction'],
  ] as const)(
    'trade, revenue %s: micro by revenue, VAT %s chosen for the person',
    (band, vat) => {
      const result = resolve(
        company({ employeesBand: 'upTo10', revenueBand: band }),
      );
      expect(result).toMatchObject({
        scale: 'micro',
        complete: false,
        next: 'selfBooked',
      });
      const onApp = resolve(
        company({
          employeesBand: 'upTo10',
          revenueBand: band,
          selfBooked: false,
        }),
      );
      expect(onApp).toMatchObject({
        complete: true,
        scale: 'micro',
        regime: 'tt133',
        regimeOptions: ['tt133'],
        selfBooked: false,
        incomeTaxBasis: null,
        vatMethod: vat,
        reasons: ['MICRO_BY_REVENUE', 'MICRO_ON_APP'],
      });
    },
  );

  test('trade over 10 tỷ: the capital is asked, 3 tỷ or less keeps it micro, more makes it a company', () => {
    const answers = company({ employeesBand: 'upTo10', revenueBand: 'over10' });
    expect(resolve(answers)).toMatchObject({
      complete: false,
      next: 'capital',
    });
    expect(
      resolve({ ...answers, capitalOver3: false, selfBooked: false }),
    ).toMatchObject({
      scale: 'micro',
      reasons: ['MICRO_BY_CAPITAL', 'MICRO_ON_APP'],
      vatMethod: 'deduction',
    });
    expect(resolve({ ...answers, capitalOver3: true })).toMatchObject({
      complete: true,
      scale: 'company',
      regimeOptions: ['tt133', 'tt99'],
      reasons: ['REVENUE_OVER', 'CAPITAL_OVER'],
    });
  });

  test('production and building have bands under1, 1to3 and over3; over 3 tỷ asks the capital', () => {
    const base = company({
      industries: ['manufacturing'],
      employeesBand: 'upTo10',
    });
    expect(revenueBandsFor('company', 'manufacturing')).toEqual([
      'under1',
      '1to3',
      'over3',
    ]);
    expect(
      resolve({ ...base, revenueBand: '1to3', selfBooked: false }),
    ).toMatchObject({
      scale: 'micro',
      limits: { revenueMax: 3_000_000_000 },
    });
    expect(resolve({ ...base, revenueBand: 'over3' }).next).toBe('capital');
    expect(
      resolve({ ...base, revenueBand: 'over3', capitalOver3: true }).scale,
    ).toBe('company');
    // 3to10 is a band of trade and services: with a production primary industry it contradicts the answers.
    expect(codeOf(() => resolve({ ...base, revenueBand: '3to10' }))).toBe(
      'BAND_NOT_FOR_INDUSTRY',
    );
  });

  test('industries of both ceilings ask the primary industry first, and the ceiling follows it', () => {
    const mixed = company({
      industries: ['trade', 'manufacturing'],
      employeesBand: 'upTo10',
    });
    expect(resolve(mixed)).toMatchObject({
      complete: false,
      next: 'primaryIndustry',
    });
    // Primary trade: 10 tỷ; 3to10 is micro.
    expect(
      resolve({
        ...mixed,
        primaryIndustry: 'trade',
        revenueBand: '3to10',
        selfBooked: false,
      }),
    ).toMatchObject({ scale: 'micro', limits: { revenueMax: 10_000_000_000 } });
    // Primary manufacturing: 3 tỷ; the same revenue band does not exist.
    expect(
      codeOf(() =>
        resolve({
          ...mixed,
          primaryIndustry: 'manufacturing',
          revenueBand: '3to10',
        }),
      ),
    ).toBe('BAND_NOT_FOR_INDUSTRY');
    expect(
      resolve({
        ...mixed,
        primaryIndustry: 'manufacturing',
        revenueBand: 'over3',
      }).next,
    ).toBe('capital');
    expect(
      codeOf(() =>
        resolve({ ...mixed, primaryIndustry: 'service', revenueBand: '1to3' }),
      ),
    ).toBe('NO_INDUSTRY');
  });

  test('two industries of the same ceiling need no primary industry', () => {
    const both = company({
      industries: ['trade', 'service'],
      employeesBand: 'upTo10',
      revenueBand: '3to10',
      selfBooked: false,
    });
    expect(resolve(both)).toMatchObject({ complete: true, scale: 'micro' });
  });
});

describe('the setup step 2: a micro company with its own books', () => {
  const own = (
    band: ScaleAnswers['revenueBand'],
    extra: Partial<ScaleAnswers> = {},
  ) =>
    company({
      employeesBand: 'upTo10',
      revenueBand: band,
      selfBooked: true,
      ...extra,
    });

  test('up to 3 tỷ asks income tax on profit (chosen for them) or revenue', () => {
    for (const band of ['under1', '1to3'] as const) {
      const asked = resolve(own(band));
      expect(asked).toMatchObject({
        complete: false,
        next: 'incomeTaxBasis',
        regime: 'tt58',
        incomeTaxChoices: ['profit', 'revenue'],
      });
    }
  });

  test('above 3 tỷ income tax is on profit and nothing is asked', () => {
    const result = resolve(own('3to10'));
    expect(result).toMatchObject({
      complete: true,
      incomeTaxBasis: 'profit',
      incomeTaxChoices: ['profit'],
      books: ['S2b-DNSN', 'S2c-DNSN', 'S2d-DNSN', 'S3b-DNSN'],
      vatMethod: 'deduction',
    });
    expect(
      codeOf(() => resolve(own('3to10', { incomeTaxBasis: 'revenue' }))),
    ).toBe('BASIS_NOT_ALLOWED');
  });

  test('the four sets of books of TT58 (Điều 5 to 8)', () => {
    expect(microBooks('direct', 'revenue')).toEqual(['S1-DNSN']);
    expect(microBooks('direct', 'profit')).toEqual([
      'S2a-DNSN',
      'S2b-DNSN',
      'S2c-DNSN',
      'S2d-DNSN',
    ]);
    expect(microBooks('deduction', 'revenue')).toEqual([
      'S3a-DNSN',
      'S3b-DNSN',
    ]);
    expect(microBooks('deduction', 'profit')).toEqual([
      'S2b-DNSN',
      'S2c-DNSN',
      'S2d-DNSN',
      'S3b-DNSN',
    ]);
    // The same four through the answers: VAT is by revenue (direct) under 1 tỷ and by deduction above.
    expect(resolve(own('under1', { incomeTaxBasis: 'revenue' })).books).toEqual(
      ['S1-DNSN'],
    );
    expect(resolve(own('under1', { incomeTaxBasis: 'profit' })).books).toEqual(
      microBooks('direct', 'profit'),
    );
    expect(resolve(own('1to3', { incomeTaxBasis: 'revenue' })).books).toEqual(
      microBooks('deduction', 'revenue'),
    );
    expect(resolve(own('1to3', { incomeTaxBasis: 'profit' })).books).toEqual(
      microBooks('deduction', 'profit'),
    );
  });

  test('the books follow TT58 from the first fiscal year that begins on or after 01/07/2026', () => {
    const done = own('1to3', { incomeTaxBasis: 'profit' });
    expect(resolve(done).booksFrom).toBe('2027-01-01');
    // Asked before TT58 applies: the same day.
    expect(resolve(done, '2026-05-30').booksFrom).toBe('2027-01-01');
    expect(resolve({ ...done, fiscalYearStart: '04-01' }).booksFrom).toBe(
      '2027-04-01',
    );
    // A fiscal year that starts exactly on 01/07 applies at once.
    expect(resolve({ ...done, fiscalYearStart: '07-01' }).booksFrom).toBe(
      '2026-07-01',
    );
    // Founded after TT58 applies: the first fiscal year begins at the foundation.
    expect(resolve({ ...done, foundedOn: '2026-08-15' }).booksFrom).toBe(
      '2026-08-15',
    );
    expect(resolve({ ...done, foundedOn: '2026-03-01' }).booksFrom).toBe(
      '2027-01-01',
    );
  });

  test('a micro company with an accountant on the app cannot take income tax on revenue or TT99', () => {
    const onApp = company({
      employeesBand: 'upTo10',
      revenueBand: '1to3',
      selfBooked: false,
    });
    expect(codeOf(() => resolve({ ...onApp, incomeTaxBasis: 'revenue' }))).toBe(
      'BASIS_NOT_ALLOWED',
    );
    expect(codeOf(() => resolve({ ...onApp, regime: 'tt99' }))).toBe(
      'REGIME_NOT_ALLOWED',
    );
  });

  test('a company that is not micro does not keep books by hand', () => {
    expect(
      codeOf(() =>
        resolve(company({ employeesBand: 'over10', selfBooked: true })),
      ),
    ).toBe('SELF_BOOKED_NOT_ALLOWED');
  });
});

describe('the setup step 2: a household', () => {
  test('four revenue levels; nothing else is asked below 1 tỷ', () => {
    expect(revenueBandsFor('household', null)).toEqual([
      'under1',
      '1to3',
      '3to50',
      'over50',
    ]);
    expect(resolve(household({}))).toMatchObject({
      complete: false,
      next: 'revenue',
      scale: 'household',
      regime: 'tt152',
      selfBooked: true,
      vatMethod: 'direct',
    });
    expect(resolve(household({ revenueBand: 'under1' }))).toMatchObject({
      complete: true,
      incomeTaxBasis: null,
      incomeTaxChoices: [],
      books: ['S1a-HKD'],
      reasons: ['HOUSEHOLD_EXEMPT', 'HOUSEHOLD_TT152'],
    });
  });

  test('over 1 and up to 3 tỷ: income tax on revenue above 1 tỷ or on profit, asked', () => {
    expect(resolve(household({ revenueBand: '1to3' }))).toMatchObject({
      complete: false,
      next: 'incomeTaxBasis',
      incomeTaxChoices: ['profit', 'revenue'],
    });
    expect(
      resolve(household({ revenueBand: '1to3', incomeTaxBasis: 'revenue' })),
    ).toMatchObject({ complete: true, books: ['S2a-HKD'] });
    expect(
      resolve(household({ revenueBand: '1to3', incomeTaxBasis: 'profit' })),
    ).toMatchObject({
      complete: true,
      books: ['S2b-HKD', 'S2c-HKD', 'S2d-HKD', 'S2e-HKD'],
    });
  });

  test.each(['3to50', 'over50'] as const)(
    'revenue %s: income tax on profit, no choice',
    (band) => {
      expect(resolve(household({ revenueBand: band }))).toMatchObject({
        complete: true,
        incomeTaxBasis: 'profit',
        incomeTaxChoices: ['profit'],
        books: ['S2b-HKD', 'S2c-HKD', 'S2d-HKD', 'S2e-HKD'],
      });
      expect(
        codeOf(() =>
          resolve(household({ revenueBand: band, incomeTaxBasis: 'revenue' })),
        ),
      ).toBe('BASIS_NOT_ALLOWED');
    },
  );

  test('a household never uses a company band, and never leaves its own books', () => {
    expect(codeOf(() => resolve(household({ revenueBand: '3to10' })))).toBe(
      'BAND_NOT_FOR_ENTITY',
    );
    expect(
      codeOf(() =>
        resolve(household({ revenueBand: 'under1', selfBooked: false })),
      ),
    ).toBe('SELF_BOOKED_NOT_ALLOWED');
    expect(
      codeOf(() =>
        resolve(household({ revenueBand: 'under1', incomeTaxBasis: 'profit' })),
      ),
    ).toBe('BASIS_NOT_ALLOWED');
  });
});

describe('the exact revenue falls in the band of the law', () => {
  const band = (
    entity: 'household' | 'company',
    revenue: number,
    primary: 'trade' | 'manufacturing' | null = 'trade',
  ) => revenueBandOf(entity, primary, revenue, TODAY);
  const TY = 1_000_000_000;

  test('a household at exactly 1 tỷ is still exempt ("từ 01 tỷ đồng trở xuống")', () => {
    expect(band('household', TY)).toBe('under1');
    expect(band('household', TY + 1)).toBe('1to3');
    expect(band('household', 3 * TY)).toBe('1to3');
    expect(band('household', 3 * TY + 1)).toBe('3to50');
    expect(band('household', 50 * TY)).toBe('3to50');
    expect(band('household', 50 * TY + 1)).toBe('over50');
  });

  test('a company at exactly 1 tỷ takes the deduction method ("từ 01 tỷ đồng trở lên")', () => {
    expect(band('company', TY - 1)).toBe('under1');
    expect(band('company', TY)).toBe('1to3');
    expect(band('company', 3 * TY)).toBe('1to3');
    expect(band('company', 3 * TY + 1)).toBe('3to10');
    expect(band('company', 10 * TY)).toBe('3to10');
    expect(band('company', 10 * TY + 1)).toBe('over10');
    expect(band('company', 3 * TY + 1, 'manufacturing')).toBe('over3');
  });
});

describe('the law by date', () => {
  test('a day before the thresholds start answers with an error instead of a guess', () => {
    expect(() =>
      revenueBandOf('household', null, 500_000_000, '2025-12-31'),
    ).toThrow(LegalParameterMissing);
    expect(() =>
      legalNumber(LEGAL_SEED, 'household.vatExemptRevenue', '2025-12-31'),
    ).toThrow(LegalParameterMissing);
    expect(
      legalNumber(LEGAL_SEED, 'household.vatExemptRevenue', '2026-01-01'),
    ).toBe(1_000_000_000);
  });

  test('the row with the greatest effectiveFrom not after the day is read', () => {
    const rows: LegalRow[] = [
      {
        key: 'x',
        effectiveFrom: '2026-01-01',
        numericValue: 1,
        textValue: null,
        unit: 'vnd',
        sourceRef: 'a',
      },
      {
        key: 'x',
        effectiveFrom: '2027-01-01',
        numericValue: 2,
        textValue: null,
        unit: 'vnd',
        sourceRef: 'b',
      },
      {
        key: 'y',
        effectiveFrom: '2026-06-01',
        numericValue: 9,
        textValue: null,
        unit: 'vnd',
        sourceRef: 'c',
      },
    ];
    expect(legalRow(rows, 'x', '2025-12-31')).toBeUndefined();
    expect(legalNumber(rows, 'x', '2026-12-31')).toBe(1);
    expect(legalNumber(rows, 'x', '2027-01-01')).toBe(2);
    expect(legalNumber(rows, 'y', '2030-01-01')).toBe(9);
  });

  test('a new law changes the answer without a change of code: a threshold row that starts later is used from that day', () => {
    const later: LegalRow[] = [
      ...LEGAL_SEED,
      {
        key: 'micro.revenueMax.service',
        effectiveFrom: '2027-01-01',
        numericValue: 20_000_000_000,
        textValue: null,
        unit: 'vnd',
        sourceRef: 'test',
      },
    ];
    const answers = company({
      employeesBand: 'upTo10',
      revenueBand: 'over10',
      capitalOver3: true,
    });
    expect(resolveScale(answers, '2026-12-31', later).limits?.revenueMax).toBe(
      10_000_000_000,
    );
    expect(resolveScale(answers, '2027-01-01', later).limits?.revenueMax).toBe(
      20_000_000_000,
    );
  });
});

describe('the presets', () => {
  test('only the industries whose modules are built are offered', () => {
    // Sản xuất is built (coordinator 2026-12-21): trade and manufacturing are offered.
    expect(readyIndustries()).toEqual(['trade', 'manufacturing']);
    expect(readyIndustries([...MODULES_BUILT, 'projects'])).toEqual([
      'trade',
      'service',
      'manufacturing',
    ]);
    expect(
      readyIndustries([
        ...MODULES_BUILT,
        'projects',
        'manufacturing',
        'estimating',
      ]),
    ).toEqual(['trade', 'service', 'manufacturing', 'construction']);
  });

  test('a household and a micro company with own books need the simple books to be offered', () => {
    expect(scaleReady('company', null)).toBe(true);
    expect(scaleReady('micro', false)).toBe(true);
    expect(scaleReady('micro', true)).toBe(false);
    expect(scaleReady('household', true)).toBe(false);
    expect(
      scaleReady('household', true, [...MODULES_BUILT, 'simpleBooks']),
    ).toBe(true);
  });

  test('a trade company: every module of trade, orders on, FIFO on perpetual stock by the month, VAT by deduction', () => {
    const preset = presetFor(['trade'], 'company');
    expect(preset).toMatchObject({
      accounting: true,
      valuationMethod: 'FIFO',
      inventoryAccountingMethod: 'perpetual',
      valuationPeriodKind: 'month',
      vatMethod: 'deduction',
      taxIndustryGroup: 'goods',
      batchesFollowMethod: false,
    });
    expect(preset.modules).toEqual([
      'accounting',
      'purchasing',
      'stock',
      'sales',
    ]);
    expect(preset.valuationMethods).toHaveLength(4);
    expect(preset.items).toEqual({
      purchaseOrdering: true,
      foreignCurrency: false,
    });
  });

  test('a household has no accounting, no order step, the one formula of TT152 and a quarter period, VAT direct', () => {
    const preset = presetFor(['trade'], 'household');
    expect(preset).toMatchObject({
      accounting: false,
      valuationMethod: 'Weighted Average (Period)',
      valuationMethods: ['Weighted Average (Period)'],
      inventoryAccountingMethod: 'perpetual',
      valuationPeriodKind: 'quarter',
      vatMethod: 'direct',
    });
    expect(preset.modules).not.toContain('accounting');
    expect(preset.items.purchaseOrdering).toBe(false);
  });

  test('a micro company: books by hand keep accounting off, an accountant on the app keeps it on; both a quarter and one formula', () => {
    const own = presetFor(['trade'], 'micro', {
      selfBooked: true,
      vatMethod: 'direct',
    });
    expect(own).toMatchObject({
      accounting: false,
      valuationPeriodKind: 'quarter',
      valuationMethod: 'Weighted Average (Period)',
      vatMethod: 'direct',
    });
    expect(own.items.purchaseOrdering).toBe(true);
    const onApp = presetFor(['trade'], 'micro', { selfBooked: false });
    expect(onApp.accounting).toBe(true);
    expect(onApp.modules).toContain('accounting');
  });

  test('"Thực tế đích danh" brings Hàng theo lô with it; a company picks its own method', () => {
    const preset = presetFor(['trade'], 'company', {
      valuationMethod: 'Specific Identification',
      foreignCurrency: true,
    });
    expect(preset.valuationMethod).toBe('Specific Identification');
    expect(preset.batchesFollowMethod).toBe(true);
    expect(preset.items.foreignCurrency).toBe(true);
    expect(
      presetFor(['trade'], 'company', { valuationMethod: 'Moving Average' })
        .batchesFollowMethod,
    ).toBe(false);
  });

  test('industries that are not built yet add no module and no order step for services', () => {
    // Sản xuất is built (2026-12-21): its preset switches it on; Dự án (service) is not, so it adds nothing.
    expect(presetFor(['manufacturing'], 'company').modules).toEqual([
      'accounting',
      'purchasing',
      'stock',
      'sales',
      'manufacturing',
    ]);
    expect(presetFor(['service'], 'company').modules).not.toContain('projects');
    expect(presetFor(['service'], 'company').items.purchaseOrdering).toBe(
      false,
    );
  });

  test('every item a preset names is a key of the manifest', () => {
    for (const scale of ['household', 'micro', 'company'] as const)
      for (const key of Object.keys(presetFor(['trade'], scale).items))
        expect(FEATURE_KEYS as readonly string[]).toContain(key);
  });
});
