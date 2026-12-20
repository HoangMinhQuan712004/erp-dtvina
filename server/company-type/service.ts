import {
  isUniqueConstraintViolation,
  type DatabaseConnection,
  type DatabaseManager,
} from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { AuditService } from '../audit/service.js';
import { LEGAL_SEED, type LegalRow } from './legal-data.js';
import type { Regime } from './presets.js';
import { checkCompanyType, type CompanyTypeInput } from './rules.js';

/**
 * The company's type (docs/design/loai-cong-ty-plan.md, 3.2): one row, `id = 'main'`. Read again in every request and written with
 * the `version` the editor read, so two administrators never overwrite each other and a second process answers what the first wrote.
 */
export const COMPANY_TYPE_ID = 'main';
export const COMPANY_TYPE_OBJECT = 'companyType';
export const COMPANY_TYPE_AUDIT_ACTION = 'features.companyTypeUpdate';

export type CompanyTypeCode =
  | 'COMPANY_TYPE_STALE'
  | 'COMPANY_TYPE_INVALID'
  | 'COMPANY_TYPE_REGIME_LOCKED'
  | 'COMPANY_TYPE_SCALE_LOCKED';

export class CompanyTypeError extends Error {
  constructor(
    readonly code: CompanyTypeCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'CompanyTypeError';
  }
}

export interface CompanyTypeRecord extends CompanyTypeInput {
  readonly source: 'chosen' | 'inferred' | 'preset';
  readonly applied: readonly string[];
  readonly appliedAt: string | null;
  readonly updatedAt: string;
  readonly updatedById: string | null;
}

export interface CompanyTypeView {
  /** 0 while nothing is stored: the first save then writes version 1. */
  readonly version: number;
  /** Null while the company has no type (a new installation that has not been through the setup). */
  readonly type: CompanyTypeRecord | null;
}

interface Row {
  industries: string;
  primaryIndustry: string | null;
  scale: string;
  regime: string;
  employeesBand: string | null;
  revenueBand: string | null;
  capitalOver3: boolean | number | null;
  selfBooked: boolean | number | null;
  incomeTaxBasis: string | null;
  incomeTaxBasisFrom: string | Date | null;
  source: string;
  applied: string;
  appliedAt: string | Date | null;
  version: number | string;
  updatedAt: string | Date;
  updatedById: string | null;
}

const COLUMNS = [
  'industries',
  'primaryIndustry',
  'scale',
  'regime',
  'employeesBand',
  'revenueBand',
  'capitalOver3',
  'selfBooked',
  'incomeTaxBasis',
  'incomeTaxBasisFrom',
  'source',
  'applied',
  'appliedAt',
  'version',
  'updatedAt',
  'updatedById',
] as const;

/** The key of the chart of accounts each regime loads; `tt99` loads its own, the other three the TT133 one (plan 3.2). */
const CHART_OF_REGIME: Readonly<Record<Regime, string>> = {
  tt99: 'vn_tt99_2025',
  tt133: 'vn_tt133_2016',
  tt58: 'vn_tt133_2016',
  tt152: 'vn_tt133_2016',
};

const bool = (value: boolean | number | null): boolean | null =>
  value === null ? null : Boolean(value);

const isoDay = (value: string | Date): string =>
  value instanceof Date
    ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
    : value.slice(0, 10);

const isoTime = (value: string | Date): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

/** Today in Vietnam, the day the thresholds of the law are read on. */
const today = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(),
  );

interface Deps {
  readonly database: DatabaseManager;
  readonly audit: () => AuditService | undefined;
}

export class CompanyTypeService {
  constructor(private readonly deps: Deps) {}

  private get connection(): DatabaseConnection {
    return this.deps.database.connection();
  }

  async read(
    connection: DatabaseConnection = this.connection,
  ): Promise<CompanyTypeView> {
    const rows = await connection.query
      .selectFrom('companyTypes')
      .select([...COLUMNS])
      .where('id', '=', COMPANY_TYPE_ID)
      .execute<Row>();
    const row = rows[0];
    if (!row) return { version: 0, type: null };
    return {
      version: Number(row.version),
      type: {
        industries: JSON.parse(row.industries) as string[],
        primaryIndustry: row.primaryIndustry,
        scale: row.scale as CompanyTypeInput['scale'],
        regime: row.regime as Regime,
        employeesBand: row.employeesBand as CompanyTypeInput['employeesBand'],
        revenueBand: row.revenueBand as CompanyTypeInput['revenueBand'],
        capitalOver3: bool(row.capitalOver3),
        selfBooked: bool(row.selfBooked),
        incomeTaxBasis:
          row.incomeTaxBasis as CompanyTypeInput['incomeTaxBasis'],
        incomeTaxBasisFrom: row.incomeTaxBasisFrom
          ? isoDay(row.incomeTaxBasisFrom)
          : null,
        source: row.source as CompanyTypeRecord['source'],
        applied: JSON.parse(row.applied) as string[],
        appliedAt: row.appliedAt ? isoTime(row.appliedAt) : null,
        updatedAt: isoTime(row.updatedAt),
        updatedById: row.updatedById,
      },
    };
  }

  /** The thresholds of the law: the table when the seed has run, the seed's own list when it has not (a migration test). */
  async legal(
    connection: DatabaseConnection = this.connection,
  ): Promise<readonly LegalRow[]> {
    const rows = await connection.query
      .selectFrom('legalParameters')
      .select([
        'key',
        'effectiveFrom',
        'numericValue',
        'textValue',
        'unit',
        'sourceRef',
      ])
      .execute<{
        key: string;
        effectiveFrom: string | Date;
        numericValue: number | string | null;
        textValue: string | null;
        unit: LegalRow['unit'];
        sourceRef: string;
      }>();
    if (!rows.length) return LEGAL_SEED;
    return rows.map((row) => ({
      key: row.key,
      effectiveFrom: isoDay(row.effectiveFrom),
      numericValue: row.numericValue === null ? null : Number(row.numericValue),
      textValue: row.textValue,
      unit: row.unit,
      sourceRef: row.sourceRef,
    }));
  }

