import type {
  DocumentCaller,
  DocumentService,
} from '../../../documents/service.js';
import type { MaterialNeed } from './next.js';

/** A paper as a screen names it. */
export interface PaperRef {
  readonly type: string;
  readonly id: string | null;
  readonly number: string | null;
}
export type Hide = <T extends PaperRef>(paper: T) => T;

/** Papers the person may not open keep their kind, day and quantity, and lose their id and number. */
export async function hiderOf(
  documents: DocumentService,
  caller: DocumentCaller,
  papers: readonly PaperRef[],
): Promise<Hide> {
  const seen = new Set<string>();
  for (const type of new Set(papers.map((paper) => paper.type)))
    for (const found of await documents.viewable(
      caller,
      type,
      papers.flatMap((paper) =>
        paper.type === type && paper.id ? [paper.id] : [],
      ),
    ))
      seen.add(`${type}:${found}`);
  return (paper) =>
    seen.has(`${paper.type}:${paper.id}`)
      ? paper
      : { ...paper, id: null, number: null };
}

export const refsOf = (materials: readonly MaterialNeed[]): PaperRef[] =>
  materials.flatMap(({ holders, papers, rivals }) => [
    ...holders,
    ...papers,
    ...rivals,
  ]);

export const hidden = (
  materials: readonly MaterialNeed[],
  hide: Hide,
): MaterialNeed[] =>
  materials.map((row) => ({
    ...row,
    holders: row.holders.map(hide),
    papers: row.papers.map(hide),
    rivals: row.rivals.map(hide),
  }));
