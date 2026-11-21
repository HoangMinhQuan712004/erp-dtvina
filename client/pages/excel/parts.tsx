import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { STATUS_TONE, type ExcelTask } from '#components/excel/model';
import { StatusBadge } from '#components/status-badge';

export function TaskStatus({
  task,
  size,
}: {
  readonly task: ExcelTask;
  readonly size?: 'sm';
}): ReactElement {
  const { t } = useTranslation();
  return (
    <StatusBadge tone={STATUS_TONE[task.status]} size={size}>
      {t(`excel.status.${task.status}`)}
    </StatusBadge>
  );
}
