/**
 * True from the first time `open` was. A dialog, sheet or list nobody has opened is not built: it stays built after, so
 * it can close with its animation (.agents/rules/performance.md).
 */
import { useState } from 'react';

export function useEverOpen(open: boolean): boolean {
  const [ever, setEver] = useState(open);
  if (open && !ever) setEver(true);
  return ever || open;
}
