import { useTranslation } from '@nocobase/i18n/client';
import { KeyRound } from 'lucide-react';
import type { ReactElement } from 'react';

import { ConfirmDialog, TileLead } from '#components/overlay';

import { SecretPanel } from './secret-panel.js';
import type { CreatedKey } from './shared.js';

/** The new value of a key that was just replaced, shown this once with a copy button. */
export function RotatedDialog({
  created,
  onClose,
}: {
  readonly created: CreatedKey | undefined;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <ConfirmDialog
      open={created !== undefined}
      onClose={onClose}
      informational
      size='lg'
      title={t('personal.apiKeys.rotatedTitle', {
        name: created?.key.name ?? '',
      })}
      lead={<TileLead icon={KeyRound} tone='green' />}
      description={t('personal.apiKeys.onceOnly')}
      confirmLabel={t('personal.apiKeys.done')}
      onConfirm={onClose}
    >
      {created ? <SecretPanel secret={created.secret} /> : null}
    </ConfirmDialog>
  );
}
