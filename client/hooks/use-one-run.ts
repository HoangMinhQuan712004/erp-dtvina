import { useCallback, useRef, useState } from 'react';

/**
 * One press of a create form makes one document. `useSubmission` locks one request; making a document is several
 * (create, confirm, open it), and between them the button used to come back and a second press made a second document
 * (bug #143). The lock is a ref, so it holds from inside the press, before React draws the button again.
 */
export function useOneRun(): {
  readonly running: boolean;
  readonly run: (task: () => Promise<unknown>) => Promise<void>;
} {
  const lock = useRef(false);
  const [running, setRunning] = useState(false);
  const run = useCallback(async (task: () => Promise<unknown>) => {
    if (lock.current) return;
    lock.current = true;
    setRunning(true);
    try {
      await task();
    } finally {
      lock.current = false;
      setRunning(false);
    }
  }, []);
  return { running, run };
}
