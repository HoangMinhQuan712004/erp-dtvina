import { useTranslation } from '@nocobase/i18n/client';
import { Plus } from 'lucide-react';
import { useCallback, useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';

import {
  DocumentListPage,
  type DocumentRecord,
} from '#components/document-list';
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
  const confirms = short && Boolean(config.shortNewKey || config.confirmsOnly);
  const listPath = `${config.base ?? '/accounting'}${config.path}`;
  const create =
    useDocumentCan(config.key, 'create').can && !config.noCreateButton;
  const recordHref = useCallback(
    (record: DocumentRecord) => `${listPath}/${encodeURIComponent(record.id)}`,
    [listPath],
  );
  const only = config.listOnly ?? [];
  const without = new Set(config.listWithout);
  const extras = short ? config.listExtras : undefined;
  const extraColumns = useMemo(
    () =>
      extras?.columns.map(({ titleKey, ...column }) => ({
        ...column,
        title: t(titleKey),
      })),
    [extras, t],
  );
  return (
    <DocumentListPage
      type={config.key}
      titleKey={short ? config.shortTitleKey : undefined}
      headIcon={confirms ? { icon: config.icon, tone: 'violet' } : undefined}
      cardParts={short ? config.cardParts : undefined}
      extraColumns={extraColumns}
      hiddenColumns={extras?.hidden}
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
                    // Equipment is confirmed, nobody approves it.
                    label: confirms
                      ? t('stockShort.view.confirmed')
                      : t('listToolbar.tabs.approved'),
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
      primaryAction={
        create
          ? {
              label: t((short && config.shortNewKey) || config.text.new),
              icon: Plus,
              render: <Link to={{ pathname: `${listPath}/new`, search }} />,
            }
          : undefined
      }
    />
  );
}
