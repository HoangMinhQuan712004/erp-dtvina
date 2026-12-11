import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useQuery } from '@tanstack/react-query';
import { SearchIcon } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { Loading } from '#components/loading';
import { PrintDialog } from '#components/print/print-dialog';
import type { PrintTarget, PrintTemplate } from '#components/print/model';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Input } from '#components/ui/input';

import { recordSubtitle, type Row } from './record-subtitle.js';

/** The records of a type, a few at a time, by search (`GET /api/documents/:type/records`): the person picks the one to try on. */
function RecordPicker({
  type,
  onPick,
}: {
  readonly type: string;
  readonly onPick: (row: Row) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const [q, setQ] = useState('');
  const rows = useQuery({
    queryKey: ['print-preview-records', type, q],
    queryFn: async ({ signal }) =>
      (
        await api.request<{ data: { items: Row[] } }>({
          path: `documents/${encodeURIComponent(type)}/records`,
          query: { limit: 12, sort: '-createdAt', ...(q ? { q } : {}) },
          signal,
        })
      ).data.items,
  });
  return (
    <div className='flex min-h-0 flex-col gap-3'>
      <div className='relative'>
        <SearchIcon
          className='text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2'
          aria-hidden
        />
        <Input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder={t('print.admin.preview.search')}
          aria-label={t('print.admin.preview.search')}
          className='pl-9'
        />
      </div>
      {rows.isPending ? <Loading /> : null}
      {rows.data?.length === 0 ? (
        <p className='text-muted-foreground text-sm'>
          {t('print.admin.preview.none')}
        </p>
      ) : null}
      <ul className='divide-border border-border flex max-h-72 flex-col divide-y overflow-auto rounded-md border'>
        {(rows.data ?? []).map((row) => (
          <li key={row.id}>
            <button
              type='button'
              className='hover:bg-muted flex min-h-11 w-full items-center px-3 text-left text-sm'
              onClick={() => onPick(row)}
            >
              <span className='grid min-w-0'>
                <span className='font-medium tabular-nums'>
                  {row.number ?? row.name ?? row.id}
                </span>
                {recordSubtitle(row) ? (
                  <span className='text-muted-foreground break-words text-xs'>
                    {recordSubtitle(row)}
                  </span>
                ) : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * "Xem trước": the template tried on a real record the manager picks (a document) or on the report's default period. It
 * is the same print screen the people use, with the template fixed and the print counted as a preview.
 */
export function TemplatePreview({
  template,
  onClose,
}: {
  readonly template: PrintTemplate;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [record, setRecord] = useState<Row>();
  if (template.targetKind === 'report') {
    const target: PrintTarget = {
      kind: 'report',
      report: template.targetKey as Extract<
        PrintTarget,
        { kind: 'report' }
      >['report'],
      ...((template.targetKey === 'tt99.b03' ||
        template.targetKey === 'tt133.b03') &&
      template.whenValue
        ? { method: template.whenValue as 'indirect' | 'direct' }
        : {}),
      filters: {},
      fileName: template.targetKey,
      title: template.name,
    };
    return (
      <PrintDialog
        open
        onOpenChange={(open) => !open && onClose()}
        target={target}
        title={template.name}
        fixedTemplate={template.id}
        preview
      />
    );
  }
  if (record)
    return (
      <PrintDialog
        open
        onOpenChange={(open) => !open && onClose()}
        target={{
          kind: 'document',
          type: template.targetKey,
          ids: [record.id],
          fileName: String(record.number ?? record.id),
        }}
        title={String(record.number ?? record.id)}
        fixedTemplate={template.id}
        preview
      />
    );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{t('print.admin.preview.title')}</DialogTitle>
          <DialogDescription>
            {t('print.admin.preview.description', { name: template.name })}
          </DialogDescription>
        </DialogHeader>
        <RecordPicker type={template.targetKey} onPick={setRecord} />
      </DialogContent>
    </Dialog>
  );
}
