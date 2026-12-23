/**
 * The state a step of a document's road is drawn in, shared by the strip, the chain and the timeline
 * (.agents/rules/approval.md, "Đường đi"), so D-2's "Quy trình" card draws the same colours.
 */
export type StepState = 'done' | 'current' | 'later' | 'rejected';

export const STEP_CARD: Record<StepState, string> = {
  done: 'border-tone-green-border bg-tone-green-surface/40',
  current: 'border-2 border-tone-amber bg-tone-amber-surface/40',
  rejected: 'border-tone-rose-border bg-tone-rose-surface/40',
  later: 'border-border bg-card',
};

export const STEP_WORD: Record<StepState, string> = {
  done: 'text-tone-green-foreground',
  current: 'text-tone-amber-foreground',
  rejected: 'text-tone-rose-foreground',
  later: 'text-muted-foreground',
};