  /**
   * Replaces the type. `version` is the one the editor read: another save since then answers `COMPANY_TYPE_STALE` and nothing
   * changes (which also makes a retry safe). The answers are checked against the table of the law on today's date; the scale of
   * a household and the books of the ledger are locked once the ledger has entries.
   */
  async save(
    actorId: string,
    input: CompanyTypeInput & { readonly version: number },
  ): Promise<CompanyTypeView> {
    const { version, ...type } = input;
    const stale = () =>
      new CompanyTypeError(
        'COMPANY_TYPE_STALE',
        'The company type was changed meanwhile. Read it again.',
      );
    await this.connection.transaction(async (tx) => {
      const stored = await this.read(tx);
      if (stored.version !== version) throw stale();
      const issues = checkCompanyType(type, {
        onDate: today(),
        keepIndustries: stored.type?.industries ?? [],
        legal: await this.legal(tx),
      });
      if (issues.length)
        throw new CompanyTypeError(
          'COMPANY_TYPE_INVALID',
          'The company type is not valid.',
          { issues },
        );
      await this.checkLocks(tx, stored.type, type);
      const now = new Date();
      const values = {
        industries: JSON.stringify(type.industries),
        primaryIndustry: type.primaryIndustry,
        scale: type.scale,
        regime: type.regime,
        employeesBand: type.employeesBand,
        revenueBand: type.revenueBand,
        capitalOver3: type.capitalOver3,
        selfBooked: type.selfBooked,
        incomeTaxBasis: type.incomeTaxBasis,
        incomeTaxBasisFrom: type.incomeTaxBasisFrom,
        source: 'chosen',
        version: stored.version + 1,
        updatedAt: now,
        updatedById: actorId,
      };
      if (!stored.type) {
        // Two first saves: the primary key lets one through.
        try {
          await tx.query
            .insertInto('companyTypes')
            .values({
              id: COMPANY_TYPE_ID,
              ...values,
              applied: '[]',
              appliedAt: null,
            })
            .execute();
        } catch (error) {
          if (isUniqueConstraintViolation(error)) throw stale();
          throw error;
        }
      } else {
        const result = await tx.query
          .updateTable('companyTypes')
          .set(values)
          .where('id', '=', COMPANY_TYPE_ID)
          .where('version', '=', stored.version)
          .execute();
        if (touched(result) === 0) throw stale();
      }
      await this.deps.audit()?.record(tx, {
        category: 'admin',
        action: COMPANY_TYPE_AUDIT_ACTION,
        actor: { type: 'user', id: actorId },
        objectType: COMPANY_TYPE_OBJECT,
        objectId: COMPANY_TYPE_ID,
        objectLabel: 'Company type',
        changes: { fields: changed(stored.type, type) },
      });
    });
    return this.read();
  }

  /** Whether the ledger has a posted entry: the books and the household scale no longer change then. */
  private async ledgerUsed(connection: DatabaseConnection): Promise<boolean> {
    const rows = await connection.query
      .selectFrom('glEntries')
      .select(['id'])
      .limit(1)
      .execute<{ id: string }>();
    return rows.length > 0;
  }

  private async checkLocks(
    tx: DatabaseConnection,
    before: CompanyTypeRecord | null,
    after: CompanyTypeInput,
  ): Promise<void> {
    if (!before) return;
    const householdChange =
      (before.scale === 'household') !== (after.scale === 'household');
    const chartChange =
      CHART_OF_REGIME[before.regime] !== CHART_OF_REGIME[after.regime];
    if (!householdChange && !chartChange) return;
    if (!(await this.ledgerUsed(tx))) return;
    // A household is a different legal person from a company, and the chart cannot be loaded over entries.
    if (householdChange)
      throw new CompanyTypeError(
        'COMPANY_TYPE_SCALE_LOCKED',
        'A household does not become a company, or the other way round, once vouchers are posted.',
      );
    throw new CompanyTypeError(
      'COMPANY_TYPE_REGIME_LOCKED',
      'The books cannot change between TT133 and TT99 once entries are posted.',
    );
  }
}

const FIELDS = [
  'industries',
  'primaryIndustry',
  'scale',
  'regime',
  'employeesBand',
  'revenueBand',
  'capitalOver3',
  'selfBooked',
  'incomeTaxBasis',
  'incomeTaxBasisFrom',
] as const;

/** The fields that differ, for the audit row (`from` is null for the first save). */
function changed(
  before: CompanyTypeRecord | null,
  after: CompanyTypeInput,
): Record<string, { from: unknown; to: unknown }> {
  const fields: Record<string, { from: unknown; to: unknown }> = {};
  for (const field of FIELDS) {
    const from = before ? before[field] : null;
    const to = after[field];
    if (JSON.stringify(from) !== JSON.stringify(to))
      fields[field] = { from, to };
  }
  return fields;
}

/** `execute()` answers one result per statement; its count is `numUpdatedRows` or `numAffectedRows`. */
function touched(result: unknown): number {
  const first = (Array.isArray(result) ? result[0] : result) as
    { numUpdatedRows?: unknown; numAffectedRows?: unknown } | undefined;
  return Number(first?.numUpdatedRows ?? first?.numAffectedRows ?? 1);
}

export const companyTypeServiceToken: ServiceToken<CompanyTypeService> =
  createServiceToken<CompanyTypeService>('erp2.companyType');
