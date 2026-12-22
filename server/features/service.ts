/**
 * What is off right now, and the administrator's toggles. The toggles live in the database and are read once in each
 * request (never kept between requests), so a change by one process is what every process answers next.
 */
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import type { Knex } from 'knex';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { AuditService } from '../audit/service.js';
import type { DocumentRegistry } from '../documents/registry.js';
import { PERIOD_METHODS } from '../stock/methods.js';
import { memoizePerRequest } from '../telemetry/request-store.js';
import {
  closedBy,
  isFeatureKey,
  storedOff,
  withRequirements,
  type Closed,
} from './closed.js';
import {
  FEATURE_KEYS,
  FEATURES,
  STARTS_OFF,
  type FeatureKey,
} from './manifest.js';

const TABLE = 'featureToggles';
const ROW = 'main';
export const FEATURES_OBJECT = 'features';

/** Why a part cannot be switched off yet (decisions Q4 and Q10). */
export interface FeatureBlocker {
  readonly code:
    | 'FROZEN_DATE'
    | 'CLOSED_PERIODS'
    | 'PERIOD_CLOSING_VOUCHERS'
    | 'BUDGETS'
    | 'MANDATORY_DIMENSIONS'
    | 'NO_DEFAULT_ITEM_GROUP'
    /** Accounts and company bank accounts kept in another currency. */
    | 'FOREIGN_ACCOUNTS'
    /** Vouchers that wrote the books in another currency (cancelled ones stay readable). */
    | 'FOREIGN_ENTRIES'
    /** Vouchers not cancelled, drafts included, in another currency. */
    | 'FOREIGN_DOCUMENTS'
    /** Item templates that still have variants (`itemVariants`). */
    | 'VARIANTS_IN_USE'
    /** Serial numbers still in a warehouse, draft vouchers that name serials, items kept by serial (`serialNumbers`). */
    | 'SERIALS_IN_STOCK'
    | 'SERIAL_DRAFTS'
    | 'SERIAL_ITEMS'
    /** Lots with an expiry date that still hold stock, and items that carry an expiry date (`batchExpiry`). */
    | 'EXPIRY_LOTS'
    | 'EXPIRY_ITEMS'
    /** The company or an item takes a method that waits for the close of a period, or the company counts stock at the end of it (`periodValuation`). */
    | 'PERIOD_METHOD_IN_USE'
    /** The company pays VAT by the direct method, which works from the tax industry groups (`salesTaxLocations`). */
    | 'VAT_DIRECT_IN_USE';
  readonly count?: number;
  /** The frozen date, `YYYY-MM-DD`. */
  readonly date?: string;
}

export interface FeatureItem {
  readonly key: FeatureKey;
  readonly kind: 'subsystem' | 'item';
  readonly parent: FeatureKey | null;
  readonly needs: readonly FeatureKey[];
  readonly enabled: boolean;
  /** The project does not have it: it cannot be switched on. */
  readonly lockedByCeiling: boolean;
  /** Why it is off: the project, the administrator, or a part it needs; `null` when on. */
  readonly offBecause: 'ceiling' | 'toggle' | 'requirement' | null;
  /** What switching it off would also switch off. Empty when it is off already. */
  readonly alsoTurnsOff: readonly FeatureKey[];
  /** What refuses switching it off (and what goes with it). Empty when it is off already. */
  readonly blockers: readonly FeatureBlocker[];
  /** What switching it on brings back with it (they were off only because of it). Empty when it is on. */
  readonly turnsBackOnWith: readonly FeatureKey[];
  /** A subsystem's documents: how many, and when the latest was made. `null` for a small item. */
  readonly documents: {
    readonly count: number;
    readonly lastAt: string | null;
  } | null;
  /** `itemGroup` only: groups that hold items (not tree nodes), items, and the stock settings' default group. */
  readonly itemGroups: {
    readonly groups: number;
    readonly items: number;
    readonly defaultGroup: {
      readonly id: string;
      readonly name: string;
    } | null;
  } | null;
  /** `accounting` switched off by a toggle: stock vouchers posted since. `null` otherwise. */
  readonly stockVouchersPosted: number | null;
}

