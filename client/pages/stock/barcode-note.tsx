import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, Lightbulb } from 'lucide-react';
import type { ReactElement } from 'react';

import type { CatalogRefs } from '#components/document-list';

import type { CatalogDraft } from '../catalogs/form-model.js';

/**
 * Under an item's barcodes (mock ma-vach.html, "Lốc 4 lon chưa có mã vạch"): the units the item has a conversion for that no
 * barcode stands for yet. The stock unit counts too, so the line asks for a code for every unit the item is counted in.
 */
export function BarcodeNote({
  draft,
  refs,
}: {
  readonly draft: CatalogDraft;
  readonly refs?: CatalogRefs;
}): ReactElement | null {
  const { t } = useTranslation();
  const withCode = new Set(
    (draft.lines.barcodes ?? []).flatMap((row) =>
      row.values.barcode && row.values.uom ? [row.values.uom] : [],
    ),
  );
  const missing = [
    ...(draft.values.uom ? [draft.values.uom] : []),
    ...(draft.lines.uoms ?? []).flatMap((row) =>
      row.values.uom ? [row.values.uom] : [],
    ),
  ].filter(
    (uom, index, all) => all.indexOf(uom) === index && !withCode.has(uom),
  );
  // Nothing to say before the first code: the empty table already asks for one.
  if (!withCode.size || !missing.length) return null;
  const names = missing.map(
    (uom) => refs?.uom?.[uom]?.name ?? t('k57.barcodes.thisUnit'),
  );
  return (
    <div
      data-slot='barcode-note'
      className='flex items-start gap-3 rounded-lg border border-primary/15 bg-primary/8 px-3 py-2.5 text-13'
    >
      <Lightbulb aria-hidden className='mt-0.5 size-4 shrink-0 text-primary' />
      <p>
        <span className='font-medium'>
          {t('k57.barcodes.missingTitle', { units: names.join(', ') })}
        </span>{' '}
        {t('k57.barcodes.missingText', { count: missing.length })}
      </p>
    </div>
  );
}

/**
 * Above the barcodes when a save was refused (mock ma-vach.html, "Chưa lưu được: 2 mã vạch sai"): how many rows are wrong and
 * which ones to correct. The cells carry their own messages; this is the sentence that says where to look first.
 */
export function BarcodeProblems({
  problems,
}: {
  readonly problems?: Readonly<Record<string, string>>;
}): ReactElement | null {
  const { t } = useTranslation();
  const rows = [
    ...new Set(
      Object.keys(problems ?? {}).flatMap((path) => {
        const at = /^lines\.barcodes\.(\d+)\./.exec(path);
        return at ? [Number(at[1]) + 1] : [];
      }),
    ),
  ].sort((a, b) => a - b);
  if (!rows.length) return null;
  return (
    <div
      role='alert'
      data-slot='barcode-problems'
      className='flex items-start gap-3 rounded-lg border border-destructive/25 bg-destructive/8 px-3 py-2.5 text-13'
    >
      <CircleAlert aria-hidden className='mt-0.5 size-4 shrink-0 text-destructive' />
      <p>
        <span className='font-medium'>
          {t('k57.barcodes.failedTitle', { count: rows.length })}
        </span>{' '}
        {t('k57.barcodes.failedText', { lines: rows.join(', ') })}
      </p>
    </div>
  );
}
