import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';

import {
  installCommonMasters,
  installCompanyMasters,
} from '../catalogs/default-masters/install.js';
import type { AccountingService } from '../accounting/service.js';
import { FRAMEWORK_CHART_KEY } from '../accounting/framework.js';
import type { SetupService } from '../accounting/setup.js';
import type { DocumentCaller } from '../documents/service.js';
import type { FeaturesService } from '../features/service.js';
import { writeDefaultMethod } from '../stock/context.js';
import { LEGAL_SEED, LegalParameterMissing } from './legal-data.js';
import {
  CompanyTypeError,
  type CompanyTypeService,
} from './service.js';
import {
  MODULES_BUILT,
  ScaleAnswerError,
  presetFor,
  resolveScale,
  type EmployeesBand,
  type Industry,
  type PeriodKind,
  type RevenueBand,
  type TaxBasis,
  type ValuationMethod,
  type VatMethod,
} from './presets.js';

/**
 * Loại công ty, đợt 6 (docs/design/loai-cong-ty-plan.md): applies the first setup part by part. The person's answers become the
 * company's type and a stored plan; then each part runs in a transaction of its own and is written to `companyTypes.applied` when
 * it is done, so a request that stops half way leaves what finished, and sending the setup again does only the rest.
 *
 * - `declare`: company name, tax code, address, the chart of the regime and the first fiscal year (`SetupService.declare`).
 * - `features`: the modules and small items that are on, in one save of the toggles.
 * - `masters`: the default masters (units, banks, provinces, payment terms, warehouses…); every row that exists by name stays.
 * - `choices`: how stock is valued, the period of the average price, how VAT is paid.
 * - `location`: the first business place. Nothing is made here yet: Bán hàng adds the table and the copy of the company's address
 *   (plan, section 5); the part is kept so that it is applied, and a later release can fill it in without a change of the screen.
 *
 * Two requests at once: one takes the lease (`claimedUntil`) and applies; the other answers the progress. Nothing is kept in
 * memory, so the other request may come to another process.
 */
export const SETUP_PARTS = [
  'declare',
  'features',
  'masters',
  'choices',
  'location',
] as const;
export type SetupPartKey = (typeof SETUP_PARTS)[number];

/** How long one request holds the lease. A request that died leaves a lease that runs out. */
const LEASE_MS = 5 * 60_000;

/** The small items the setup lists next to the modules; each is a key of the manifest. */
export const SETUP_ITEMS: readonly string[] = [
  'purchaseOrdering',
  'fixedAssets',
  'foreignCurrency',
];

/** The keys the setup decides: the modules that are built and the small items it lists. */
export const SETUP_KEYS: readonly string[] = [...MODULES_BUILT, ...SETUP_ITEMS];

/** What the person confirmed on the three steps; stored as `companyTypes.plan`. */
export interface SetupPlan {
  readonly companyName: string;
  readonly taxId: string | null;
  readonly address: string | null;
  /** `YYYY-MM-DD`, the first day of the first fiscal year. */
  readonly fiscalYearStart: string;
  /** Null when Kho is off. */
  readonly valuationMethod: ValuationMethod | null;
  /** Read only with the method Weighted Average (Period). */
  readonly valuationPeriodKind: PeriodKind | null;
  readonly vatMethod: VatMethod;
  /** The keys of {@link SETUP_KEYS} that are on; every other key of it is switched off. */
  readonly enable: readonly string[];
}

/** The answers of the first two steps, as the screen asks them. */
export interface SetupAnswers {
  readonly industries: readonly Industry[];
  readonly primaryIndustry: Industry | null;
  readonly employeesBand: EmployeesBand | null;
  readonly revenueBand: RevenueBand | null;
  readonly capitalOver3: boolean | null;
  readonly selfBooked: boolean | null;
  readonly incomeTaxBasis: TaxBasis | null;
  /** Of a company that is not micro: `tt133` when null. */
  readonly regime: 'tt133' | 'tt99' | null;
}

export type SetupInput = SetupPlan & SetupAnswers;

export interface SetupPartState {
  readonly key: SetupPartKey;
  readonly state: 'done' | 'waiting' | 'failed';
  readonly error?: { readonly code: string; readonly message: string };
}

export interface SetupProgress {
  /** `none`: no type yet (the setup has not begun); `pending`: begun, not every part is applied; `applied`: over. */
  readonly state: 'none' | 'pending' | 'applied';
  /** Another request is applying the parts right now. */
  readonly busy: boolean;
  readonly regime: string | null;
  readonly parts: readonly SetupPartState[];
}

