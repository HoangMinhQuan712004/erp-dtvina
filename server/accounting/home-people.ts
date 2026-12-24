import type { Knex } from 'knex';

import {
  headedUnits,
  primaryUnitOf,
  type OrgSnapshot,
} from '../organization/tree.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { memoizePerRequest } from '../telemetry/request-store.js';
import {
  initialsOf,
  moduleOfType,
  type HomeModule,
  type TypeInfo,
} from './home-queue.js';
import { DocumentError } from '../documents/values.js';

/**
 * The two answers of the home page that are about the person, not the books: "Tạo nhanh" (the three kinds of document the
 * person writes most) and the welcome of someone with no work yet (their unit, its head, and how many records each module
 * lets them open). Both follow the caller's own roles.
 */

export interface Person {
  readonly id: string;
  readonly name: string;
  readonly initials: string;
}

export const QUICK_CREATE_DAYS = 30;
const QUICK_CREATE_COUNT = 3;

export interface QuickCreateItem {
  readonly type: string;
  /** The type's title, a translation key the client translates. */
  readonly title: string;
  readonly module: HomeModule;
  /** How many the person wrote in the last 30 days; 0 for the kinds offered to someone who wrote none. */
  readonly recent: number;
}

/**
 * The three kinds of document the person wrote most in the last 30 days and may create. One statement on the audit rows
 * (`ix_audit_events_actor_action` leads with the actor and the action). Someone who wrote nothing is offered the first
 * three they may create, in the order of `order`.
 */
export async function quickCreate(input: {
  readonly knex: Knex;
  readonly caller: DocumentCaller;
  readonly viewable: readonly { key: string; actions: string[] }[];
  readonly typeOf: (key: string) => TypeInfo | undefined;
  readonly now?: Date;
  /** How many kinds to offer; the home page of the factory asks for four. */
  readonly count?: number;
}): Promise<QuickCreateItem[]> {
  const count = input.count ?? QUICK_CREATE_COUNT;
  const eligible = new Map<string, QuickCreateItem>();
  for (const entry of input.viewable) {
    if (!entry.actions.includes('create')) continue;
    const info = input.typeOf(entry.key);
    const module = info ? moduleOfType(entry.key, info.subsystem) : null;
    if (!info || info.kind !== 'document' || !module) continue;
    eligible.set(entry.key, {
      type: entry.key,
      title: info.title,
      module,
      recent: 0,
    });
  }
  if (!eligible.size) return [];
  const since = new Date(
    (input.now ?? new Date()).getTime() - QUICK_CREATE_DAYS * 86_400_000,
  );
  const rows = (await input
    .knex('audit_events')
    .select('object_type')
    .count({ count: '*' })
    .where('actor_id', input.caller.userId)
    .where('action', 'record.create')
    .where('occurred_at', '>=', since)
    .whereIn('object_type', [...eligible.keys()])
    .groupBy('object_type')
    .orderBy('count', 'desc')
    .orderBy('object_type', 'asc')
    .limit(count)) as {
    object_type: string;
    count: string | number;
  }[];
  const chosen = rows.flatMap((row) => {
    const item = eligible.get(row.object_type);
    return item ? [{ ...item, recent: Number(row.count) }] : [];
  });
  for (const item of eligible.values()) {
    if (chosen.length >= count) break;
    if (!chosen.some((other) => other.type === item.type)) chosen.push(item);
  }
  return chosen;
}

/**
 * The pages of each module whose records are counted for a new person (at most four each; a key the application does not
 * register is skipped). A type is named under one module only, so a person who may open Kho never sees Mua hàng.
 */
