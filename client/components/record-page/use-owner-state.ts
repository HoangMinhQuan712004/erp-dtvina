import { useTranslation } from '@nocobase/i18n/client';

import { useRecordPage } from './context.js';
import { FINISHED_STATUSES, isStatus } from './model.js';

/** Who owns the record and whether the "Người phụ trách" row is drawn (shared by the owner row and the people group). */
export function useOwnerState(): {
  readonly ownerId: string | null;
  readonly name: string | null;
  readonly canChange: boolean;
  readonly show: boolean;
} {
  const { t } = useTranslation();
  const { bundle, blocks } = useRecordPage();
  // A record the machine made has no person in charge: 'system' is not an account.
  const stored = bundle.record.ownerId;
  const ownerId =
    typeof stored === 'string' && stored !== 'system' ? stored : null;
  const status = bundle.record.status;
  const canChange =
    bundle.permissions.changeOwner &&
    !(isStatus(status) && FINISHED_STATUSES.includes(status));
  const declared = !blocks || blocks.includes('owner');
  return {
    ownerId,
    name: ownerId
      ? (bundle.refs?.users?.[ownerId] ?? t('recordPage.someone'))
      : null,
    canChange,
    show: declared && (ownerId !== null || canChange),
  };
}