export class SetupApplyError extends Error {
  constructor(
    readonly code:
      | 'SETUP_INVALID'
      | 'SETUP_NOTHING_TO_RESUME'
      | 'SETUP_PART_FAILED'
      | 'SETUP_VAT_DIRECT_UNAVAILABLE',
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'SetupApplyError';
  }
}

interface Extras {
  readonly plan: SetupPlan | null;
  readonly applied: readonly SetupPartKey[];
  readonly appliedAt: string | Date | null;
  readonly claimedUntil: string | Date | null;
  readonly failure: { part: SetupPartKey; code: string; message: string } | null;
  readonly regime: string | null;
  readonly version: number;
}

interface Row {
  plan: string | null;
  applied: string;
  appliedAt: string | Date | null;
  claimedUntil: string | Date | null;
  failure: string | null;
  regime: string;
  version: number | string;
}

export interface SetupApplyDeps {
  readonly database: DatabaseManager;
  readonly types: CompanyTypeService;
  readonly features: () => FeaturesService;
  readonly accounting: () => AccountingService;
  /**
   * The setup service for the books the plan keeps: `unattended` is true when Kế toán is not one of the parts that are on (the books
   * are then kept underneath, and nobody is asked about them), with the chart of this regime.
   */
  readonly setup: (books: {
    readonly unattended: boolean;
    readonly regime: string;
  }) => SetupService;
  /** Drops what the posting service holds of the company, after the method of valuation was written. */
  readonly forget: () => void;
  /**
   * The regime the project's configuration names for the hidden books (`FEATURES_ACCOUNTING_REGIME`). Read only while the
   * project's ceiling closes Kế toán: nobody is asked about the regime then (docs/design/tat-phan-he.md, "Kế toán chạy ngầm").
   */
  readonly hiddenRegime?: 'tt99' | 'tt133';
}

/** What the project's ceiling and the toggles close, as the setup needs to read it. */
interface Closing {
  /** The keys the project's configuration leaves out (and what needs them): nobody switches them on. */
  readonly ceiling: ReadonlySet<string>;
  readonly taxLocationsOff: boolean;
}

/** `execute()` answers one result per statement; its count is `numUpdatedRows` or `numAffectedRows`. */
function touched(result: unknown): number {
  const first = (Array.isArray(result) ? result[0] : result) as
    | { numUpdatedRows?: unknown; numAffectedRows?: unknown }
    | undefined;
  return Number(first?.numUpdatedRows ?? first?.numAffectedRows ?? 1);
}

const isDay = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value
  );
};

const today = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(),
  );

const chartOf = (regime: string): string =>
  regime === 'tt99' ? FRAMEWORK_CHART_KEY.tt99 : FRAMEWORK_CHART_KEY.tt133;

/** Whether the plan keeps Kế toán on. */
export const booksOn = (plan: Pick<SetupPlan, 'enable'>): boolean =>
  plan.enable.includes('accounting');

export class SetupApply {
  constructor(private readonly deps: SetupApplyDeps) {}

  private get connection(): DatabaseConnection {
    return this.deps.database.connection();
  }

  /** Where the setup stands. One read of one row. */
  async progress(
    connection: DatabaseConnection = this.connection,
  ): Promise<SetupProgress> {
    const extras = await this.extras(connection);
    if (!extras) return { state: 'none', busy: false, regime: null, parts: [] };
    return {
      state: extras.appliedAt ? 'applied' : 'pending',
      busy: extras.claimedUntil !== null && new Date(extras.claimedUntil) > new Date(),
      regime: extras.regime,
      parts: SETUP_PARTS.map((key): SetupPartState => {
        if (extras.appliedAt || extras.applied.includes(key))
          return { key, state: 'done' };
        if (extras.failure?.part === key)
          return {
            key,
            state: 'failed',
            error: { code: extras.failure.code, message: extras.failure.message },
          };
        return { key, state: 'waiting' };
      }),
    };
  }

  /** The plan to carry on with, or null. */
  async storedPlan(): Promise<SetupPlan | null> {
    return (await this.extras(this.connection))?.plan ?? null;
  }

