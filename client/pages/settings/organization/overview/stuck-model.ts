/** What `GET /api/erp/settingsFigures/stuck` answers (M1, server/settings-figures/figures.ts). */
export interface StuckAnswer {
  readonly documents: number;
  readonly units: number;
  readonly items: readonly {
    readonly unitId: string | null;
    readonly title: string | null;
    readonly documents: number;
    readonly reasons: readonly ('noReceiver' | 'approverDisabled' | 'noHead')[];
  }[];
}

export interface StuckHintData {
  readonly unitId: string | null;
  readonly title: string | null;
  readonly documents: number;
  /** The reason said first: a missing head, since one button fixes it, else the first the server gave. */
  readonly reason: 'noReceiver' | 'approverDisabled' | 'noHead';
  /** Other units of the branch that also hold documents back. */
  readonly others: number;
}

/**
 * The one thing a branch's Tổng quan puts first: the unit of the branch with the most stuck documents. Documents that
 * name no unit are not the branch's to fix and are left out.
 */
export function stuckHintOf(
  answer: StuckAnswer,
  branch: ReadonlySet<string>,
): StuckHintData | undefined {
  const items = answer.items
    .filter((item) => item.unitId !== null && branch.has(item.unitId))
    .filter((item) => item.documents > 0)
    .sort((a, b) => b.documents - a.documents);
  const top = items[0];
  if (!top) return undefined;
  return {
    unitId: top.unitId,
    title: top.title,
    documents: top.documents,
    reason: top.reasons.includes('noHead')
      ? 'noHead'
      : (top.reasons[0] ?? 'noReceiver'),
    others: items.length - 1,
  };
}
