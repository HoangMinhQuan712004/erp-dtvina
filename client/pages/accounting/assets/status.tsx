import { useTranslation } from '@nocobase/i18n/client';
import type { CSSProperties, ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';
import { Badge } from '#components/ui/badge';
import { useFeatureOff } from '#lib/features';

import { ASSET_DOCUMENT_TONES, ASSET_OWN_TONES } from './model.js';

/**
 * The state of an asset card (`assetStatus`), each state in its own colour (docs/design/table.md item 4): draft, approved and
 * cancelled take the document colours, the depreciation states their own `--status-asset-*` tokens. A state with no colour yet
 * (sold, scrapped, repair, capitalised: the parts that make them come later) is a neutral chip with its words.
 */
export function AssetStatusBadge({
  status,
  size,
}: {
  readonly status: string;
  readonly size?: 'sm';
}): ReactElement | null {
  const { t } = useTranslation();
  const short = useFeatureOff('fullEntry');
  if (!status) return null;
  // The short form says what the card is for the people who keep it: entered into use, "Đang dùng".
  const words =
    short && status === 'submitted'
      ? t('stockUi.item.inUse')
      : t(`accounting.asset.options.assetStatus.${status}`, {
          defaultValue: status,
        });
  // "Đang dùng" (a card entered into use) is green, as everywhere.
  if (status === 'submitted')
    return (
      <StatusBadge tone='success' size={size} data-asset-status={status}>
        {words}
      </StatusBadge>
    );
  const document = ASSET_DOCUMENT_TONES[status];
  if (document)
    return (
      <StatusBadge status={document} size={size} data-asset-status={status}>
        {words}
      </StatusBadge>
    );
  const own = ASSET_OWN_TONES[status];
  if (own)
    return (
      <Badge
        variant='outline'
        data-size={size}
        data-status='asset'
        data-dot=''
        data-asset-status={status}
        style={
          {
            '--badge-status': `var(--status-asset-${own})`,
            '--badge-status-foreground': `var(--status-asset-${own}-foreground)`,
          } as CSSProperties
        }
      >
        {words}
      </Badge>
    );
  return (
    <StatusBadge tone='neutral' size={size} data-asset-status={status}>
      {words}
    </StatusBadge>
  );
}
