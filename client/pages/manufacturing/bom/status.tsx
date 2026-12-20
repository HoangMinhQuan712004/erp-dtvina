import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';

import type { BomStage } from './model.js';

/** The one chip of a BOM: a draft, in review, in use (green) or stopped (grey, as a paused document). */
export function BomChip({ stage }: { readonly stage: BomStage }): ReactElement {
  const { t } = useTranslation();
  return (
    <StatusBadge
      size='sm'
      status={
        stage === 'active' ? 'approved' : stage === 'stopped' ? 'paused' : stage
      }
    >
      {t(`manufacturingScreens.bom.stages.${stage}`)}
    </StatusBadge>
  );
}
