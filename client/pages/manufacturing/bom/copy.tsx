/** "Chép từ định mức khác": its materials, loss and operations into the form; lines already typed are asked about. */
import { useTranslation } from '@nocobase/i18n/client';
import { Copy } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { DocDialog } from '#components/document-form';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { useListData } from '#hooks/use-list-data';

import {
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { newLineKey } from '../../purchasing/model.js';
import { useRecordReader, useSettled } from '../../purchasing/shared-hooks.js';
import { BOM_KEY } from './model.js';

type Row = Record<string, unknown>;

const LINE_FIELDS: Readonly<Record<string, readonly string[]>> = {
  items: [
    'itemId',
    'itemName',
    'qty',
    'uomId',
    'stockUomId',
    'conversionFactor',
    'sourceWarehouseId',
    'includeItemInManufacturing',
  ],
  operations: [
    'sequence',
    'previousSteps',
    'operationId',
    'workstationId',
    'timeInMins',
  ],
};

const linesOf = (rows: unknown, names: readonly string[]): LineDraft[] =>
  Array.isArray(rows)
    ? (rows as Row[]).map((row, index) => ({
        key: newLineKey(index),
        values: Object.fromEntries(
          names.flatMap((name) =>
            row[name] === null || row[name] === undefined
              ? []
              : [[name, textOf(row[name])]],
          ),
        ),
      }))
    : [];

export function CopyBomButton({
  draft,
  onChange,
}: {
  readonly draft: CatalogDraft;
  readonly onChange: (draft: CatalogDraft) => void;
}): ReactElement {
  const { t } = useTranslation();
  const text = (key: string): string => t(`manufacturingShort.bom.${key}`);
  const record = useRecordReader();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const q = useSettled(typed);
  const [picked, setPicked] = useState<string>();
  const [busy, setBusy] = useState(false);
  const list = useListData<{ data: { items: readonly Row[] } }>(
    `documents/${BOM_KEY}/records?limit=30&count=false${q ? `&q=${encodeURIComponent(q)}` : ''}`,
    { active: open },
  );
  const filled = (draft.lines.items ?? []).some((row) => row.values.itemId);

  const copy = async (): Promise<void> => {
    if (!picked) return;
    setBusy(true);
    const found = await record(BOM_KEY, picked);
    setBusy(false);
    if (!found) return;
    const lines = (found.lines ?? {}) as Row;
    const operations = linesOf(lines.operations, LINE_FIELDS.operations);
    onChange({
      ...draft,
      values: {
        ...draft.values,
        processLossPercentage: textOf(found.processLossPercentage),
        withOperations: String(operations.length > 0),
        routingId: textOf(found.routingId),
        ...(draft.values.itemId
          ? {}
          : {
              itemId: textOf(found.itemId),
              itemName: textOf(found.itemName),
              uomId: textOf(found.uomId),
              quantity: textOf(found.quantity),
            }),
      },
      lines: {
        ...draft.lines,
        items: linesOf(lines.items, LINE_FIELDS.items),
        operations,
      },
    });
    setOpen(false);
    setPicked(undefined);
  };

  return (
    <>
      <Button
        type='button'
        variant='outline'
        // px-3: the compact theme paints an outline button with px-2.5 blue, and one blue button per screen is enough.
        className='h-[38px] px-3 pointer-coarse:h-11'
        onClick={() => setOpen(true)}
      >
        <Copy data-icon='inline-start' />
        <span className='max-sm:sr-only'>{text('copy')}</span>
      </Button>
      {open ? (
        <DocDialog
          open
          size='md'
          title={text('copy')}
          note={filled ? text('copyReplace') : undefined}
          busy={busy}
          onClose={() => {
            setOpen(false);
            setPicked(undefined);
          }}
          primary={{
            label: text(filled ? 'copyConfirm' : 'copyPick'),
            disabled: !picked,
            onSelect: () => void copy(),
          }}
        >
          <Input
            autoFocus
            aria-label={text('copySearch')}
            placeholder={text('copySearch')}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <div
            role='radiogroup'
            aria-label={text('copy')}
            className='mt-3 grid max-h-72 gap-1 overflow-y-auto'
          >
            {(list.data?.data.items ?? []).map((row) => (
              <button
                key={String(row.id)}
                type='button'
                role='radio'
                aria-checked={picked === row.id}
                className='flex min-h-11 items-center gap-3 rounded-md border px-3 py-1.5 text-left text-sm hover:bg-muted aria-checked:border-primary aria-checked:bg-primary/5'
                onClick={() => setPicked(String(row.id))}
              >
                <b className='shrink-0 tabular-nums'>{textOf(row.number)}</b>
                <span className='min-w-0 flex-1 break-words'>
                  {textOf(row.itemName)}
                </span>
              </button>
            ))}
            {list.data && !list.data.data.items.length ? (
              <p className='py-3 text-sm text-muted-foreground'>
                {text('copyNone')}
              </p>
            ) : null}
          </div>
        </DocDialog>
      ) : null}
    </>
  );
}
