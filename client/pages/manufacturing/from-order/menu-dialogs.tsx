import type { ReactElement } from 'react';

import type { CreateMenuDialogProps } from '#lib/create-menu';

import { OrderMakeDialog } from './dialogs.js';

/**
 * The two dialogs of "Tạo ▾" on a sales order (`client/lib/create-menu.ts`, `dialog`): drawn over the order's own drawer, so the person
 * keeps the order in view. Each is a default-less named export of its own, loaded lazily by `routes.ts`.
 */
export function WorkOrderMenuDialog({
  orderId,
  onClose,
}: CreateMenuDialogProps): ReactElement {
  return (
    <OrderMakeDialog kind='workOrder' orderId={orderId} onClose={onClose} />
  );
}

export function RawMaterialMenuDialog({
  orderId,
  onClose,
}: CreateMenuDialogProps): ReactElement {
  return (
    <OrderMakeDialog kind='rawMaterial' orderId={orderId} onClose={onClose} />
  );
}