/** What the screen shows before switching Nhóm hàng off (Q13, Q16). */
export interface ItemGroupPreview {
  readonly defaultGroup: { readonly id: string; readonly name: string } | null;
  readonly items: number;
  /** Items outside the default group; all of them while there is no default. */
  readonly otherGroupItems: number;
  readonly groups: number;
  /** Groups with settings of their own, which stay in force for their items. */
  readonly withSettings: readonly {
    readonly id: string;
    readonly name: string;
    readonly items: number;
    readonly settings: readonly {
      /** The line field (`catalogs.fields.<field>` on the client), or `retailMargin`. */
      readonly field: string;
      /** The record's name, or the margin in percent. */
      readonly value: string;
    }[];
  }[];
}

export interface FeatureSettingsView {
  readonly version: number;
  readonly items: readonly FeatureItem[];
}

/** What only a project's ceiling closes: neither listed nor accepted by the settings. */
const CEILING_ONLY: ReadonlySet<string> = new Set(
  FEATURES.filter((one) => one.projectOnly).map((one) => one.key),
);

export class FeatureError extends Error {
  constructor(
    readonly code:
      | 'FEATURES_STALE'
      | 'FEATURE_BLOCKED'
      | 'FEATURE_UNKNOWN'
      | 'FEATURE_ITEM_GROUP_INVALID',
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'FeatureError';
  }
}

interface Stored {
  /**
   * What the table says is off: the `disabled` column and every key that starts off and is not in `enabled`, so a closed
   * key is one here whichever way it got closed. `rawDisabled` and `enabled` are the two columns themselves.
   */
  readonly disabled: readonly FeatureKey[];
  readonly rawDisabled: readonly FeatureKey[];
  readonly enabled: readonly FeatureKey[];
  readonly version: number;
  readonly stockVouchersAtOff: number | null;
}

interface Deps {
  readonly database: DatabaseManager;
  readonly audit: () => AuditService | undefined;
  /** The keys the project's configuration switches off. */
  readonly ceiling: readonly string[];
  readonly registry: DocumentRegistry;
  /** Writes the default item group into Stock Settings, in the toggle's transaction. */
  readonly saveDefaultItemGroup: (
    tx: DatabaseConnection,
    actorId: string,
    id: string,
  ) => Promise<void>;
}

export class FeaturesService {
  private readonly ceiling: readonly FeatureKey[];

  constructor(private readonly deps: Deps) {
    this.ceiling = deps.ceiling.filter(isFeatureKey);
  }

  private get connection(): DatabaseConnection {
    return this.deps.database.connection();
  }

  private async read(connection: DatabaseConnection): Promise<Stored> {
    const rows = await connection.query
      .selectFrom(TABLE)
      .select(['disabled', 'enabled', 'version', 'stockVouchersAtOff'])
      .where('id', '=', ROW)
      .execute<{
        disabled: string;
        enabled: string | null;
        version: number | string;
        stockVouchersAtOff: number | string | null;
      }>();
    const row = rows[0];
    // No row: nothing was switched off, and nothing that starts off was switched on.
    if (!row)
      return {
        disabled: storedOff([], []),
        rawDisabled: [],
        enabled: [],
        version: 0,
        stockVouchersAtOff: null,
      };
    // A key a later release no longer declares is dropped, so an old row cannot stop anything. `enabled` holds only keys
    // that start off, and a key in both columns counts as off.
    const rawDisabled = (JSON.parse(row.disabled) as string[]).filter(
      isFeatureKey,
    );
    const enabled = (JSON.parse(row.enabled ?? '[]') as string[]).filter(
      (key): key is FeatureKey =>
        isFeatureKey(key) &&
        STARTS_OFF.includes(key) &&
        !rawDisabled.includes(key),
    );
    return {
      disabled: storedOff(rawDisabled, enabled),
      rawDisabled,
      enabled,
      version: Number(row.version),
      stockVouchersAtOff:
        row.stockVouchersAtOff === null ? null : Number(row.stockVouchersAtOff),
    };
  }

