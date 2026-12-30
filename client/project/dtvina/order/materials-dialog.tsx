import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardList } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { DocLines, type DocLineColumn } from '#components/document-form';
import {
  FormDialog,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Checkbox } from '#components/ui/checkbox';
import { buildListPath, useListData } from '#hooks/use-list-data';
import type { CreateMenuDialogProps } from '#lib/create-menu';

import { formatAmount } from '../../../pages/catalogs/form-model.js';
import { PaperLine } from './awaited.js';
import {
  partPath,
  REQUEST_PATH,
  type MaterialNeed,
  type OrderMaterials,
} from './model.js';
import { useRequest } from './use-request.js';

const COLUMNS = ['need', 'onHand', 'held', 'coming', 'missing'] as const;

/**
 * "Đề xuất mua nguyên liệu" of a sales order, in the place of the core's box, which said neither what it would ask for nor why.
 * Every line the workshop still makes is ticked; under each material, who holds what is in the warehouse.
 */
export default function OrderMaterialsDialog({
  orderId,
  onClose,
}: CreateMenuDialogProps): ReactElement {
  const { t, i18n } = useTranslation();
  const request = useRequest(`dtv/orders/${encodeURIComponent(orderId)}`);
  /** The lines taken out; at first none is. */
  const [out, setOut] = useState<ReadonlySet<string>>(new Set());
  const base = `dtv/orders/${encodeURIComponent(orderId)}/materials`;
  const all = useListData<{ data: OrderMaterials }>(base);
  const lines = all.data?.data.lines ?? [];
  const chosen = lines
    .filter((line) => !out.has(line.lineId))
    .map((line) => line.lineId);
  const part = useListData<{ data: OrderMaterials }>(
    buildListPath(base, { lines: chosen.join(',') }),
    { active: out.size > 0 && chosen.length > 0, keepPreviousData: true },
  );
  const shown = out.size ? part : all;
  const materials = chosen.length ? (shown.data?.data.materials ?? []) : [];
  const before = chosen.length ? (shown.data?.data.requests ?? []) : [];
  const toBuy = materials.filter((row) => row.missing > 0);
  const waits = materials.filter((row) => row.missing <= 0 && row.unserved > 0);
  const failed = all.error !== undefined || part.error !== undefined;
  const words = (key: string, values?: Record<string, unknown>): string =>
    t(`dtvOrder.materials.${key}`, values);
  const figure = (value: number): string =>
    formatAmount(String(value), i18n.language);
  const columns: readonly DocLineColumn[] = [
    { key: 'item', header: words('item'), role: 'name' },
    ...COLUMNS.map((key) => ({
      key,
      header: words(key),
      role: 'quantity' as const,
      width: '92px',
    })),
  ];
  const holdersOf = (row: MaterialNeed): ReactElement | null =>
    row.holders.length ? (
      <small className='block text-13 font-normal text-muted-foreground'>
        {words('heldBy')}{' '}
        {row.holders.slice(0, 3).map((holder, index) => {
          const text = `${holder.number ?? words(holder.type)} (${figure(holder.qty)})`;
          const to = partPath(holder);
          return (
            <span key={holder.id ?? index}>
              {index ? ', ' : ''}
              {to ? (
                <Link to={to} className='text-primary hover:underline'>
                  {text}
                </Link>
              ) : (
                text
              )}
            </span>
          );
        })}
        {row.holders.length > 3
          ? ` ${words('heldMore', { count: row.holders.length - 3 })}`
          : ''}
      </small>
    ) : null;
  return (
    <FormDialog
      open
      onClose={onClose}
      size='lg'
      busy={request.busy}
      header={
        <OverlayHeader
          lead={<TileLead icon={ClipboardList} tone='amber' />}
          title={t('dtvOrder.menu.rawMaterial')}
        />
      }
      footer={
        <OverlayFooter
          cleanText={
            materials.length
              ? words(
                  toBuy.length ? 'count' : waits.length ? 'waits' : 'enough',
                  { count: toBuy.length || waits.length },
                )
              : ''
          }
          primary={{
            label: words('make'),
            disabled: !toBuy.length || request.busy,
            busy: request.busy,
            onClick: () =>
              void request
                .ask({ kind: 'materials', lines: chosen })
                .then((done) => {
                  if (done) onClose();
                }),
          }}
        />
      }
    >
      <div className='grid gap-4'>
        {failed ? (
          <p role='alert' className='text-sm text-destructive'>
            {words('failed')}
          </p>
        ) : null}
        {all.data && !lines.length ? (
          <p className='text-sm text-muted-foreground'>{words('empty')}</p>
        ) : null}
        {lines.length ? (
          <fieldset className='grid gap-1'>
            <legend className='mb-1 text-13 font-semibold'>
              {words('lines')}
            </legend>
            {lines.map((line) => (
              <label
                key={line.lineId}
                className='flex min-h-9 items-center gap-3 text-sm pointer-coarse:min-h-11'
              >
                <Checkbox
                  checked={!out.has(line.lineId)}
                  onCheckedChange={(on) => {
                    const left = new Set(out);
                    if (on) left.delete(line.lineId);
                    else left.add(line.lineId);
                    setOut(left);
                  }}
                />
                <span className='min-w-0 break-words'>
                  {words('line', {
                    item: line.itemName,
                    qty: figure(line.qty),
                    uom: line.uom.toLocaleLowerCase(),
                  })}
                </span>
              </label>
            ))}
          </fieldset>
        ) : null}
        {before.length ? (
          <p
            role='status'
            className='rounded-lg border border-(--status-warning)/30 bg-(--status-warning-background) px-3 py-2 text-13'
          >
            {words('before')}{' '}
            {before.map((request, index) => (
              <span key={request.id ?? index}>
                {index ? ', ' : ''}
                {request.id ? (
                  <Link
                    to={`${REQUEST_PATH}/${encodeURIComponent(request.id)}`}
                    className='font-semibold text-primary hover:underline'
                  >
                    {request.number}
                  </Link>
                ) : (
                  words('oneRequest')
                )}{' '}
                (
                {t(`dtvOrder.requestStates.${request.status}`, {
                  defaultValue: request.status,
                })}
                )
              </span>
            ))}
            . {words('beforeRest')}
          </p>
        ) : null}
        {materials.length ? (
          <>
            <p className='text-13 text-pretty text-muted-foreground'>
              {words('rule')}
            </p>
            <DocLines
              mode='view'
              tableId='dtvOrder.materials'
              rows={materials.map((row) => ({ ...row, id: row.itemId }))}
              columns={columns}
              rowLabel={(_row, index) => String(index + 1)}
              rowTitle={(row) => row.itemName}
              renderCell={(row, column) => {
                if (column.key === 'item')
                  return (
                    <span className='block min-w-0'>
                      <span className='block break-words'>
                        {row.itemName} ({row.uom.toLocaleLowerCase()})
                      </span>
                      {holdersOf(row)}
                      {row.unserved > 0 && row.papers.length ? (
                        <small className='block text-13 font-normal text-muted-foreground'>
                          {row.papers.map((paper, index) => (
                            <span key={paper.id ?? index}>
                              <PaperLine paper={paper} />{' '}
                            </span>
                          ))}
                        </small>
                      ) : null}
                    </span>
                  );
                const value = row[column.key as (typeof COLUMNS)[number]];
                return column.key === 'missing' ? (
                  value > 0 ? (
                    <b>{figure(value)}</b>
                  ) : row.unserved > 0 ? (
                    <span className='text-tone-amber-foreground'>
                      {words('onItsWay')}
                    </span>
                  ) : (
                    <span className='text-tone-green-foreground'>
                      {words('plenty')}
                    </span>
                  )
                ) : (
                  figure(value)
                );
              }}
            />
          </>
        ) : null}
      </div>
    </FormDialog>
  );
}
