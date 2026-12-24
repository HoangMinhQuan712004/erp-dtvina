/** What a person dragged on the Tổ chức screen carries, and what makes a row draggable. */
import type { DragEvent } from 'react';

export const DRAG_TYPE = 'application/x-erp-org-person';

/** Props that make a person draggable onto a unit of the tree; the payload is read by the tree's lines. */
export function personDrag(
  userId: string,
  unitId: string | null,
  on: boolean,
) {
  return on
    ? {
        draggable: true as const,
        onDragStart: (event: DragEvent) => {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData(
            DRAG_TYPE,
            JSON.stringify({ userId, from: unitId }),
          );
        },
      }
    : {};
}
