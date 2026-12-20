import { LEGAL_SEED, type LegalLookupRow } from './legal-data.js';
import {
  ScaleAnswerError,
  resolveScale,
  type EmployeesBand,
  type Industry,
  type RevenueBand,
  type TaxBasis,
} from './presets.js';
import { checkCompanyType, type CompanyTypeInput } from './rules.js';

/**
 * `features.preset` of a project's configuration: the answers a project that is its own product sets in advance, so the person
 * never sees the three setup steps (docs/design/loai-cong-ty.md, "Về sau"). Stored with `source = 'preset'` by the setup (đợt 6);
 * here it is only read and checked, so a wrong preset stops the application from starting instead of failing at the first setup.
 */
export interface CompanyTypePreset {
  /** Absent means a company. */
  readonly entity?: 'company' | 'household';
  readonly industries: readonly string[];
  readonly primaryIndustry?: string | null;
  readonly employeesBand?: EmployeesBand | null;
  readonly revenueBand?: RevenueBand | null;
  readonly capitalOver3?: boolean | null;
  readonly selfBooked?: boolean | null;
  readonly incomeTaxBasis?: TaxBasis | null;
  /** A company that is not micro: TT133 (chosen for it) or TT99. */
  readonly regime?: 'tt133' | 'tt99' | null;
}

/** The type the preset leads to, or the codes of what is wrong with it. */
export function typeFromPreset(
  preset: CompanyTypePreset,
  onDate: string,
  legal: readonly LegalLookupRow[] = LEGAL_SEED,
):
  | { readonly type: CompanyTypeInput; readonly issues: readonly [] }
  | { readonly type: null; readonly issues: readonly string[] } {
  try {
    const result = resolveScale(
      {
        entity: preset.entity ?? 'company',
        industries: preset.industries as readonly Industry[],
        primaryIndustry: (preset.primaryIndustry ?? null) as Industry | null,
        employeesBand: preset.employeesBand ?? null,
        revenueBand: preset.revenueBand ?? null,
        capitalOver3: preset.capitalOver3 ?? null,
        selfBooked: preset.selfBooked ?? null,
        incomeTaxBasis: preset.incomeTaxBasis ?? null,
        regime: preset.regime ?? null,
      },
      onDate,
      legal,
    );
    if (!result.complete || !result.scale || !result.regime)
      return {
        type: null,
        issues: [`ANSWERS_INCOMPLETE:${result.next ?? 'unknown'}`],
      };
    const type: CompanyTypeInput = {
      industries: preset.industries,
      primaryIndustry: preset.primaryIndustry ?? null,
      scale: result.scale,
      regime: result.regime,
      employeesBand: preset.employeesBand ?? null,
      revenueBand: preset.revenueBand ?? null,
      capitalOver3: preset.capitalOver3 ?? null,
      selfBooked: result.selfBooked,
      incomeTaxBasis: result.incomeTaxBasis,
      incomeTaxBasisFrom: null,
    };
    const issues = checkCompanyType(type, { onDate, legal });
    if (issues.length)
      return {
        type: null,
        issues: issues.map((issue) => `${issue.field}:${issue.code}`),
      };
    return { type, issues: [] };
  } catch (error) {
    if (error instanceof ScaleAnswerError)
      return { type: null, issues: [`answers:${error.code}`] };
    throw error;
  }
}
