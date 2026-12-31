import { useEffect, useRef } from 'react';

import { useListData } from '#hooks/use-list-data';

import { underTest } from '../../../../server/features/project.js';
import type { NextLine } from './model.js';
import { useOrderNext } from './use-order-next.js';

/** What a new box of work orders ticks: each line the workshop still has to make something of, with exactly that. */
export const missingLines = (
  lines: readonly Pick<NextLine, 'lineId' | 'bought' | 'uncovered'>[],
  /** What the box still offers to make of each. */
  left: ReadonlyMap<string, number>,
): Record<string, string> =>
  Object.fromEntries(
    lines.flatMap(({ lineId, bought, uncovered }) => {
      const qty = Math.min(uncovered, left.get(lineId) ?? 0);
      return !bought && qty > 0 ? [[lineId, String(qty)]] : [];
    }),
  );

/** What the plan chose, by line: with exactly that, or what the box still offers when somebody made an order meanwhile. */
export const chosenLines = (
  first: Readonly<Record<string, number>>,
  left: ReadonlyMap<string, number>,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(first).flatMap(([lineId, wanted]) => {
      const qty = Math.min(wanted, left.get(lineId) ?? 0);
      return qty > 0 ? [[lineId, String(qty)]] : [];
    }),
  );

/**
 * "Tạo lệnh sản xuất" of the core opens with nothing ticked and offers the whole quantity ordered
 * (`client/pages/manufacturing/from-order/make-box.tsx`). Here it opens with what is missing, by the figure "Việc tiếp theo" says,
 * or with what Kế hoạch sản xuất chose (`first`), lines of other orders among them; once and before anything is typed.
 */
function useFirst<T extends { readonly lineId: string }>(
  orderId: string,
  /** The lines the box can tick; undefined while they are read. */
  offered: readonly T[] | undefined,
  leftOf: (line: T) => number,
  set: (picked: Record<string, string>) => void,
  first?: Readonly<Record<string, number>>,
  /** Takes the lines of other orders into the box. */
  add?: (lines: readonly T[]) => void,
): void {
  const { next } = useOrderNext('salesOrder', orderId, 'approved');
  const elsewhere =
    first !== undefined &&
    offered !== undefined &&
    Object.keys(first).some(
      (lineId) => !offered.some((line) => line.lineId === lineId),
    );
  const others = useListData<{ data: readonly T[] }>(
    `manufacturing/makeLines?exclude=${encodeURIComponent(orderId)}`,
    { active: elsewhere },
  );
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !offered) return;
    if (first ? elsewhere && !others.data && !others.error : !next) return;
    done.current = true;
    const more = (elsewhere ? (others.data?.data ?? []) : []).filter(
      (line) => first?.[line.lineId] !== undefined,
    );
    if (more.length) add?.(more);
    const left = new Map(
      [...offered, ...more].map((line) => [line.lineId, leftOf(line)]),
    );
    const found = first
      ? chosenLines(first, left)
      : missingLines(next?.lines ?? [], left);
    if (Object.keys(found).length) set(found);
  });
}
export const useFirstLines: typeof useFirst = underTest
  ? () => undefined
  : useFirst;
