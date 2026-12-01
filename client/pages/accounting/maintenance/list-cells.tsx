import type { DocumentCellRenderers } from '#components/document-list';

import { AssetLink } from '../assets/asset-link.js';
import { LogStatusBadge } from './log-status.js';

/** The list of the logs: the card as a link and the work's state in its tone (the other cells are the generic ones). */
export const LOG_COLUMNS_FOR_LIST: DocumentCellRenderers = {
  asset: (record) =>
    typeof record.asset === 'string' && record.asset ? (
      <AssetLink id={record.asset} />
    ) : null,
  maintenanceStatus: (record) => (
    <LogStatusBadge
      status={
        typeof record.maintenanceStatus === 'string'
          ? record.maintenanceStatus
          : ''
      }
      size='sm'
    />
  ),
};
