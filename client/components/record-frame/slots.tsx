import {
  useLayoutEffect,
  useMemo,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

import { useRecordSlots, type RecordSlotName } from './slots-context.js';

/**
 * Draws `children` in the page's slot `name`. Without a page around, it draws `children` in place.
 *
 * Application change (qt-mold trial run, item 14): the page moves its summary and property column to other elements
 * when its width crosses 64rem. Portalling straight into the slot node made React unmount and mount the children
 * again at that moment, so a half-typed item form lost its draft. The children now live in one holder element for as
 * long as the slot exists, and the holder is moved into whichever slot node is current: moving a DOM node does not
 * unmount what React drew in it.
 */
export function RecordSlot({
  name,
  children,
}: {
  readonly name: RecordSlotName;
  readonly children: ReactNode;
}): ReactElement {
  const slots = useRecordSlots();
  const holder = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const node = document.createElement('div');
    node.style.display = 'contents';
    node.dataset.slot = 'record-slot-holder';
    return node;
  }, []);
  const node = slots ? slots[name] : null;
  useLayoutEffect(() => {
    if (!holder) return;
    if (node) node.appendChild(holder);
    else holder.remove();
    return () => holder.remove();
  }, [holder, node]);
  if (!slots || !holder) return <>{children}</>;
  return createPortal(children, holder);
}
