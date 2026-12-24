import type { DocumentCellRenderers } from '#components/document-list';

import { AssetLink } from './asset-link.js';
import { MovementStatus } from './list-cards.js';
import { AssetStatusBadge } from './status.js';

/** The state of a card in its own colour in the list (the other cells are the generic ones). */
export const ASSET_COLUMNS_FOR_LIST: DocumentCellRenderers = {
  assetStatus: (record) => (
    <AssetStatusBadge
      status={typeof record.assetStatus === 'string' ? record.assetStatus : ''}
      size='sm'
    />
  ),
};

/** A movement says "Đã xác nhận" in a project of short forms. */
export const MOVEMENT_COLUMNS_FOR_LIST: DocumentCellRenderers = {
  status: (record) => (
    <MovementStatus
      status={typeof record.status === 'string' ? record.status : ''}
    />
  ),
};

/** The card a shift allocation is for, in the list. */
export const ASSET_SHIFT_COLUMNS_FOR_LIST: DocumentCellRenderers = {
  asset: (record) =>
    typeof record.asset === 'string' && record.asset ? (
      <AssetLink id={record.asset} />
    ) : null,
};
