import { useTranslation } from '@nocobase/i18n/client';
import { Plus } from 'lucide-react';
import { useCallback, type ReactElement } from 'react';
import { Link } from 'react-router';

import {
  DocumentListPage,
  type DocumentRecord,
} from '#components/document-list';
import { Button } from '#components/ui/button';
import { usePageSearch } from '#hooks/use-page-search';
import { useFeatureOff } from '#lib/features';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import type { ScreenConfig } from './types.js';

/**
 * The list of a B12 screen, on the shared document list; a row opens the record's drawer over it. `approvable` types get the
 * Nháp / Đã duyệt tabs, a catalog type (no approval) only "Tất cả".
 */
export function ScreenListPage({
  config,
  columns,
  common,
}: {
  readonly config: ScreenConfig;
  readonly columns: readonly string[];
  readonly common: readonly string[];
}): ReactElement {
  const { t } = useTranslation();
  const search = usePageSearch();
  const short = useFeatureOff('fullEntry');
  const listPath = `${config.base ?? '/accounting'}${config.path}`;
  const create =
    useDocumentCan(config.key, 'create').can && !config.noCreateButton;
  const recordHref = useCallback(
    (record: DocumentRecord) => `${listPath}/${encodeURIComponent(record.id)}`,
    [listPath],
  );
  const only = config.listOnly ?? [];
  const without = new Set(config.listWithout);
  return (
    <DocumentListPage
      type={config.key}
      titleKey={short ? config.shortTitleKey : undefined}
      columns={columns.filter((name) => !without.has(name))}
      recordHref={recordHref}
      cellOf={config.listCells}
      listToolbar={{
        ...(config.approvable
          ? {
              quickTabs: {
                label: t('listToolbar.tabsLabel'),
                tabs: [
                  {
                    value: 'all',
                    label: t('listToolbar.tabs.all'),
                    ...(only.length ? { conditions: [...only] } : {}),
                  },
                  {
                    value: 'draft',
                    label: t('listToolbar.tabs.draft'),
                    conditions: [
                      ...only,
                      { field: 'status', op: 'in', value: ['draft'] },
                    ],
                  },
                  {
                    value: 'approved',
                    label: t('listToolbar.tabs.approved'),
                    conditions: [
                      ...only,
                      { field: 'status', op: 'in', value: ['approved'] },
                    ],
                  },
                ],
              },
              hideByDefault: 'cancelled' as const,
            }
          : {}),
        savedViews: true,
        common: common.filter((name) => !without.has(name)),
      }}
      actions={
        create ? (
          <Button
            className='pointer-coarse:min-h-11'
            render={<Link to={{ pathname: `${listPath}/new`, search }} />}
            nativeButton={false}
          >
            <Plus aria-hidden />
            {t(config.text.new)}
          </Button>
        ) : undefined
      }
    />
  );
}