  /** What is off now. Inside a transaction, pass it: SQLite holds one connection. */
  closed(connection?: DatabaseConnection): Promise<Closed> {
    return memoizePerRequest('features.closed', async () =>
      closedBy([
        ...this.ceiling,
        ...(await this.read(connection ?? this.connection)).disabled,
      ]),
    );
  }

  /** Whether the background work of this name stops; asked each time it is about to run. */
  async isOff(job: string): Promise<boolean> {
    return (await this.closed()).jobs.has(job);
  }

  async settings(): Promise<FeatureSettingsView> {
    const stored = await this.read(this.connection);
    const off = new Set(
      withRequirements([...this.ceiling, ...stored.disabled]),
    );
    const items: FeatureItem[] = [];
    for (const feature of FEATURES) {
      if (feature.projectOnly) continue;
      const enabled = !off.has(feature.key);
      const alsoTurnsOff = enabled
        ? withRequirements([...off, feature.key]).filter(
            (key) => key !== feature.key && !off.has(key),
          )
        : [];
      const locked = this.ceiling.includes(feature.key);
      items.push({
        key: feature.key,
        kind: feature.kind,
        parent: feature.parent ?? null,
        needs: feature.needs,
        enabled,
        lockedByCeiling:
          locked ||
          (!enabled && withRequirements(this.ceiling).includes(feature.key)),
        offBecause: enabled
          ? null
          : locked
            ? 'ceiling'
            : stored.disabled.includes(feature.key)
              ? 'toggle'
              : 'requirement',
        alsoTurnsOff,
        blockers: enabled
          ? await this.blockers(this.connection, [feature.key, ...alsoTurnsOff])
          : [],
        turnsBackOnWith:
          !enabled && !locked
            ? [...off].filter(
                (key) =>
                  key !== feature.key &&
                  !withRequirements([
                    ...this.ceiling,
                    ...stored.disabled.filter((k) => k !== feature.key),
                  ]).includes(key),
              )
            : [],
        documents:
          feature.kind === 'subsystem'
            ? await this.documents(feature.types)
            : null,
        itemGroups:
          feature.key === 'itemGroup' ? await this.itemGroupFigures() : null,
        stockVouchersPosted:
          feature.key === 'accounting' &&
          stored.stockVouchersAtOff !== null &&
          !enabled
            ? Math.max(
                0,
                (await this.stockVouchersPosted(this.connection)) -
                  stored.stockVouchersAtOff,
              )
            : null,
      });
    }
    return { version: stored.version, items };
  }

  /** Documents (not catalogs) of these types, from the registry of every document. */
  private async documents(
    types: readonly string[],
  ): Promise<{ count: number; lastAt: string | null }> {
    const wanted = types.filter(
      (key) => this.deps.registry.get(key)?.kind === 'document',
    );
    if (!wanted.length) return { count: 0, lastAt: null };
    const rows = await this.connection.query
      .selectFrom('docRegistry')
      .select((eb) => [
        eb.fn.countAll().as('count'),
        eb.fn.max('createdAt').as('lastAt'),
      ])
      .where('type', 'in', wanted)
      .execute<{ count: number | string; lastAt: string | Date | null }>();
    const lastAt = rows[0]?.lastAt;
    return {
      count: Number(rows[0]?.count ?? 0),
      lastAt: lastAt ? new Date(lastAt).toISOString() : null,
    };
  }

  /** Stock vouchers that have ever posted entries (a cancelled one keeps its rows). */
  private async stockVouchersPosted(
    connection: DatabaseConnection,
  ): Promise<number> {
    // Counted in the database: one row comes back however many vouchers posted.
    const rows = await connection.query
      .selectFrom('glEntries')
      .select((eb) => [eb.fn.count('voucherNo').distinct().as('count')])
      .where('voucherType', 'in', [
        'stockEntry',
        'stockReconciliation',
        'stockPeriodClosing',
      ])
      .execute<{ count: number | string }>();
    return Number(rows[0]?.count ?? 0);
  }

