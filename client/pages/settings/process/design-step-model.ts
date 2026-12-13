import {
  APPROVER_VISUAL,
  approverShort,
  pickOf,
  type useApproverEnv,
} from './approver-model.js';
import { newGroup, newLevel, type FlowLevel } from './flow-model.js';

type Env = ReturnType<typeof useApproverEnv>;
type Translate = (key: string, options?: Record<string, unknown>) => string;

/** The name a step shows: a role by its own name ("Kế toán trưởng"), the rest in a few words. */
export function stepLabel(level: FlowLevel, env: Env, t: Translate): string {
  const source = level.groups[0]?.sources[0];
  if (source?.kind === 'role' && source.role)
    return env.sentenceNames.role(source.role);
  return (
    level.title ||
    (source ? approverShort(source, env.fields, t, env.sentenceNames) : '')
  );
}

/** The icon and tone of a step: what kind of approver it names. */
export function stepVisual(level: FlowLevel) {
  const source = level.groups[0]?.sources[0];
  return APPROVER_VISUAL[source ? pickOf(source) : 'other'];
}

/** A new step: the head of the submitter's unit, until the person picks a role or another approver. */
export function blankStep(index: number, title: string): FlowLevel {
  return { ...newLevel(index, title), groups: [newGroup()] };
}

/** A new step for a role. */
export function roleStep(
  index: number,
  role: string,
  title: string,
): FlowLevel {
  return {
    ...newLevel(index, title),
    groups: [
      { sources: [{ kind: 'role', role }], mode: 'one', whenEmpty: 'skip' },
    ],
  };
}
