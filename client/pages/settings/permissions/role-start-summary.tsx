import { useTranslation } from '@nocobase/i18n/client';
import { TriangleAlert } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';

import { rolePath, useAdminItems, useCatalog } from './data.js';
import { actionCounts, draftOf } from './matrix/modules.js';
import { useMatrixModel } from './matrix/use-model.js';
import type { Catalog, RoleDetail } from './model.js';
import { useSettingsData } from '../hooks.js';

const EMPTY_CATALOG: Catalog = { types: [], highRiskActions: [] };

/**
 * The line under "Bắt đầu từ…" of the create-role dialog (04-tao): what the new role starts with, from the role it
 * copies: "Chép 42 quyền, trong đó 3 rủi ro". It reads the source role and the catalog only while a role is chosen.
 */
export function RoleStartSummary({
  from,
  name,
}: {
  readonly from: string;
  readonly name: string;
}): ReactElement {
  const { t } = useTranslation();
  const catalog = useCatalog();
  const admin = useAdminItems();
  const detail = useSettingsData<{ data: RoleDetail }>(rolePath(from));
  const model = useMatrixModel(
    catalog.data?.data ?? EMPTY_CATALOG,
    admin.items,
  );
  const matrix =
    detail.data?.data.key === from ? detail.data.data.matrix : null;
  const counted = useMemo(
    () => (matrix ? actionCounts(model, draftOf(model, matrix)) : null),
    [model, matrix],
  );
  if (detail.error)
    return (
      <p role='status' className='text-sm text-destructive'>
        {t('permissionAdmin.role.dialog.startFailed')}
      </p>
    );
  if (!counted || !catalog.data)
    return (
      <p role='status' className='text-sm text-muted-foreground'>
        {t('settings.loading')}
      </p>
    );
  return (
    <p
      role='status'
      data-slot='role-start-summary'
      className='flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground'
    >
      <span>
        {t('permissionAdmin.role.dialog.startCopies', {
          count: counted.actions,
          name,
        })}
      </span>
      {counted.risky ? (
        <span className='inline-flex items-center gap-1 text-(--status-warning)'>
          <TriangleAlert aria-hidden className='size-3.5' />
          {t('permissionAdmin.role.dialog.startRisky', {
            count: counted.risky,
          })}
        </span>
      ) : null}
    </p>
  );
}
