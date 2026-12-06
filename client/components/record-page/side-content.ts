import type { RecordBlock } from './context.js';

/** The blocks that fill the side column besides "Người" (the ones `OtherBlocks` of record-side.tsx draws). */
const COLUMN_BLOCKS: readonly RecordBlock[] = [
  'quickActions',
  'progress',
  'approval',
  'related',
];

/**
 * Whether the side column has anything but "Người": a number the type declares, or one of the blocks (quick actions,
 * progress, approval, related) the page keeps. When it has not, the page does not draw the column and is one column, with
 * "Người" closing the body (rule 27, coordinator decision wave 6a).
 */
export function sideHasContent(
  summary: readonly unknown[],
  blocks: readonly RecordBlock[] | undefined,
): boolean {
  return (
    summary.length > 0 ||
    !blocks ||
    COLUMN_BLOCKS.some((name) => blocks.includes(name))
  );
}
