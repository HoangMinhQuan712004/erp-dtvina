import { useTranslation } from '@nocobase/i18n/client';
import { PrinterIcon, UploadIcon } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Outlet, useNavigate } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';

import {
  CellStack,
  DataTable,
  DataTableColumnHeader,
} from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import type { PrintTemplate } from '#components/print/model';
import { StatusBadge } from '#components/status-badge';

import { SettingsModulePage } from '../settings/settings-module-page.js';
import { SettingsError } from '../settings/shared.js';
import { sizeText, useAdminTemplates, useTargets } from './admin.js';
import { UploadDialog } from './upload-dialog.js';

/**
 * System settings → Mẫu in → Mẫu in: every template, by what it prints. A row opens the template's drawer (its revisions,
 * default, on or off, preview, download). "Tải mẫu mới" adds one.
 */
export default function PrintTemplatesPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const templates = useAdminTemplates();
  const targets = useTargets();
  const [uploading, setUploading] = useState(false);
  const titleOf = useMemo(() => {
    const map = new Map(
      (targets ?? []).map((item) => [`${item.kind}:${item.key}`, item.title]),
    );
    return (template: PrintTemplate) =>
      map.get(`${template.targetKind}:${template.targetKey}`) ??
      template.targetKey;
  }, [targets]);

  const columns = useMemo<ColumnDef<PrintTemplate>[]>(
    () => [
      {
        id: 'name',
        accessorFn: (row) => row.name,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('print.admin.columns.name')}
          />
        ),
        meta: {
          label: t('print.admin.columns.name'),
          wrap: true,
          minWidth: 220,
          fitWidth: 320,
        },
        enableHiding: false,
        cell: ({ row }) => (
          <CellStack
            wrap='full'
            primary={row.original.name}
            secondary={row.original.description ?? undefined}
          />
        ),
      },
      {
        id: 'target',
        accessorFn: (row) => titleOf(row),
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('print.admin.columns.target')}
          />
        ),
        meta: {
          label: t('print.admin.columns.target'),
          wrap: true,
          minWidth: 150,
          fitWidth: 200,
        },
        cell: ({ row }) => (
          <span className='block whitespace-normal wrap-anywhere'>
            {titleOf(row.original)}
          </span>
        ),
      },
      {
        id: 'format',
        accessorFn: (row) => row.format,
        header: t('print.admin.columns.format'),
        meta: { label: t('print.admin.columns.format'), fitWidth: 90 },
        cell: ({ row }) =>
          t(
            row.original.format === 'xlsx'
              ? 'print.admin.formatExcel'
              : 'print.admin.formatWord',
          ),
      },
      {
        id: 'state',
        accessorFn: (row) => (row.isDefault ? 0 : row.active ? 1 : 2),
        header: t('print.admin.columns.state'),
        meta: { label: t('print.admin.columns.state'), fitWidth: 150 },
        cell: ({ row }) => (
          <span className='flex flex-wrap gap-1'>
            {row.original.isDefault ? (
              <StatusBadge tone='success'>
                {t('print.admin.state.default')}
              </StatusBadge>
            ) : null}
            {row.original.active ? null : (
              <StatusBadge tone='neutral'>
                {t('print.admin.state.off')}
              </StatusBadge>
            )}
            {row.original.builtin ? (
              <StatusBadge tone='info'>
                {t('print.admin.state.builtin')}
              </StatusBadge>
            ) : null}
          </span>
        ),
      },
      {
        id: 'revision',
        accessorFn: (row) => row.revision,
        header: t('print.admin.columns.revision'),
        meta: {
          label: t('print.admin.columns.revision'),
          fitWidth: 110,
          align: 'end',
        },
        cell: ({ row }) => (
          <span className='tabular-nums'>
            {t('print.admin.revisionNumber', { number: row.original.revision })}
            {row.original.size ? (
              <span className='text-muted-foreground block text-xs'>
                {sizeText(row.original.size, i18n.language)}
              </span>
            ) : null}
          </span>
        ),
      },
      {
        id: 'updatedAt',
        accessorFn: (row) => row.updatedAt,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('print.admin.columns.updatedAt')}
          />
        ),
        meta: { label: t('print.admin.columns.updatedAt'), fitWidth: 130 },
        cell: ({ row }) =>
          new Intl.DateTimeFormat(i18n.language, {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
          }).format(new Date(row.original.updatedAt)),
      },
    ],
    [t, i18n.language, titleOf],
  );

  return (
    <SettingsModulePage
      title={t('print.admin.title')}
      description={t('print.admin.templatesDescription')}
      primaryAction={{
        label: t('print.admin.upload.open'),
        icon: UploadIcon,
        onClick: () => setUploading(true),
      }}
    >
      <SettingsError
        error={templates.error}
        retry={() => void templates.refetch()}
      />
      <DataTable
        tableId='print.templates'
        columns={columns}
        data={templates.data ?? []}
        loading={templates.isPending}
        getRowId={(row) => row.id}
        onRowClick={(row) => void navigate(encodeURIComponent(row.original.id))}
        emptyState={
          <EmptyState
            icon={PrinterIcon}
            tone='rose'
            title={t('print.admin.empty.title')}
            description={t('print.admin.empty.description')}
          />
        }
      />
      <UploadDialog
        open={uploading}
        onClose={() => setUploading(false)}
        onDone={(saved) => void navigate(encodeURIComponent(saved.id))}
      />
      <Outlet />
    </SettingsModulePage>
  );
}
