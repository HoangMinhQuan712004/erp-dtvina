/** What `GET /api/features/settings` answers (server/features/service.ts), and what the screen reads out of it. */
import type { FeatureKey as AnyFeatureKey } from '#lib/features';
import { moduleByKey } from '#lib/module-map';
import type { Tone } from '#components/tone';

import type { DTV_KEYS } from '../../../../server/project/feature-items.js';

/** The parts this screen has a row for; `fullEntry` is a project's ceiling only (`projectOnly`). */
// Project edition: dtvina, its own keys have no row either.
export type FeatureKey = Exclude<
  AnyFeatureKey,
  'fullEntry' | (typeof DTV_KEYS)[number]
>;

export const SETTINGS_PATH = 'features/settings';
export const ITEM_GROUP_PATH = 'features/settings/itemGroup';

export interface Blocker {
  readonly code:
    | 'FROZEN_DATE'
    | 'CLOSED_PERIODS'
    | 'PERIOD_CLOSING_VOUCHERS'
    | 'BUDGETS'
    | 'MANDATORY_DIMENSIONS'
    | 'NO_DEFAULT_ITEM_GROUP'
    | 'VARIANTS_IN_USE'
    | 'SERIALS_IN_STOCK'
    | 'SERIAL_DRAFTS'
    | 'SERIAL_ITEMS'
    | 'EXPIRY_LOTS'
    | 'EXPIRY_ITEMS'
    | 'PERIOD_METHOD_IN_USE'
    | 'VAT_DIRECT_IN_USE'
    | 'FOREIGN_ACCOUNTS'
    | 'FOREIGN_ENTRIES'
    | 'FOREIGN_DOCUMENTS';
  readonly count?: number;
  readonly date?: string;
}

export interface FeatureItem {
  readonly key: FeatureKey;
  readonly kind: 'subsystem' | 'item';
  readonly parent: FeatureKey | null;
  readonly needs: readonly FeatureKey[];
  readonly enabled: boolean;
  readonly lockedByCeiling: boolean;
  readonly offBecause: 'ceiling' | 'toggle' | 'requirement' | null;
  readonly alsoTurnsOff: readonly FeatureKey[];
  readonly blockers: readonly Blocker[];
  readonly turnsBackOnWith: readonly FeatureKey[];
  readonly documents: {
    readonly count: number;
    readonly lastAt: string | null;
  } | null;
  readonly itemGroups: {
    readonly groups: number;
    readonly items: number;
    readonly defaultGroup: {
      readonly id: string;
      readonly name: string;
    } | null;
  } | null;
  readonly stockVouchersPosted: number | null;
}

export interface FeatureView {
  readonly version: number;
  readonly items: readonly FeatureItem[];
}

export interface ItemGroupPreview {
  readonly defaultGroup: { readonly id: string; readonly name: string } | null;
  readonly items: number;
  readonly otherGroupItems: number;
  readonly groups: number;
  readonly withSettings: readonly {
    readonly id: string;
    readonly name: string;
    readonly items: number;
    readonly settings: readonly {
      readonly field: string;
      readonly value: string;
    }[];
  }[];
}

export const TONES_OF: Readonly<Record<FeatureKey, Tone>> = {
  accounting: 'green',
  purchasing: 'blue',
  sales: 'orange',
  stock: 'teal',
  fixedAssets: 'violet',
  itemGroup: 'teal',
  purchaseOrdering: 'blue',
  salesQuotes: 'orange',
  salesOrdering: 'orange',
  salesPos: 'orange',
  salesTaxLocations: 'orange',
  periodValuation: 'teal',
  assetMaintenance: 'violet',
  materialRequests: 'blue',
  quotations: 'blue',
  purchaseReturns: 'blue',
  landedCosts: 'blue',
  buyingLists: 'blue',
  foreignCurrency: 'amber',
  itemBarcodes: 'teal',
  itemVariants: 'teal',
  serialNumbers: 'teal',
  batchExpiry: 'teal',
  traceability: 'teal',
  qualityInspection: 'teal',
  assetStock: 'violet',
  manufacturing: 'amber',
};

/** The name of a part: a subsystem carries the menu's own, a small item one of the screen's. */
export function titleKey(key: FeatureKey): string {
  return key === 'itemGroup' ||
    key === 'purchaseOrdering' ||
    key === 'salesQuotes' ||
    key === 'salesOrdering' ||
    key === 'salesPos' ||
    key === 'salesTaxLocations' ||
    key === 'periodValuation' ||
    key === 'assetMaintenance' ||
    key === 'materialRequests' ||
    key === 'quotations' ||
    key === 'purchaseReturns' ||
    key === 'landedCosts' ||
    key === 'buyingLists' ||
    key === 'foreignCurrency' ||
    key === 'itemBarcodes' ||
    key === 'itemVariants' ||
    key === 'serialNumbers' ||
    key === 'batchExpiry' ||
    key === 'traceability' ||
    key === 'qualityInspection' ||
    key === 'assetStock'
    ? `features.items.${key}`
    : moduleByKey(key).title;
}

/** The keys the administrator has switched off: what a save replaces. */
export function toggled(view: FeatureView): FeatureKey[] {
  return view.items
    .filter((item) => item.offBecause === 'toggle')
    .map((item) => item.key);
}

export interface SaveBody {
  readonly version: number;
  readonly disabled: readonly FeatureKey[];
  readonly alsoEnable?: readonly FeatureKey[];
  readonly itemGroupDefault?: string;
}

export function turnOffBody(
  view: FeatureView,
  key: FeatureKey,
  itemGroupDefault?: string,
): SaveBody {
  return {
    version: view.version,
    disabled: [...toggled(view), key],
    ...(itemGroupDefault ? { itemGroupDefault } : {}),
  };
}

export function turnOnBody(
  view: FeatureView,
  key: FeatureKey,
  alsoEnable: readonly FeatureKey[],
): SaveBody {
  return {
    version: view.version,
    disabled: toggled(view).filter((held) => held !== key),
    alsoEnable,
  };
}

/** What a refused save says: the server's reason and, for `FEATURE_BLOCKED`, what has to be removed. */
export function refusalOf(error: unknown): {
  readonly reason?: string;
  readonly blockers: readonly Blocker[];
} {
  const failure = (error ?? {}) as {
    reason?: string;
    payload?: { error?: { metadata?: { blockers?: readonly Blocker[] } } };
  };
  return {
    ...(failure.reason ? { reason: failure.reason } : {}),
    blockers: failure.payload?.error?.metadata?.blockers ?? [],
  };
}
