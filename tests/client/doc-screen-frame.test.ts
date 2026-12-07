// The shared frame of the accounting document screens (doc-screen/screen-frame.tsx, wave 5a): which types have a "Bút toán N" tab
// (only the three whose server code posts to the ledger of its own: `accounting:` in server/accounting) and which first tab shows
// the number of its table's rows.
import { describe, expect, it } from 'vitest';

import {
  REPAIR_SCREEN,
  CAPITALIZATION_SCREEN,
  VALUE_ADJUSTMENT_SCREEN,
} from '../../client/pages/accounting/assets/adjust-screens.js';
import {
  ASSET_SCREEN,
  MOVEMENT_SCREEN,
  SHIFT_SCREEN,
} from '../../client/pages/accounting/assets/screens.js';
import { GUARANTEE_SCREEN } from '../../client/pages/accounting/bank-guarantee/screens.js';
import { DUNNING_SCREEN } from '../../client/pages/accounting/dunning/screens.js';
import { LEDGER_MERGE_SCREEN } from '../../client/pages/accounting/ledger-merge/screens.js';
import { REQUEST_SCREEN } from '../../client/pages/accounting/payment-request/screens.js';
import { REVALUATION_SCREEN } from '../../client/pages/accounting/revaluation/screens.js';
import { UNRECONCILE_SCREEN } from '../../client/pages/accounting/unreconcile/screens.js';
import type { ScreenConfig } from '../../client/pages/accounting/doc-screen/types.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';

const draftWith = (lines: Record<string, number>): CatalogDraft => ({
  values: {},
  lines: Object.fromEntries(
    Object.entries(lines).map(([key, count]) => [
      key,
      Array.from({ length: count }, (_unused, index) => ({
        key: `${key}-${index}`,
        values: {},
      })),
    ]),
  ),
});

describe('the ledger tab of the document screens', () => {
  it('is on the three types that post to the ledger and on no other', () => {
    const screens: Record<string, ScreenConfig> = {
      asset: ASSET_SCREEN,
      repair: REPAIR_SCREEN,
      capitalization: CAPITALIZATION_SCREEN,
      movement: MOVEMENT_SCREEN,
      shift: SHIFT_SCREEN,
      valueAdjustment: VALUE_ADJUSTMENT_SCREEN,
      guarantee: GUARANTEE_SCREEN,
      dunning: DUNNING_SCREEN,
      request: REQUEST_SCREEN,
      revaluation: REVALUATION_SCREEN,
      ledgerMerge: LEDGER_MERGE_SCREEN,
      unreconcile: UNRECONCILE_SCREEN,
    };
    const withLedger = Object.entries(screens)
      .filter(([, config]) => config.ledger)
      .map(([name]) => name)
      .sort();
    expect(withLedger).toEqual(['asset', 'capitalization', 'repair']);
  });
});

describe('the number on the first tab', () => {
  it('counts the rows of the type’s own table', () => {
    expect(DUNNING_SCREEN.mainCount?.(draftWith({ overduePayments: 3 }))).toBe(
      3,
    );
    expect(REQUEST_SCREEN.mainCount?.(draftWith({ paymentReference: 2 }))).toBe(
      2,
    );
    expect(
      CAPITALIZATION_SCREEN.mainCount?.(
        draftWith({ assetItems: 2, serviceItems: 1 }),
      ),
    ).toBe(3);
    expect(DUNNING_SCREEN.mainCount?.(draftWith({}))).toBe(0);
  });

  it('is absent from a type without a table', () => {
    expect(GUARANTEE_SCREEN.mainCount).toBeUndefined();
    expect(VALUE_ADJUSTMENT_SCREEN.mainCount).toBeUndefined();
  });
});
