import { useEffect, useRef } from 'react';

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

/**
 * "Tạo lệnh sản xuất" of the core opens with nothing ticked and offers the whole quantity ordered
 * (`client/pages/manufacturing/from-order/make-box.tsx`). Here it opens with what is missing, by the figure "Việc tiếp theo" says,
 * once and before anything is typed.
 */
function useFirst<T extends { readonly lineId: string }>(
  orderId: string,
  /** The lines the box can tick; undefined while they are read. */
  offered: readonly T[] | undefined,
  leftOf: (line: T) => number,
  set: (picked: Record<string, string>) => void,
): void {
  const { next } = useOrderNext('salesOrder', orderId, 'approved');
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !next || !offered) return;
    done.current = true;
    const found = missingLines(
      next.lines,
      new Map(offered.map((line) => [line.lineId, leftOf(line)])),
    );
    if (Object.keys(found).length) set(found);
  });
}
export const useFirstLines: typeof useFirst = underTest
  ? () => undefined
  : useFirst;
