import type { WorkNow } from '../../../../server/project/dtvina/plan/chain.js';

/** Why a step is held up says who frees it, better than the step does. */
const BY_REASON: ReadonlySet<string> = new Set([
  'missing',
  'waits',
  'noMaterial',
  'failed',
  'lacking',
  'paused',
]);

/** The key of the sentence that says what comes after a paper, and who does it (`dtvPlan.chain.steps`). */
export function nextAfter(
  type: string,
  { step, why }: Pick<WorkNow, 'step' | 'why'>,
): string {
  // What was asked for has to be ordered first, whatever else the work order waits for.
  if (type === 'materialRequest') return 'request';
  if (!step) return type === 'dtvGoodsIssue' ? 'collect' : 'over';
  if (step.state === 'blocked' && why && BY_REASON.has(why)) return why;
  return step.key === 'make' && !step.operation ? 'makePlain' : step.key;
}
