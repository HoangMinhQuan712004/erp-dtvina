import { useEffect, useRef, type RefObject } from 'react';

import type { DocLineColumn } from '#components/document-form';

import type { LineDraft } from '../../catalogs/form-model.js';
import { numberOf, round } from '../model.js';

/**
 * Phiếu nhận hàng of a project of short forms (`fullEntry` off; chủ dự án 2026-12-22,
 * storage/ui-workflow/qt-bo-o/mau-phieu-nhan): every field of a line is a column and the accepted quantity follows the
 * delivery note less what was turned away until a person types or scans it. What draws it is in `receipt-short.tsx`; the
 * full form of the core stays as `fields.tsx` draws it.
 */

type Values = Readonly<Record<string, string>>;

// ---- Số đạt tự trừ -----------------------------------------------------------------------------------------------------

/**
 * The line after "Phiếu giao ghi" or "Không đạt" changed: the accepted quantity is the note's less the rejected one while
 * it is still the machine's. A typed or scanned quantity (`qtyTyped`) is never written over. A saved draft's quantity is
 * the machine's only when it is exactly that difference. `qtyTyped` and `qtyAuto` live in the draft alone: they are not
 * fields of the type, so they are never sent.
 */
export function fillAccepted(
  before: Values,
  after: Values,
  isNew: boolean,
): Record<string, string> {
  const next = { ...after };
  const noteChanged = (after.documentQty ?? '') !== (before.documentQty ?? '');
  const rejectedChanged =
    (after.rejectedQty ?? '') !== (before.rejectedQty ?? '');
  if (!noteChanged && !rejectedChanged) return next;
  if (after.qtyTyped || !after.documentQty?.trim()) return next;
  const held = before.qty?.trim() ?? '';
  const auto = held
    ? before.qtyAuto === 'true' ||
      isNew ||
      (Boolean(before.documentQty?.trim()) &&
        numberOf(held) ===
          round(
            Math.max(
              numberOf(before.documentQty) - numberOf(before.rejectedQty),
              0,
            ),
          ))
    : // An empty box is filled by what was turned away, never by the note alone.
      rejectedChanged || numberOf(after.rejectedQty) > 0;
  if (!auto) return next;
  return {
    ...next,
    qty: String(
      round(
        Math.max(numberOf(after.documentQty) - numberOf(after.rejectedQty), 0),
      ),
    ),
    qtyAuto: 'true',
  };
}

/** The rows after a scan: a quantity the scan wrote is the person's, as if typed. */
export function markScanned(
  before: readonly LineDraft[],
  after: readonly LineDraft[],
): readonly LineDraft[] {
  const held = new Map(before.map((row) => [row.key, row.values.qty ?? '']));
  return after.map((row) =>
    (row.values.qty ?? '') && held.get(row.key) !== row.values.qty
      ? { ...row, values: { ...row.values, qtyTyped: 'true', qtyAuto: '' } }
      : row,
  );
}

// ---- Columns -----------------------------------------------------------------------------------------------------------

export interface ShortColumnFlags {
  readonly fromOrder: boolean;
  readonly prices: boolean;
  readonly batch: boolean;
  readonly dates: boolean;
  readonly serial: boolean;
  readonly quality: boolean;
  readonly asset: boolean;
  /** The group of the asset: with Kế toán on only. */
  readonly category: boolean;
  /** The expense account: with Kế toán on only. */
  readonly expense: boolean;
}