  private async defaultItemGroup(
    connection: DatabaseConnection,
  ): Promise<{ id: string; name: string } | null> {
    const settings = await connection.query
      .selectFrom('stockSettings')
      .select(['itemGroup'])
      .execute<{ itemGroup: string | null }>();
    const id = settings.find((row) => row.itemGroup)?.itemGroup;
    if (!id) return null;
    const rows = await connection.query
      .selectFrom('itemGroups')
      .select(['id', 'name'])
      .where('id', '=', id)
      .execute<{ id: string; name: string }>();
    return rows[0] ?? null;
  }

  /** Items per group, one grouped read. */
  private async itemsPerGroup(): Promise<Map<string, number>> {
    const rows = await this.connection.query
      .selectFrom('items')
      .select((eb) => ['itemGroup', eb.fn.countAll().as('count')])
      .groupBy('itemGroup')
      .execute<{ itemGroup: string | null; count: number | string }>();
    return new Map(rows.map((row) => [row.itemGroup ?? '', Number(row.count)]));
  }

  private async groups(): Promise<{ id: string; name: string }[]> {
    return this.connection.query
      .selectFrom('itemGroups')
      .select(['id', 'name'])
      .where('isGroup', '=', false)
      .orderBy('name')
      .execute<{ id: string; name: string }>();
  }

  private async itemGroupFigures() {
    const items = await this.itemsPerGroup();
    return {
      groups: (await this.groups()).length,
      items: [...items.values()].reduce((sum, count) => sum + count, 0),
      defaultGroup: await this.defaultItemGroup(this.connection),
    };
  }

  /**
   * Before switching Nhóm hàng off. A setting that names a record of something off (accounts, cost centres, tax templates
   * without Kế toán) is left out.
   */
  async itemGroupPreview(): Promise<ItemGroupPreview> {
    const off = await this.closed();
    const groups = await this.groups();
    const counts = await this.itemsPerGroup();
    const items = [...counts.values()].reduce((sum, count) => sum + count, 0);
    const defaultGroup = await this.defaultItemGroup(this.connection);
    const settings = new Map<string, { field: string; value: string }[]>();
    const add = (group: string, field: string, value: string) => {
      const list = settings.get(group) ?? [];
      if (!list.some((s) => s.field === field && s.value === value))
        list.push({ field, value });
      settings.set(group, list);
    };
    const ids = groups.map((group) => group.id);
    for (const line of this.deps.registry.get('itemGroup')?.lines ?? []) {
      if (!ids.length) break;
      const rows = await this.connection.query
        .selectFrom(line.collection)
        .selectAll()
        .where('documentId', 'in', ids)
        .execute<Record<string, unknown>>();
      for (const [name, definition] of Object.entries(line.fields)) {
        const target = definition.catalog
          ? this.deps.registry.get(definition.catalog)
          : undefined;
        if (!target || off.types.has(target.key)) continue;
        const wanted = rows.filter((row) => row[name]);
        if (!wanted.length) continue;
        const named = await this.connection.query
          .selectFrom(target.collection)
          .select(['id', 'name'])
          .where('id', 'in', [
            ...new Set(wanted.map((row) => String(row[name]))),
          ])
          .execute<{ id: string; name: string }>();
        const names = new Map(named.map((row) => [row.id, row.name]));
        for (const row of wanted)
          add(
            String(row.documentId),
            name,
            names.get(String(row[name])) ?? String(row[name]),
          );
      }
    }
    if (ids.length && !off.has('stock')) {
      const margins = await this.connection.query
        .selectFrom('retailMarginRates')
        .select(['itemGroup', 'marginPercent'])
        .where('itemGroup', 'in', ids)
        .execute<{ itemGroup: string; marginPercent: number | string }>();
      for (const row of margins)
        add(row.itemGroup, 'retailMargin', String(Number(row.marginPercent)));
    }
    return {
      defaultGroup,
      items,
      otherGroupItems:
        items - (defaultGroup ? (counts.get(defaultGroup.id) ?? 0) : 0),
      groups: groups.length,
      withSettings: groups
        .filter((group) => settings.has(group.id))
        .map((group) => ({
          ...group,
          items: counts.get(group.id) ?? 0,
          settings: settings.get(group.id) ?? [],
        })),
    };
  }

