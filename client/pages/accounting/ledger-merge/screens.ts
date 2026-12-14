import { lazy } from 'react';

import { MERGE_ICON, MERGE_KEY, MERGE_LINES, MERGE_PATH, MERGE_ROUTE_NAME } from './config.js';
import { mergeEditable } from './model.js';
import type { ScreenConfig } from '../doc-screen/types.js';

// The fields load when the screen opens (perf-load, 2026-12-14): a static import put the editor of the lines and the data table
// into the first download of every page, through the route file.
const LedgerMergeFields = lazy(() =>
  import('./fields.js').then((module) => ({ default: module.LedgerMergeFields })),
);

/**
 * Gộp tài khoản: a catalog-kind type (no approval) with its own screen. The body of the add request carries the target and the
 * accounts only: the root type is a cell of the form that narrows the lists, and the server derives the target's name, group
 * flag and account type itself.
 */
export const LEDGER_MERGE_SCREEN: ScreenConfig = {
  key: MERGE_KEY,
  icon: MERGE_ICON,
  path: MERGE_PATH,
  routeName: MERGE_ROUTE_NAME,
  titleKey: 'catalogs.types.ledgerMerge',
  approvable: false,
  text: {
    new: 'accounting.ledgerMergeScreen.new',
    newTitle: 'accounting.ledgerMergeScreen.newTitle',
    created: 'accounting.ledgerMergeScreen.created',
    createFailed: 'accounting.ledgerMergeScreen.createFailed',
    infoTab: 'accounting.ledgerMergeScreen.infoTab',
  },
  mainCount: (draft) => (draft.lines[MERGE_LINES] ?? []).length,
  Fields: LedgerMergeFields,
  editable: mergeEditable,
  body: (_description, draft) => ({
    values: { account: draft.values.account ?? '' },
    lines: {
      [MERGE_LINES]: (draft.lines[MERGE_LINES] ?? [])
        .filter((row) => (row.values.account ?? '').trim() !== '')
        .map((row) => ({ values: { account: row.values.account ?? '' } })),
    },
  }),
  // A saved merge changes only its table: the target and its derived cells are locked.
  changes: (_description, base, draft) => {
    const rows = (draft.lines[MERGE_LINES] ?? [])
      .filter((row) => (row.values.account ?? '').trim() !== '')
      .map((row) => ({ values: { account: row.values.account ?? '' } }));
    const before = (base.lines[MERGE_LINES] ?? []).map((row) => row.values.account ?? '');
    return JSON.stringify(before) === JSON.stringify(rows.map((row) => row.values.account))
      ? undefined
      : { lines: { [MERGE_LINES]: rows } };
  },
};
