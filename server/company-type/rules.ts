import type { LegalLookupRow } from './legal-data.js';
import { LEGAL_SEED, LegalParameterMissing } from './legal-data.js';
import {
  INDUSTRIES,
  ScaleAnswerError,
  readyIndustries,
  resolveScale,
  type EmployeesBand,
  type Industry,
  type Regime,
  type RevenueBand,
  type Scale,
  type TaxBasis,
} from './presets.js';

/** What `PUT /api/erp/company-type` writes: the answers and the result of them (docs/design/loai-cong-ty-plan.md, 3.2). */
export interface CompanyTypeInput {
  readonly industries: readonly string[];
  readonly primaryIndustry: string | null;
  readonly scale: Scale;
  readonly regime: Regime;
  readonly employeesBand: EmployeesBand | null;
  readonly revenueBand: RevenueBand | null;
  readonly capitalOver3: boolean | null;
  readonly selfBooked: boolean | null;
  readonly incomeTaxBasis: TaxBasis | null;
  /** `YYYY-MM-DD`: the first day of the fiscal year the basis applies from. */
  readonly incomeTaxBasisFrom: string | null;
}

export interface CompanyTypeIssue {
  readonly field: string;
  readonly code: string;
}

const REGIMES: Readonly<Record<Scale, readonly Regime[]>> = {
  household: ['tt152'],
  micro: ['tt58', 'tt133'],
  company: ['tt133', 'tt99'],
};

const PRODUCTION: readonly string[] = ['manufacturing', 'construction'];

/**
 * The structural rules of a stored type, none of which needs the database: the industries (only those built, at least one, the
 * primary one named when they belong to both revenue ceilings), the scale and the books that go with it, the answers that must be
 * there and agree with the scale, and the tax basis the law allows. Answers are optional only for a company, whose type may be
 * inferred (`source = 'inferred'` keeps none).
 *
 * `keep` is what the stored row already holds: an industry that was inferred and is not built yet stays valid until it is removed.
 */
export function checkCompanyType(
  input: CompanyTypeInput,
  options: {
    readonly onDate: string;
    readonly keepIndustries?: readonly string[];
    readonly legal?: readonly LegalLookupRow[];
    readonly built?: readonly string[];
  },
): CompanyTypeIssue[] {
  const issues: CompanyTypeIssue[] = [];
  const fail = (field: string, code: string) => issues.push({ field, code });
  const known = INDUSTRIES as readonly string[];
  const ready = readyIndustries(options.built) as readonly string[];
  const keep = options.keepIndustries ?? [];

  if (!input.industries.length) fail('industries', 'INDUSTRY_REQUIRED');
  if (new Set(input.industries).size !== input.industries.length)
    fail('industries', 'INDUSTRY_DUPLICATE');
  for (const industry of input.industries) {
    if (!known.includes(industry)) fail('industries', 'INDUSTRY_UNKNOWN');
    else if (!ready.includes(industry) && !keep.includes(industry))
      fail('industries', 'INDUSTRY_NOT_BUILT');
  }
  const production = input.industries.filter((industry) =>
    PRODUCTION.includes(industry),
  );
  const mixed =
    production.length > 0 && production.length < input.industries.length;
  if (mixed && !input.primaryIndustry)
    fail('primaryIndustry', 'PRIMARY_REQUIRED');
  if (
    input.primaryIndustry &&
    !input.industries.includes(input.primaryIndustry)
  )
    fail('primaryIndustry', 'PRIMARY_NOT_SELECTED');

  if (!REGIMES[input.scale].includes(input.regime))
    fail('regime', 'REGIME_NOT_FOR_SCALE');
  if (input.scale === 'household' && input.selfBooked !== true)
    fail('selfBooked', 'HOUSEHOLD_SELF_BOOKED');
  if (input.scale === 'micro') {
    if (input.selfBooked === null) fail('selfBooked', 'SELF_BOOKED_REQUIRED');
    else if ((input.selfBooked ? 'tt58' : 'tt133') !== input.regime)
      fail('regime', 'REGIME_NOT_FOR_BOOKS');
  }
  if (input.scale === 'company' && input.selfBooked !== null)
    fail('selfBooked', 'SELF_BOOKED_ONLY_MICRO');

  if (
    input.incomeTaxBasisFrom &&
    !/^\d{4}-\d{2}-\d{2}$/u.test(input.incomeTaxBasisFrom)
  )
    fail('incomeTaxBasisFrom', 'DATE_INVALID');
  if (input.incomeTaxBasis === null && input.incomeTaxBasisFrom)
    fail('incomeTaxBasisFrom', 'BASIS_FROM_WITHOUT_BASIS');

  // Household and micro need their answers: nothing else tells how the books are kept.
  const answered =
    input.employeesBand !== null ||
    input.revenueBand !== null ||
    input.capitalOver3 !== null;
  if (input.scale !== 'company' && !input.revenueBand)
    fail('revenueBand', 'ANSWER_REQUIRED');
  if (input.scale === 'micro' && !input.employeesBand)
    fail('employeesBand', 'ANSWER_REQUIRED');
  if (input.scale === 'household' && input.employeesBand !== null)
    fail('employeesBand', 'NOT_ASKED_OF_HOUSEHOLD');
  if (issues.length || (input.scale === 'company' && !answered)) {
    // A company without answers (inferred) cannot be read against the table; the basis must then be empty.
    if (
      !issues.length &&
      input.scale === 'company' &&
      input.incomeTaxBasis !== null
    )
      fail('incomeTaxBasis', 'BASIS_NOT_ALLOWED');
    return issues;
  }

  try {
    const result = resolveScale(
      {
        entity: input.scale === 'household' ? 'household' : 'company',
        industries: input.industries as readonly Industry[],
        primaryIndustry: input.primaryIndustry as Industry | null,
        employeesBand: input.employeesBand,
        revenueBand: input.revenueBand,
        capitalOver3: input.capitalOver3,
        selfBooked: input.scale === 'company' ? null : input.selfBooked,
        incomeTaxBasis: input.incomeTaxBasis,
        regime:
          input.scale === 'company' && input.regime !== 'tt152'
            ? (input.regime as 'tt133' | 'tt99')
            : null,
      },
      options.onDate,
      options.legal ?? LEGAL_SEED,
    );
    if (!result.complete) {
      // The one open question that is the person's to answer: which income tax basis.
      if (result.next === 'incomeTaxBasis')
        fail('incomeTaxBasis', 'BASIS_REQUIRED');
      else fail('answers', 'ANSWERS_INCOMPLETE');
    } else {
      if (result.scale !== input.scale) fail('scale', 'SCALE_NOT_FROM_ANSWERS');
      // A basis the law does not offer is stored empty, and the other way round.
      if (result.incomeTaxBasis !== input.incomeTaxBasis)
        fail('incomeTaxBasis', 'BASIS_NOT_ALLOWED');
    }
  } catch (error) {
    if (error instanceof ScaleAnswerError) fail('answers', error.code);
    else if (error instanceof LegalParameterMissing)
      fail('answers', 'LEGAL_PARAMETER_MISSING');
    else throw error;
  }
  return issues;
}