  /** What refuses switching these keys off. */
  async blockers(
    connection: DatabaseConnection,
    keys: readonly FeatureKey[],
  ): Promise<FeatureBlocker[]> {
    const found: FeatureBlocker[] = [];
    const count = async (table: string, column: string, value: unknown) => {
      const rows = await connection.query
        .selectFrom(table)
        .select((eb) => [eb.fn.countAll().as('count')])
        .where(column, '=', value as never)
        .execute<{ count: number | string }>();
      return Number(rows[0]?.count ?? 0);
    };
    if (keys.includes('accounting')) {
      const companies = await connection.query
        .selectFrom('companies')
        .select(['accountsFrozenTillDate'])
        .execute<{ accountsFrozenTillDate: string | Date | null }>();
      const frozen = companies.find((row) => row.accountsFrozenTillDate);
      if (frozen)
        found.push({
          code: 'FROZEN_DATE',
          date: isoDay(frozen.accountsFrozenTillDate!),
        });
      const periods = await connection.query
        .selectFrom('accountingPeriods')
        .select(['id'])
        .where('active', '=', true)
        .execute<{ id: string }>();
      if (periods.length) {
        const closedRows = await connection.query
          .selectFrom('accountingPeriodClosedDocuments')
          .select(['documentId'])
          .where('closed', '=', true)
          .where(
            'documentId',
            'in',
            periods.map((row) => row.id),
          )
          .execute<{ documentId: string }>();
        const closedCount = new Set(closedRows.map((row) => row.documentId))
          .size;
        if (closedCount)
          found.push({ code: 'CLOSED_PERIODS', count: closedCount });
      }
      // A submitted closing voucher shuts the days before it, like a closed period.
      const closings = await count(
        'periodClosingVouchers',
        'status',
        'approved',
      );
      if (closings)
        found.push({ code: 'PERIOD_CLOSING_VOUCHERS', count: closings });
      const budgets = await count('budgets', 'status', 'approved');
      if (budgets) found.push({ code: 'BUDGETS', count: budgets });
      const mandatory = await connection.query
        .selectFrom('accountingDimensionDefaults')
        .select(['documentId', 'mandatoryForBs', 'mandatoryForPl'])
        .execute<{
          documentId: string;
          mandatoryForBs: unknown;
          mandatoryForPl: unknown;
        }>();
      const wanted = mandatory
        .filter(
          (row) => Boolean(row.mandatoryForBs) || Boolean(row.mandatoryForPl),
        )
        .map((row) => row.documentId);
      if (wanted.length) {
        const active = await connection.query
          .selectFrom('accountingDimensions')
          .select(['id'])
          .where('active', '=', true)
          .where('id', 'in', wanted)
          .execute<{ id: string }>();
        if (active.length)
          found.push({ code: 'MANDATORY_DIMENSIONS', count: active.length });
      }
    }
    if (keys.includes('foreignCurrency'))
      found.push(...(await foreignCurrencyInUse(connection)));
    if (keys.includes('itemVariants')) {
      const templates = await connection.query
        .selectFrom('items')
        .select((eb) => [eb.fn.countAll().as('count')])
        .where('hasVariants', '=', true)
        .execute<{ count: number | string }>();
      const used = Number(templates[0]?.count ?? 0);
      if (used) found.push({ code: 'VARIANTS_IN_USE', count: used });
    }
    if (keys.includes('serialNumbers'))
      found.push(...(await serialsInUse(connection)));
    if (keys.includes('batchExpiry'))
      found.push(...(await expiryInUse(connection)));
    if (keys.includes('salesTaxLocations')) {
      const direct = await connection.query
        .selectFrom('companies')
        .select((eb) => [eb.fn.countAll().as('count')])
        .where('vatMethod', '=', 'direct')
        .execute<{ count: number | string }>();
      const used = Number(direct[0]?.count ?? 0);
      if (used) found.push({ code: 'VAT_DIRECT_IN_USE', count: used });
    }
    if (keys.includes('periodValuation'))
      found.push(...(await periodMethodInUse(connection)));
    if (keys.includes('itemGroup')) {
      const rows = await connection.query
        .selectFrom('stockSettings')
        .select(['itemGroup'])
        .execute<{ itemGroup: string | null }>();
      if (!rows.some((row) => row.itemGroup))
        found.push({ code: 'NO_DEFAULT_ITEM_GROUP' });
    }
    return found;
  }

