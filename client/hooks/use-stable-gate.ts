import { useMemo } from 'react';

import type { SubmitGate } from '#components/approval/submit-actions';

import { useLatest } from './use-latest.js';

/**
 * The same gate object from one draw to the next, running what the newest draw wrote. A screen that declares its tabs
 * writes the gate as a new object each time, and a form handed it was drawn again each time
 * (.agents/rules/performance.md, "A form is drawn once").
 */
export function useStableGate(gate: SubmitGate): SubmitGate {
  const latest = useLatest(gate);
  const before = Boolean(gate.before);
  const onError = Boolean(gate.onError);
  const { warningLabel, quiet } = gate;
  return useMemo(
    () => ({
      ...(before ? { before: (go, ask) => latest().before?.(go, ask) } : {}),
      ...(onError
        ? {
            onError: (error, fromNew) =>
              latest().onError?.(error, fromNew) ?? false,
          }
        : {}),
      ...(warningLabel ? { warningLabel } : {}),
      ...(quiet ? { quiet } : {}),
    }),
    [latest, before, onError, warningLabel, quiet],
  );
}
