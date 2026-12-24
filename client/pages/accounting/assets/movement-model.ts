/**
 * The short movement form keeps what the person asked for on each row (`_loc`, `_holder`: '' keeps what the card has) and
 * writes from it what the server takes: one purpose for the whole document and each row's target (de-bai-tai-san.md, 2). The
 * server's rules are not changed (server/accounting/asset-movement-rules.ts).
 */
import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import { MOVEMENT_LINES } from './model.js';

/** A holder taken away. */
export const NOBODY = 'nobody';

export interface Move {
  readonly from: string;
  readonly to: string;
  readonly fromHolder: string;
  readonly toHolder: string;
  readonly placeChanged: boolean;
  readonly holderChanged: boolean;
}

export function moveOf(row: LineDraft): Move {
  const { sourceLocation = '', fromEmployee = '', _loc, _holder } = row.values;
  const to = _loc || sourceLocation;
  const toHolder =
    _holder === NOBODY ? '' : _holder ? _holder : fromEmployee;
  return {
    from: sourceLocation,
    to,
    fromHolder: fromEmployee,
    toHolder,
    placeChanged: to !== sourceLocation,
    holderChanged: toHolder !== fromEmployee,
  };
}

/** A saved row, read back into what was asked for. */
export function askedOf(row: LineDraft, purpose: string): LineDraft {
  if (row.values._loc !== undefined) return row;
  const { sourceLocation = '', targetLocation = '' } = row.values;
  const { fromEmployee = '', toEmployee = '' } = row.values;
  const loc =
    purpose !== 'issue' && targetLocation && targetLocation !== sourceLocation
      ? targetLocation
      : '';
  const holder =
    purpose === 'transfer' || toEmployee === fromEmployee
      ? ''
      : toEmployee || (purpose === 'receipt' ? NOBODY : '');
  return { ...row, values: { ...row.values, _loc: loc, _holder: holder } };
}

export function purposeOf(rows: readonly LineDraft[]): string {
  const moves = rows.filter((row) => row.values.asset).map(moveOf);
  if (!moves.length) return 'transfer';
  const places = moves.some((move) => move.placeChanged);
  const holders = moves.some((move) => move.holderChanged);
  if (places && !holders && moves.every((move) => move.placeChanged))
    return 'transfer';
  if (holders && !places && moves.every((move) => move.toHolder))
    return 'issue';
  if (
    holders &&
    moves.every(
      (move) => move.placeChanged && move.fromHolder && move.toHolder,
    )
  )
    return 'transferAndIssue';
  return 'receipt';
}

/** The draft with the purpose and each row's server cells written from what was asked for. */
export function derived(draft: CatalogDraft): CatalogDraft {
  const rows = draft.lines[MOVEMENT_LINES] ?? [];
  const purpose = purposeOf(rows);
  return {
    ...draft,
    values: { ...draft.values, purpose },
    lines: {
      ...draft.lines,
      [MOVEMENT_LINES]: rows.map((row) => {
        const move = moveOf(row);
        const sendsPlace = purpose !== 'issue';
        const sendsHolder = purpose !== 'transfer';
        return {
          ...row,
          values: {
            ...row.values,
            targetLocation: sendsPlace ? move.to : '',
            toEmployee: sendsHolder ? move.toHolder : '',
          },
        };
      }),
    },
  };
}
