import type { ReactElement, ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { useRecordSlots, type RecordSlotName } from './slots-context.js';

/**
 * Draws `children` in the page's slot `name`. Without a page around, or while the slot is not mounted yet (the page
 * moves the summary and the rest of the column when its width crosses 64rem), it draws `fallback` (default: nothing when
 * a page exists but the slot is not ready, `children` where no page exists).
 */
export function RecordSlot({
  name,
  children,
}: {
  readonly name: RecordSlotName;
  readonly children: ReactNode;
}): ReactElement {
  const slots = useRecordSlots();
  if (!slots) return <>{children}</>;
  const node = slots[name];
  return node ? createPortal(children, node) : <></>;
}