  /**
   * Replaces the administrator's list of switched-off keys. `version` is the one the editor read: another save since then
   * answers `FEATURES_STALE` and nothing changes. Keys the project switches off are not stored, and neither is a part that
   * goes off only because one it needs does, so switching that one on brings it back. `alsoEnable` narrows what comes back:
   * when sent, a part that would return with another stays off unless it is named. `itemGroupDefault` is written to Stock
   * Settings in the same transaction when Nhóm hàng goes off.
   */
  async save(
    actorId: string,
    input: {
      readonly version: number;
      readonly disabled: readonly string[];
      readonly alsoEnable?: readonly string[] | undefined;
      readonly itemGroupDefault?: string | undefined;
    },
  ): Promise<FeatureSettingsView> {
    const unknown = [...input.disabled, ...(input.alsoEnable ?? [])].filter(
      (key) => !isFeatureKey(key) || CEILING_ONLY.has(key),
    );
    if (unknown.length)
      throw new FeatureError(
        'FEATURE_UNKNOWN',
        `Unknown keys: ${unknown.join(', ')}. The keys are ${FEATURE_KEYS.filter((key) => !CEILING_ONLY.has(key)).join(', ')}.`,
        { keys: unknown },
      );
    const requested = FEATURE_KEYS.filter(
      (key) => input.disabled.includes(key) && !this.ceiling.includes(key),
    );
    const stale = () =>
      new FeatureError(
        'FEATURES_STALE',
        'These settings were changed meanwhile. Read them again.',
      );
    await this.connection.transaction(async (tx) => {
      const stored = await this.read(tx);
      if (stored.version !== input.version) throw stale();
      let next = requested.filter(
        (key) =>
          stored.disabled.includes(key) ||
          !withRequirements(
            requested.filter((other) => other !== key),
          ).includes(key),
      );
      const before = withRequirements([...this.ceiling, ...stored.disabled]);
      if (input.alsoEnable) {
        const kept = withRequirements([...this.ceiling, ...next]);
        const returning = before.filter(
          (key) =>
            !kept.includes(key) &&
            !stored.disabled.includes(key) &&
            !input.alsoEnable!.includes(key),
        );
        next = FEATURE_KEYS.filter(
          (key) => next.includes(key) || returning.includes(key),
        );
      }
      const after = withRequirements([...this.ceiling, ...next]);
      const newlyOff = after.filter((key) => !before.includes(key));
      if (input.itemGroupDefault && newlyOff.includes('itemGroup'))
        await this.deps.saveDefaultItemGroup(
          tx,
          actorId,
          input.itemGroupDefault,
        );
      const blockers = await this.blockers(tx, newlyOff);
      if (blockers.length)
        throw new FeatureError(
          'FEATURE_BLOCKED',
          'Something still in use has to be removed before this can be switched off.',
          { blockers },
        );
      if (
        next.join() ===
        stored.disabled.filter((key) => !this.ceiling.includes(key)).join()
      )
        return;
      // A key that starts off is kept in `enabled` once switched on and in neither column while off, any other key in
      // `disabled` while off. Keys the ceiling closes are in neither.
      const values = {
        disabled: JSON.stringify(
          next.filter((key) => !STARTS_OFF.includes(key)),
        ),
        enabled: JSON.stringify(
          STARTS_OFF.filter(
            (key) => !next.includes(key) && !this.ceiling.includes(key),
          ),
        ),
        version: stored.version + 1,
        stockVouchersAtOff: after.includes('accounting')
          ? (stored.stockVouchersAtOff ??
            (newlyOff.includes('accounting')
              ? await this.stockVouchersPosted(tx)
              : null))
          : null,
        updatedAt: new Date(),
        updatedById: actorId,
      };
      if (stored.version === 0) {
        // Two first saves: the primary key lets one through.
        await tx.query
          .insertInto(TABLE)
          .values({ id: ROW, ...values })
          .execute();
      } else {
        const result = await tx.query
          .updateTable(TABLE)
          .set(values)
          .where('id', '=', ROW)
          .where('version', '=', stored.version)
          .execute();
        if (touched(result) === 0) throw stale();
      }
      await this.deps.audit()?.record(tx, {
        category: 'admin',
        action: 'features.update',
        actor: { type: 'user', id: actorId },
        objectType: FEATURES_OBJECT,
        objectId: ROW,
        objectLabel: 'Features',
        changes: {
          fields: { disabled: { from: stored.disabled, to: next } },
        },
      });
    });
    return this.settings();
  }
}

