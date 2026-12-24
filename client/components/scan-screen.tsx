import { useTranslation } from '@nocobase/i18n/client';
import { Minus, Plus, X } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { unitsOf } from '#components/scan-attach';
import { ScanCamera } from '#components/scan-camera';
import { useSuggestions, type Suggestion } from '#components/scan-suggestions';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '#components/ui/dialog';
import { Input } from '#components/ui/input';
import { useListData } from '#hooks/use-list-data';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import type { LineDraft } from '../pages/catalogs/form-model.js';
import { useCatalogRows } from '../pages/stock/catalog-rows.js';
import type { ScanFields } from './scan-input.js';

/**
 * The scan screen of a phone (mau-quet-ma): the camera stays open, what was just read is a card with its quantity, the lines
 * read before it below, and one button closes. No code is read while the quantity is being typed.
 */
export function ScanScreen({
  title,
  rows,
  fields,
  last,
  aim,
  message,
  onCode,
  onQty,
  onClose,
  warehouse,
  onUnit,
  missing,
  searchSource,
  onPick,
}: {
  /** The warehouse the scans go into: the card says what it holds (else what all warehouses hold). */
  readonly warehouse?: string;
  /** Changes the unit of a line; absent where the lines are in the stock unit only. */
  readonly onUnit?: (key: string, uom: string, factor: number) => void;
  /** The last code named nothing: offer to type the name instead. */
  readonly missing: boolean;
  readonly searchSource: string;
  readonly onPick: (one: Suggestion) => void;
  readonly title: string;
  readonly rows: readonly LineDraft[];
  readonly fields: ScanFields;
  /** The key of the line the last code reached. */
  readonly last: string | undefined;
  readonly aim: 'ok' | 'error' | undefined;
  readonly message: ReactNode;
  readonly onCode: (code: string) => void;
  readonly onQty: (key: string, value: string) => void;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const items = useCatalogRows('item');
  const uoms = useCatalogRows('uom');
  const [typingQty, setTypingQty] = useState(false);
  const [typed, setTyped] = useState('');
  const filled = rows.filter((row) => row.values[fields.item]);
  const current = filled.find((row) => row.key === last);
  const nameOf = (row: LineDraft): string =>
    items.name(row.values[fields.item]) || (row.values.itemName ?? '');
  const unitOf = (row: LineDraft): string =>
    uoms.name(row.values[fields.uom] || row.values[fields.stockUom ?? '']);
  const qtyOf = (row: LineDraft): number =>
    Number(row.values[fields.qty] ?? '') || 0;
  const [finding, setFinding] = useState(false);
  const [name, setName] = useState('');
  const found = useSuggestions(searchSource, finding ? name : '');
  const itemId = current?.values[fields.item] ?? '';
  const held = useListData<{
    data: { balances: readonly { warehouse: string; qty: number }[] };
  }>(`stock/items/${encodeURIComponent(itemId)}/panel`, {
    active: itemId !== '',
    scopes: ['stock/panel'],
  }).data?.data;
  const record = useListData<{ data: Record<string, unknown> }>(
    `documents/item/records/${encodeURIComponent(itemId)}`,
    { active: itemId !== '' && Boolean(onUnit) },
  ).data?.data;
  const units = onUnit && record ? unitsOf(record) : [];
  const onHand = held?.balances
    .filter((row) => !warehouse || row.warehouse === warehouse)
    .reduce((sum, row) => sum + row.qty, 0);
  const factorOf = (uom: string): number => {
    const lines = (record?.lines ?? {}) as {
      uoms?: readonly Record<string, unknown>[];
    };
    for (const line of lines.uoms ?? []) {
      const values = (line.values ?? line) as Record<string, unknown>;
      const id =
        typeof values.uom === 'object' && values.uom
          ? (values.uom as { id?: string }).id
          : values.uom;
      if (id === uom) return Number(values.conversionFactor) || 1;
    }
    return 1;
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent
        showCloseButton={false}
        data-slot='scan-screen'
        className='flex h-dvh max-h-dvh w-screen max-w-md flex-col gap-0 rounded-none p-0'
      >
        <div className='flex items-center justify-between gap-2 border-b px-4 py-2'>
          <DialogTitle>{title}</DialogTitle>
          <Button
            type='button'
            variant='ghost'
            size='icon'
            className='size-11'
            aria-label={t('stockShort.scan.close')}
            onClick={onClose}
          >
            <X aria-hidden />
          </Button>
        </div>
        <DialogDescription className='sr-only'>
          {t('k57.camera.hint')}
        </DialogDescription>
        <div className='flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4'>
          <ScanCamera
            inline
            continuous
            aim={aim}
            onCode={(code) => {
              if (!typingQty) onCode(code);
            }}
          />
          <Input
            className='h-11 shrink-0 text-base'
            value={typed}
            autoComplete='off'
            enterKeyHint='done'
            aria-label={t('k57.scan.label')}
            placeholder={t('shortForms.frame.scanHint')}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              const code = typed.trim();
              if (!code) return;
              setTyped('');
              onCode(code);
            }}
          />
          {message}
          {missing && !finding ? (
            <Button
              type='button'
              variant='outline'
              className='min-h-11 shrink-0'
              data-action='scan-find-by-name'
              onClick={() => setFinding(true)}
            >
              {t('stockShort.scan.findItem')}
            </Button>
          ) : null}
          {finding ? (
            <div className='grid shrink-0 gap-2'>
              <Input
                autoFocus
                className='h-11 text-base'
                value={name}
                placeholder={t('stockShort.scan.findItem')}
                aria-label={t('stockShort.scan.findItem')}
                onChange={(event) => setName(event.target.value)}
              />
              {found.length ? (
                <ul className='divide-y rounded-lg border'>
                  {found.map((one) => (
                    <li key={one.key}>
                      <button
                        type='button'
                        className='flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left text-sm hover:bg-muted'
                        onClick={() => {
                          setFinding(false);
                          setName('');
                          onPick(one);
                        }}
                      >
                        <span className='font-medium'>{one.name}</span>
                        <span className='text-muted-foreground'>
                          {one.batchNo ?? one.code}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          {current ? (
            <div className='grid gap-2 rounded-xl border p-3'>
              <div className='flex items-baseline justify-between gap-3'>
                <b>{nameOf(current)}</b>
                {onHand === undefined ? null : (
                  <span className='text-sm whitespace-nowrap text-muted-foreground tabular-nums'>
                    {t('stockShort.scan.onHand', {
                      qty: Math.round(onHand * 1000) / 1000,
                      unit: uoms.name(
                        current.values[fields.stockUom ?? fields.uom] ?? '',
                      ),
                    })}
                  </span>
                )}
              </div>
              <div className='flex items-center gap-2'>
                <Button
                  type='button'
                  variant='outline'
                  size='icon'
                  className='size-11'
                  aria-label={t('stockShort.scan.less')}
                  onClick={() =>
                    onQty(current.key, String(Math.max(0, qtyOf(current) - 1)))
                  }
                >
                  <Minus aria-hidden />
                </Button>
                <Input
                  className='h-11 w-24 text-center text-xl font-semibold tabular-nums'
                  inputMode='decimal'
                  aria-label={t('stockShort.scan.qty')}
                  value={current.values[fields.qty] ?? ''}
                  onFocus={(event) => {
                    setTypingQty(true);
                    event.currentTarget.select();
                  }}
                  onBlur={() => setTypingQty(false)}
                  onChange={(event) =>
                    onQty(current.key, event.target.value.replace(',', '.'))
                  }
                />
                <Button
                  type='button'
                  variant='outline'
                  size='icon'
                  className='size-11'
                  aria-label={t('stockShort.scan.moreOne')}
                  onClick={() => onQty(current.key, String(qtyOf(current) + 1))}
                >
                  <Plus aria-hidden />
                </Button>
                {units.length > 1 && onUnit ? (
                  <Select
                    items={units.map((one) => ({
                      value: one,
                      label: uoms.name(one),
                    }))}
                    value={current.values[fields.uom] || units[0]}
                    onValueChange={(value) => {
                      const unit = String(value);
                      onUnit(current.key, unit, factorOf(unit));
                    }}
                  >
                    <SelectTrigger
                      aria-label={t('catalogs.fields.uom')}
                      className='min-w-0 text-base data-[size=default]:h-11'
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className='w-max min-w-(--anchor-width)'>
                      {units.map((one) => (
                        <SelectItem
                          key={one}
                          value={one}
                          className='pointer-coarse:min-h-11'
                        >
                          {uoms.name(one)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <span className='text-muted-foreground'>
                    {unitOf(current)}
                  </span>
                )}
              </div>
            </div>
          ) : null}
          <ul className='divide-y text-sm'>
            {[...filled]
              .reverse()
              .filter((row) => row.key !== last)
              .map((row) => (
                <li key={row.key} className='flex justify-between gap-3 py-3'>
                  <span>{nameOf(row)}</span>
                  <b className='whitespace-nowrap tabular-nums'>
                    {row.values[fields.qty]} {unitOf(row)}
                  </b>
                </li>
              ))}
          </ul>
        </div>
        <div className='border-t p-3'>
          <Button type='button' className='h-12 w-full' onClick={onClose}>
            {t('stockShort.scan.done', { count: filled.length })}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
