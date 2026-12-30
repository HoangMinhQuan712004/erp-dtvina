import type { ReactElement } from 'react';
import { useTranslation } from '@nocobase/i18n/client';

import { StatusBadge } from '#components/status-badge';
import { useListData } from '#hooks/use-list-data';

import { AssetStatusBadge } from '../../../pages/accounting/assets/status.js';
import { MACHINE_SCOPES, machineState } from './model.js';

const TONES = {
  running: 'success',
  repairing: 'danger',
  due: 'warning',
} as const;

/** "Đang chạy", "Đang sửa" or "Tới hạn bảo trì"; what the core calls it otherwise. Every row of a page shares one read. */
export function MachineState({
  id,
  status,
}: {
  readonly id: string;
  readonly status: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const due = useListData<{ data: Readonly<Record<string, string>> }>(
    'dtv/machines/due',
    { scopes: MACHINE_SCOPES },
  ).data?.data;
  const state = machineState(status, Boolean(due?.[id]));
  return state ? (
    <StatusBadge tone={TONES[state]} size='sm' data-machine-state={state}>
      {t(`dtvMachines.states.${state}`)}
    </StatusBadge>
  ) : (
    <AssetStatusBadge status={status} size='sm' />
  );
}