  /**
   * Takes the answers (or, with `input` null, carries on with the stored plan) and applies every part not applied yet.
   * Answers sent while no part is applied replace the stored plan; once a part is applied the stored plan is the one that goes on.
   * Throws {@link CompanyTypeError} or {@link SetupApplyError} for answers that are not valid; a part that fails does not throw: the
   * progress names it.
   */
  async run(
    caller: DocumentCaller,
    input: SetupInput | null,
  ): Promise<SetupProgress> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const view = await this.deps.types.read();
      const extras = await this.extras(this.connection);
      if (extras?.appliedAt) return this.progress();
      const claimed =
        extras?.claimedUntil != null &&
        new Date(extras.claimedUntil) > new Date();
      if (claimed) return this.progress();
      const fresh = !extras || (extras.applied.length === 0 && !extras.appliedAt);
      let plan = extras?.plan ?? null;
      // Answers sent while some parts are applied are not lost: they replace the choices of the parts that can still be redone
      // (what is switched on, how stock is valued, how VAT is paid), and those parts run again. The company's own details, its
      // type and its books stay as the first request wrote them. This is the way out of a setup that stopped on a choice.
      const edit = Boolean(input && !fresh && extras?.plan && !extras.appliedAt);
      if (input && (fresh || edit)) {
        const closing = await this.closing();
        const answers = await this.normalised(input, closing);
        this.checkInput(
          answers,
          !(await this.deps.features().closed()).has('periodValuation'),
          closing,
        );
        if (fresh) {
          const type = this.typeOf(answers);
          try {
            await this.deps.types.save(caller.userId, {
              ...type,
              version: view.version,
            });
          } catch (error) {
            // Two first saves, or the type was saved meanwhile: read again and go on from what is stored.
            if (
              error instanceof CompanyTypeError &&
              error.code === 'COMPANY_TYPE_STALE'
            )
              continue;
            throw error;
          }
          plan = {
            companyName: answers.companyName.trim(),
            taxId: answers.taxId?.trim() || null,
            address: answers.address?.trim() || null,
            fiscalYearStart: answers.fiscalYearStart,
            valuationMethod: answers.valuationMethod,
            valuationPeriodKind: answers.valuationPeriodKind,
            vatMethod: answers.vatMethod,
            enable: [...new Set(answers.enable)],
          };
        } else if (plan) {
          plan = {
            ...plan,
            valuationMethod: answers.valuationMethod,
            valuationPeriodKind: answers.valuationPeriodKind,
            vatMethod: answers.vatMethod,
            enable: [...new Set(answers.enable)],
          };
        }
        // Not while another request holds the lease: its parts run against the plan it read.
        const written = await this.connection.query
          .updateTable('companyTypes')
          .set({
            plan: JSON.stringify(plan),
            failure: null,
            ...(edit
              ? {
                  applied: JSON.stringify(
                    (extras?.applied ?? []).filter(
                      (key) => key !== 'features' && key !== 'choices',
                    ),
                  ),
                }
              : {}),
          })
          .where('id', '=', 'main')
          .where((eb) =>
            eb.or([
              eb('claimedUntil', 'is', null),
              eb('claimedUntil', '<', new Date()),
            ]),
          )
          .execute();
        if (touched(written) === 0) return this.progress();
      }
      if (!plan)
        throw new SetupApplyError(
          'SETUP_NOTHING_TO_RESUME',
          'There is no setup to carry on: send the answers.',
        );
      if (!(await this.claim())) return this.progress();
      try {
        await this.apply(caller, plan);
      } finally {
        await this.release();
      }
      return this.progress();
    }
    return this.progress();
  }

  // ---- what the project leaves out -----------------------------------------------------------------------------------------

  private async closing(): Promise<Closing> {
    const features = this.deps.features();
    const view = await features.settings();
    return {
      ceiling: new Set(
        view.items.filter((item) => item.lockedByCeiling).map((item) => item.key),
      ),
      taxLocationsOff: (await features.closed()).has('salesTaxLocations'),
    };
  }

  /**
   * The answers as this installation can take them. A key the project's ceiling closes is never switched on (a setup that asked for
   * Kế toán when the books are hidden would run the declaration as if somebody keeps them, and stop at the fiscal year). With the
   * books closed the regime is the configured one, not an answer. A business under the revenue threshold that would pay VAT by the
   * direct method pays it by deduction when the tax industry groups are off: a business may choose deduction of its own accord
   * (VAT law consolidated text 114, Article 11, clause 2, point b; Article 12, clause 2, point a1).
   */
  private async normalised(
    input: SetupInput,
    closing: Closing,
  ): Promise<SetupInput> {
    let next: SetupInput = {
      ...input,
      enable: input.enable.filter((key) => !closing.ceiling.has(key)),
    };
    // The first fiscal year of hidden books is opened for today by the server; the day the person typed (if any) is not read.
    if (closing.ceiling.has('accounting'))
      next = { ...next, fiscalYearStart: `${today().slice(0, 4)}-01-01` };
    if (closing.ceiling.has('accounting') && this.deps.hiddenRegime) {
      if (this.deps.hiddenRegime === 'tt99') {
        try {
          this.typeOf({ ...next, regime: 'tt99' });
          next = { ...next, regime: 'tt99' };
        } catch {
          next = { ...next, regime: null };
        }
      } else next = { ...next, regime: null };
    }
    if (next.vatMethod === 'direct' && closing.taxLocationsOff) {
      try {
        if (this.typeOf(next).scale !== 'household')
          next = { ...next, vatMethod: 'deduction' };
      } catch {
        // The answers are not valid: `checkInput` says so.
      }
    }
    return next;
  }

  /** The stored plan as it is applied now: the same rules, for a plan stored before the ceiling was read or by an older release. */
  private async effective(plan: SetupPlan): Promise<SetupPlan> {
    const closing = await this.closing();
    const enable = plan.enable.filter((key) => !closing.ceiling.has(key));
    let vatMethod = plan.vatMethod;
    if (vatMethod === 'direct' && closing.taxLocationsOff) {
      const type = (await this.deps.types.read()).type;
      if (type && type.scale !== 'household') vatMethod = 'deduction';
    }
    return { ...plan, enable, vatMethod };
  }

  // ---- checks -------------------------------------------------------------------------------------------------------------

  private checkInput(
    input: SetupInput,
    periodValuation: boolean,
    closing: Closing,
  ): void {
    const issues: { field: string; code: string }[] = [];
    const fail = (field: string, code: string) => issues.push({ field, code });
    if (!input.companyName.trim()) fail('companyName', 'COMPANY_NAME_REQUIRED');
    if (!isDay(input.fiscalYearStart))
      fail('fiscalYearStart', 'FISCAL_YEAR_START_INVALID');
    else if (
      input.regime === 'tt99' &&
      input.fiscalYearStart < '2026-01-01'
    )
      fail('fiscalYearStart', 'TT99_START');
    const unknown = input.enable.filter((key) => !SETUP_KEYS.includes(key));
    if (unknown.length) fail('enable', 'PART_UNKNOWN');
    const stockOn = input.enable.includes('stock');
    const type = (() => {
      try {
        return this.typeOf(input);
      } catch {
        return null;
      }
    })();
    if (type) {
      const preset = presetFor(
        input.industries,
        type.scale,
        {
          vatMethod: input.vatMethod,
          selfBooked: type.selfBooked,
          periodValuation,
        },
      );
      if (stockOn) {
        if (
          !input.valuationMethod ||
          !preset.valuationMethods.includes(input.valuationMethod)
        )
          fail('valuationMethod', 'VALUATION_METHOD_NOT_ALLOWED');
      } else if (input.valuationMethod)
        fail('valuationMethod', 'VALUATION_METHOD_WITHOUT_STOCK');
      if (
        input.vatMethod === 'direct' &&
        type.scale !== 'household' &&
        type.revenueBand !== 'under1'
      )
        fail('vatMethod', 'VAT_DIRECT_NOT_ALLOWED');
      if (type.scale === 'household' && input.vatMethod !== 'direct')
        fail('vatMethod', 'VAT_DIRECT_ONLY');
      // A household must pay VAT by the direct method (VAT law, Article 12, clause 2), which works by tax industry group.
      if (
        type.scale === 'household' &&
        input.vatMethod === 'direct' &&
        closing.taxLocationsOff
      )
        fail('vatMethod', 'VAT_DIRECT_UNAVAILABLE');
    }
    if (
      input.valuationPeriodKind &&
      !['month', 'quarter', 'year'].includes(input.valuationPeriodKind)
    )
      fail('valuationPeriodKind', 'PERIOD_KIND_INVALID');
    if (issues.length)
      throw new SetupApplyError('SETUP_INVALID', 'The setup is not valid.', {
        issues,
      });
  }

  /** The type the answers lead to: what the table of the law says, never what the screen sent as the result. */
  private typeOf(input: SetupInput) {
    try {
      const result = resolveScale(
        {
          entity: 'company',
          industries: input.industries,
          primaryIndustry: input.primaryIndustry,
          employeesBand: input.employeesBand,
          revenueBand: input.revenueBand,
          capitalOver3: input.capitalOver3,
          selfBooked: input.selfBooked,
          incomeTaxBasis: input.incomeTaxBasis,
          regime: input.regime,
        },
        today(),
        LEGAL_SEED,
      );
      if (!result.complete || !result.scale || !result.regime)
        throw new CompanyTypeError(
          'COMPANY_TYPE_INVALID',
          'The answers do not lead to a type yet.',
          { issues: [{ field: 'answers', code: 'ANSWERS_INCOMPLETE' }] },
        );
      return {
        industries: input.industries as readonly string[],
        primaryIndustry: input.primaryIndustry,
        scale: result.scale,
        regime: result.regime,
        employeesBand: input.employeesBand,
        revenueBand: input.revenueBand,
        capitalOver3: input.capitalOver3,
        selfBooked: result.selfBooked,
        incomeTaxBasis: result.incomeTaxBasis,
        incomeTaxBasisFrom: result.incomeTaxBasis ? input.fiscalYearStart : null,
      };
    } catch (error) {
      if (error instanceof ScaleAnswerError)
        throw new CompanyTypeError(
          'COMPANY_TYPE_INVALID',
          error.message,
          { issues: [{ field: 'answers', code: error.code }] },
        );
      if (error instanceof LegalParameterMissing)
        throw new CompanyTypeError(
          'COMPANY_TYPE_INVALID',
          error.message,
          { issues: [{ field: 'answers', code: 'LEGAL_PARAMETER_MISSING' }] },
        );
      throw error;
    }
  }

  // ---- the lease and the record ---------------------------------------------------------------------------------------------

  private async extras(
    connection: DatabaseConnection,
  ): Promise<Extras | null> {
    const rows = await connection.query
      .selectFrom('companyTypes')
      .select([
        'plan',
        'applied',
        'appliedAt',
        'claimedUntil',
        'failure',
        'regime',
        'version',
      ])
      .where('id', '=', 'main')
      .execute<Row>();
    const row = rows[0];
    if (!row) return null;
    return {
      plan: row.plan ? (JSON.parse(row.plan) as SetupPlan) : null,
      applied: (JSON.parse(row.applied) as string[]).filter(
        (key): key is SetupPartKey =>
          (SETUP_PARTS as readonly string[]).includes(key),
      ),
      appliedAt: row.appliedAt,
      claimedUntil: row.claimedUntil,
      failure: row.failure
        ? (JSON.parse(row.failure) as Extras['failure'])
        : null,
      regime: row.regime,
      version: Number(row.version),
    };
  }

  /** True when this request holds the lease: the update touches the row only when nobody else holds a lease that has not run out. */
  private async claim(): Promise<boolean> {
    const now = new Date();
    const result = await this.connection.query
      .updateTable('companyTypes')
      .set({ claimedUntil: new Date(now.getTime() + LEASE_MS) })
      .where('id', '=', 'main')
      .where((eb) =>
        eb.or([eb('claimedUntil', 'is', null), eb('claimedUntil', '<', now)]),
      )
      .execute();
    return touched(result) > 0;
  }

  private async release(): Promise<void> {
    await this.connection.query
      .updateTable('companyTypes')
      .set({ claimedUntil: null })
      .where('id', '=', 'main')
      .execute();
  }

  private async markApplied(
    key: SetupPartKey,
    last: boolean,
  ): Promise<void> {
    const extras = await this.extras(this.connection);
    const applied = [
      ...new Set([...(extras?.applied ?? []), key]),
    ] as SetupPartKey[];
    await this.connection.query
      .updateTable('companyTypes')
      .set({
        applied: JSON.stringify(applied),
        failure: null,
        ...(last ? { appliedAt: new Date() } : {}),
      })
      .where('id', '=', 'main')
      .execute();
  }

  private async fail(key: SetupPartKey, error: unknown): Promise<void> {
    const code =
      typeof (error as { code?: unknown }).code === 'string'
        ? (error as { code: string }).code
        : 'SETUP_PART_FAILED';
    const message =
      error instanceof Error ? error.message.slice(0, 300) : 'The part failed.';
    await this.connection.query
      .updateTable('companyTypes')
      .set({ failure: JSON.stringify({ part: key, code, message }) })
      .where('id', '=', 'main')
      .execute();
  }

  // ---- the parts ---------------------------------------------------------------------------------------------------------------

  /** Runs the parts that are not applied, in order, and stops at the first that fails. */
  private async apply(
    caller: DocumentCaller,
    stored: SetupPlan,
  ): Promise<void> {
    const plan = await this.effective(stored);
    const extras = await this.extras(this.connection);
    const done = new Set(extras?.applied ?? []);
    const regime = extras?.regime ?? 'tt133';
    for (const [index, key] of SETUP_PARTS.entries()) {
      if (done.has(key)) continue;
      try {
        await this.part(key, caller, plan, regime);
      } catch (error) {
        await this.fail(key, error);
        return;
      }
      await this.markApplied(key, index === SETUP_PARTS.length - 1);
    }
  }

  private async part(
    key: SetupPartKey,
    caller: DocumentCaller,
    plan: SetupPlan,
    regime: string,
  ): Promise<void> {
    switch (key) {
      case 'declare':
        await this.deps
          .setup({ unattended: !booksOn(plan), regime })
          .declare(caller, {
            companyName: plan.companyName,
            taxId: plan.taxId,
            address: plan.address,
            chart: chartOf(regime),
            fiscalYearStart: plan.fiscalYearStart,
          });
        return;
      case 'features':
        await this.features(caller.userId, plan);
        return;
      case 'masters':
        // `declare` installs them before it loads the chart (the chart's masters file points modes of payment at them); this is
        // the same install again where `declare` found the company already declared, and changes nothing where it did them.
        await this.connection.transaction(async (tx) => {
          await installCommonMasters(tx.query);
          await installCompanyMasters(tx.query);
        });
        return;
      case 'choices':
        await this.choices(caller.userId, plan);
        return;
      case 'location':
        return;
    }
  }

  /** The toggles in one save: what the plan names is on, the rest of the keys the setup decides is off. */
  private async features(actorId: string, plan: SetupPlan): Promise<void> {
    const features = this.deps.features();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const view = await features.settings();
      const off = new Set<string>(
        view.items
          .filter((item) => !item.enabled && item.offBecause === 'toggle')
          .map((item) => item.key),
      );
      for (const item of view.items) {
        if (!SETUP_KEYS.includes(item.key) || item.lockedByCeiling) continue;
        if (plan.enable.includes(item.key)) off.delete(item.key);
        else off.add(item.key);
      }
      try {
        await features.save(actorId, { version: view.version, disabled: [...off] });
        return;
      } catch (error) {
        if ((error as { code?: string }).code !== 'FEATURES_STALE' || attempt === 2)
          throw error;
      }
    }
  }

  /** How stock is valued, the period of the average price and how VAT is paid. */
  private async choices(actorId: string, plan: SetupPlan): Promise<void> {
    const stockOn = plan.enable.includes('stock');
    const average = plan.valuationMethod === 'Weighted Average (Period)';
    if (
      plan.vatMethod === 'direct' &&
      (await this.deps.features().closed()).has('salesTaxLocations')
    )
      throw new SetupApplyError(
        'SETUP_VAT_DIRECT_UNAVAILABLE',
        'The direct method of VAT needs the tax industry groups, which this installation does not have.',
      );
    await this.deps.accounting().updateCompany(actorId, {
      vatMethod: plan.vatMethod,
      ...(stockOn && average && plan.valuationPeriodKind
        ? { valuationPeriodKind: plan.valuationPeriodKind }
        : {}),
    });
    const used = await this.connection.query
      .selectFrom('stockLedgerEntries')
      .select(['id'])
      .limit(1)
      .executeTakeFirst();
    if (!used && (await this.deps.features().closed()).has('fullEntry'))
      await this.shortAllowances(actorId);
    const method = plan.valuationMethod;
    if (!stockOn || !method) return;
    // Once stock has moved the method is locked (owner decision 18/12/2026); what was chosen is kept as it is.
    if (used) return;
    await this.connection.transaction((tx) => writeDefaultMethod(tx, method));
    this.deps.forget();
  }

  /**
   * A new installation of the short forms starts with a little room past the ordered quantity (owner, 24/12/2026). A share
   * somebody has set stays.
   */
  private async shortAllowances(actorId: string): Promise<void> {
    const accounting = this.deps.accounting();
    for (const [group, wanted] of [
      ['selling', { overDeliveryAllowance: 5 }],
      ['buying', { overReceiptAllowance: 5 }],
      [
        'manufacturing',
        {
          overproductionPercentageForWorkOrder: 5,
          transferExtraMaterialsPercentage: 10,
        },
      ],
    ] as const) {
      const now = await accounting.erpSettings(group);
      const unset = Object.fromEntries(
        Object.entries(wanted).filter(([name]) => !now[name]),
      );
      if (Object.keys(unset).length)
        await accounting.updateErpSettings(group, actorId, unset);
    }
  }
}