/** Where another currency is still in use (ngoai-te-dac-ta.md 2.2): each kind with how many. */
async function foreignCurrencyInUse(
  connection: DatabaseConnection,
): Promise<FeatureBlocker[]> {
  const company = await connection.query
    .selectFrom('companies')
    .select(['defaultCurrency'])
    .execute<{ defaultCurrency: string | null }>();
  const base = company[0]?.defaultCurrency || 'VND';
  /** How many rows of `table` hold another currency in one of `columns`, cancelled documents left out. */
  const count = async (
    table: string,
    columns: readonly string[],
    documents = false,
    distinct = 'id',
  ): Promise<number> => {
    let query = connection.query
      .selectFrom(table)
      .select((eb) => [eb.fn.count(distinct).distinct().as('count')])
      .where((eb) =>
        eb.or(
          columns.map((column) =>
            eb.and([eb(column, '!=', base), eb(column, '!=', '')]),
          ),
        ),
      );
    if (documents) query = query.where('status', '!=', 'cancelled');
    const rows = await query.execute<{ count: number | string }>();
    return Number(rows[0]?.count ?? 0);
  };
  const journalLines = await connection.query
    .selectFrom('journalEntryAccounts')
    .select(['documentId'])
    .where('accountCurrency', '!=', base)
    .where('accountCurrency', '!=', '')
    .execute<{ documentId: string }>();
  const journals = [...new Set(journalLines.map((row) => row.documentId))];
  let liveJournals = 0;
  for (let at = 0; at < journals.length; at += 500) {
    const rows = await connection.query
      .selectFrom('journalEntries')
      .select((eb) => [eb.fn.countAll().as('count')])
      .where('id', 'in', journals.slice(at, at + 500))
      .where('status', '!=', 'cancelled')
      .execute<{ count: number | string }>();
    liveJournals += Number(rows[0]?.count ?? 0);
  }
  const accounts =
    (await count('accounts', ['accountCurrency'])) +
    (await count('bankAccounts', ['currency']));
  const entries = Math.max(
    await count('glEntries', ['accountCurrency'], false, 'voucherNo'),
    await count(
      'paymentLedgerEntries',
      ['accountCurrency'],
      false,
      'voucherNo',
    ),
  );
  let documents = liveJournals;
  for (const table of [
    'purchaseInvoices',
    'salesInvoices',
    'purchaseOrders',
    'purchaseReceipts',
    'paymentRequests',
    'dunnings',
    'bankTransactions',
  ])
    documents += await count(table, ['currency'], true);
  documents += await count(
    'paymentEntries',
    ['paidFromAccountCurrency', 'paidToAccountCurrency', 'partyCurrency'],
    true,
  );
  documents += await count('subscriptionPlans', ['currency']);
  const found: FeatureBlocker[] = [];
  if (accounts) found.push({ code: 'FOREIGN_ACCOUNTS', count: accounts });
  if (entries) found.push({ code: 'FOREIGN_ENTRIES', count: entries });
  if (documents) found.push({ code: 'FOREIGN_DOCUMENTS', count: documents });
  return found;
}

/** `execute()` answers one result per statement; its count is `numUpdatedRows` or `numAffectedRows`. */
function touched(result: unknown): number {
  const first = (Array.isArray(result) ? result[0] : result) as
    { numUpdatedRows?: unknown; numAffectedRows?: unknown } | undefined;
  return Number(first?.numUpdatedRows ?? first?.numAffectedRows ?? 1);
}