export const WELCOME_PAGES: Readonly<Record<HomeModule, readonly string[]>> = {
  sales: ['customer', 'salesInvoice', 'customerGroup', 'priceList'],
  purchasing: [
    'supplier',
    'purchaseInvoice',
    'supplierGroup',
    'paymentTermsTemplate',
  ],
  accounting: ['account', 'paymentEntry', 'journalEntry', 'bankAccount'],
  stock: ['item', 'warehouse', 'itemGroup', 'uom'],
  fixedAssets: ['asset', 'assetMovement', 'assetRepair', 'assetMaintenanceLog'],
  // Sản xuất has its own card (a module that is on and has nothing listed was missing from "Phân hệ của bạn").
  manufacturing: ['workOrder', 'jobCard', 'bom', 'manufactureEntry'],
};

export interface WelcomeUnit {
  readonly id: string;
  readonly title: string;
  /** The head of the unit; null when it has none or the person is the head. */
  readonly head: Person | null;
  readonly isHead: boolean;
}

export interface WelcomePage {
  readonly type: string;
  readonly title: string;
  readonly count: number;
  readonly capped: boolean;
}

export interface Welcome {
  readonly unit: WelcomeUnit | null;
  readonly modules: readonly {
    readonly module: HomeModule;
    readonly pages: readonly WelcomePage[];
  }[];
}

export interface WelcomeDeps {
  readonly caller: DocumentCaller;
  readonly documents: DocumentService;
  readonly snapshot: () => Promise<OrgSnapshot>;
  readonly people: () => Promise<readonly { id: string; name: string }[]>;
  readonly typeOf: (key: string) => TypeInfo | undefined;
}

const person = (id: string, name: string): Person => ({
  id,
  name,
  initials: initialsOf(name),
});

/**
 * Where the person sits and what they can open. The counts are read once per request (`memoizePerRequest`), through the
 * document service so the record scope applies; nothing outlives the request, so two processes always agree.
 */
export function welcome(deps: WelcomeDeps): Promise<Welcome> {
  return memoizePerRequest(`erp2.home.welcome:${deps.caller.userId}`, () =>
    build(deps),
  );
}

async function build(deps: WelcomeDeps): Promise<Welcome> {
  const me = deps.caller.userId;
  const [snapshot, people] = await Promise.all([
    deps.snapshot(),
    deps.people(),
  ]);
  const nameOf = (id: string) => people.find((item) => item.id === id)?.name;
  const memberships = snapshot.membershipsOf.get(me) ?? [];
  const unitId =
    primaryUnitOf(snapshot, me) ??
    memberships.find((row) => snapshot.effective.has(row.unitId))?.unitId;
  const unit = unitId ? snapshot.units.get(unitId) : undefined;
  let unitOut: WelcomeUnit | null = null;
  if (unit) {
    const isHead = headedUnits(snapshot, me).includes(unit.id);
    const headName = unit.headId ? nameOf(unit.headId) : undefined;
    unitOut = {
      id: unit.id,
      title: unit.title,
      isHead,
      head:
        !isHead && unit.headId && headName
          ? person(unit.headId, headName)
          : null,
    };
  }
  const modules = await Promise.all(
    (Object.keys(WELCOME_PAGES) as HomeModule[]).map(async (module) => {
      const seen = new Set<string>();
      const pages = await Promise.all(
        WELCOME_PAGES[module].map(async (type): Promise<WelcomePage | null> => {
          const info = deps.typeOf(type);
          if (!info || seen.has(type)) return null;
          seen.add(type);
          try {
            await deps.documents.assertCanView(deps.caller, type);
            const page = await deps.documents.list(deps.caller, type, {
              limit: 1,
              count: true,
              includeCancelled: false,
            });
            return {
              type,
              title: info.title,
              count: page.total ?? 0,
              capped: page.totalCapped === true,
            };
          } catch (error) {
            if (
              error instanceof DocumentError &&
              error.reason === 'ACTION_DENIED'
            )
              return null;
            throw error;
          }
        }),
      );
      return {
        module,
        pages: pages.filter((page): page is WelcomePage => page !== null),
      };
    }),
  );
  return { unit: unitOut, modules: modules.filter((m) => m.pages.length) };
}