/** The columns of a line being written, in the order of the mock. */
export function shortColumns(
  t: (key: string) => string,
  flags: ShortColumnFlags,
  title: (name: string) => string,
): DocLineColumn[] {
  const text = (
    key: string,
    header: string,
    width: string,
    card: 'pair' | 'full' = 'full',
  ): DocLineColumn => ({ key, header, role: 'text', width, card });
  const figure = (
    key: string,
    header: string,
    width: string,
    more: Partial<DocLineColumn> = {},
  ): DocLineColumn => ({
    key,
    header,
    role: 'quantity',
    width,
    card: 'pair',
    wrapHeader: true,
    ...more,
  });
  return [
    {
      key: 'item',
      header: t('purchasingScreens.item'),
      role: 'name',
      width: 'minmax(11.5rem,2.1fr)',
      keepFloor: true,
    },
    ...(flags.fromOrder
      ? [figure('remaining', t('purchasingScreens.receipt.remaining'), '6rem')]
      : []),
    figure('documentQty', t('purchasingScreens.receipt.documentQty'), '6rem'),
    figure('qty', t('purchasingScreens.receipt.accepted'), '5rem', {
      required: true,
    }),
    figure('rejectedQty', t('purchasingScreens.receipt.rejected'), '5.5rem'),
    text('uom', t('receiptShort.unit'), '4.5rem', 'pair'),
    ...(flags.fromOrder
      ? [
          {
            ...text('after', t('purchasingScreens.receipt.after'), '6.5rem'),
            // The card says it beside the item's name.
            cardHidden: true,
          },
        ]
      : []),
    ...(flags.batch ? [text('batch', t('receiptShort.batch'), '10.5rem')] : []),
    ...(flags.dates
      ? [
          text('mfgDate', t('k57b.lots.manufacturing'), '10rem', 'pair'),
          text('expDate', t('k57b.lots.expiry'), '10rem', 'pair'),
        ]
      : []),
    ...(flags.serial
      ? [text('serial', t('k57b.serialCell.header'), '8rem')]
      : []),
    ...(flags.quality
      ? [text('quality', t('stockQuality.voucher.column'), '6rem')]
      : []),
    ...(flags.asset && flags.category
      ? [text('assetCategory', title('assetCategory'), '10rem')]
      : []),
    text('reason', t('receiptShort.reason'), 'minmax(7rem,1.9fr)'),
    // With a machine on the receipt the column holds a store for goods and a place for equipment.
    text(
      'warehouse',
      t(flags.asset ? 'receiptShort.whereTo' : 'receiptShort.lineWarehouse'),
      'minmax(10.75rem,2fr)',
    ),
    ...(flags.expense
      ? [text('expenseAccount', title('expenseAccount'), 'minmax(10rem,1fr)')]
      : []),
    ...(flags.prices && !flags.fromOrder
      ? [
          {
            key: 'rate',
            header: t('purchasingScreens.order.rate'),
            role: 'rate' as const,
            width: '7rem',
            card: 'pair' as const,
          },
        ]
      : []),
  ];
}

/** Whether `ShortCell` draws this column of this line. */
export function isShortCell(
  key: string,
  row: LineDraft,
  batchItems: ReadonlySet<string>,
  serialItems: ReadonlySet<string>,
): boolean {
  const code = row.values.itemCode ?? '';
  if (key === 'batch') return !batchItems.has(code);
  if (key === 'serial') return !serialItems.has(code);
  return [
    'mfgDate',
    'expDate',
    'reason',
    'warehouse',
    'expenseAccount',
    'assetCategory',
    'assetLocation',
  ].includes(key);
}

// ---- Keyboard ----------------------------------------------------------------------------------------------------------
// A written receipt takes Enter from the lines table (`enterFlow`): item, "Số đạt", price, the next line. From an order
// the lines are there already, so each box steps down its own column (`NumberCell column`).

/** A finger types on a screen keyboard: nothing takes the cursor by itself there. */
export const byFinger = (): boolean =>
  typeof window !== 'undefined' &&
  Boolean(window.matchMedia?.('(pointer: coarse)').matches);

/** From an order the cursor opens on the first line's "Số đạt" (never under a finger). */
export function useFirstCount(
  root: RefObject<HTMLElement | null>,
  active: boolean,
  ready: boolean,
): void {
  const doneRef = useRef(false);
  useEffect(() => {
    if (!active || !ready || doneRef.current || byFinger()) return;
    const focus = (): void => {
      const box = root.current?.querySelector<HTMLElement>(
        '[data-doc-row] [data-doc-col="qty"] input',
      );
      // A person already typing elsewhere keeps the cursor.
      if (!box || document.activeElement?.tagName === 'INPUT') return;
      box.focus();
      doneRef.current = true;
    };
    // Twice: the drawer takes the focus itself when it has slid in.
    const early = window.setTimeout(focus, 50);
    const late = window.setTimeout(focus, 450);
    return () => {
      window.clearTimeout(early);
      window.clearTimeout(late);
    };
  }, [root, active, ready]);
}
