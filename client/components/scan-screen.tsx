import { useTranslation } from '@nocobase/i18n/client';
import { Minus, Plus, X } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { ScanCamera } from '#components/scan-camera';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '#components/ui/dialog';
import { Input } from '#components/ui/input';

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
}: {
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
          {current ? (
            <div className='grid gap-2 rounded-xl border p-3'>
              <b>{nameOf(current)}</b>
              <div className='flex items-center gap-2'>
                <Button
                  type='button'
                  variant='outline'
                  size='icon'
                  className='size-11'
                  aria-label={t('stockShort.scan.less')}
                  onClick={() =>
                    onQty(
                      current.key,
                      String(Math.max(0, qtyOf(current) - 1)),
                    )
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
                  onClick={() =>
                    onQty(current.key, String(qtyOf(current) + 1))
                  }
                >
                  <Plus aria-hidden />
                </Button>
                <span className='text-muted-foreground'>{unitOf(current)}</span>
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