const isoDay = (value: string | Date) =>
  value instanceof Date
    ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
    : value.slice(0, 10);

export const featuresServiceToken: ServiceToken<FeaturesService> =
  createServiceToken<FeaturesService>('erp2.features');


/** The three things that keep the serial numbers on: serials in a warehouse, drafts that name them, items kept by serial (owner's rule 18/12/2026). */
async function serialsInUse(connection: DatabaseConnection): Promise<FeatureBlocker[]> {
  const knex = await connection.client<Knex>();
  const found: FeatureBlocker[] = [];
  const inStock = Number(
    ((await knex('serial_nos').where({ status: 'Active' }).count({ n: '*' }).first()) as { n: number | string } | undefined)?.n ?? 0,
  );
  if (inStock) found.push({ code: 'SERIALS_IN_STOCK', count: inStock });
  let drafts = 0;
  for (const [lines, header] of [
    ['stock_entry_items', 'stock_entries'],
    ['stock_reconciliation_items', 'stock_reconciliations'],
    ['purchase_receipt_items', 'purchase_receipts'],
    ['purchase_invoice_items', 'purchase_invoices'],
  ] as const) {
    const rows = (await knex(`${lines} as l`)
      .join(`${header} as h`, 'h.id', 'l.document_id')
      .whereNotNull('l.serial_no')
      .where('l.serial_no', '<>', '')
      .where('h.status', 'draft')
      .countDistinct({ n: 'h.id' })
      .first()) as { n: number | string } | undefined;
    drafts += Number(rows?.n ?? 0);
  }
  if (drafts) found.push({ code: 'SERIAL_DRAFTS', count: drafts });
  const items = Number(
    ((await knex('items').where({ has_serial_no: true }).count({ n: '*' }).first()) as { n: number | string } | undefined)?.n ?? 0,
  );
  if (items) found.push({ code: 'SERIAL_ITEMS', count: items });
  return found;
}

/**
 * What keeps the closing of a period on: the company's own method or an item's is one that waits for the close (a price fixed at the end
 * of the month, quarter or year), or the company counts its stock at the end of the period. Without the close such stock never gets its price.
 */
async function periodMethodInUse(
  connection: DatabaseConnection,
): Promise<FeatureBlocker[]> {
  const count = async (
    table: string,
    column: string,
    values: readonly string[],
  ): Promise<number> => {
    const rows = await connection.query
      .selectFrom(table)
      .select((eb) => [eb.fn.countAll().as('count')])
      .where(column, 'in', values as never)
      .execute<{ count: number | string }>();
    return Number(rows[0]?.count ?? 0);
  };
  const used =
    (await count('companies', 'inventoryAccountingMethod', ['periodic'])) +
    (await count('companies', 'valuationMethod', PERIOD_METHODS)) +
    (await count('items', 'valuationMethod', PERIOD_METHODS));
  return used ? [{ code: 'PERIOD_METHOD_IN_USE', count: used }] : [];
}

/** Lots with an expiry date that still hold stock, and the items that carry an expiry date. */
async function expiryInUse(connection: DatabaseConnection): Promise<FeatureBlocker[]> {
  const knex = await connection.client<Knex>();
  const found: FeatureBlocker[] = [];
  const lots = (await knex('stock_batch_bins as s')
    .join('batches as b', function join() {
      this.on('b.item_code', 's.item_code').andOn('b.name', 's.batch_no');
    })
    .whereNotNull('b.expiry_date')
    .where('s.actual_qty', '>', 0)
    .countDistinct({ n: 'b.id' })
    .first()) as { n: number | string } | undefined;
  if (Number(lots?.n ?? 0)) found.push({ code: 'EXPIRY_LOTS', count: Number(lots?.n) });
  const items = Number(
    ((await knex('items').where({ has_expiry_date: true }).count({ n: '*' }).first()) as { n: number | string } | undefined)?.n ?? 0,
  );
  if (items) found.push({ code: 'EXPIRY_ITEMS', count: items });
  return found;
}
