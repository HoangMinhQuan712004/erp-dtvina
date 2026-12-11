import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, type ReactElement } from 'react';

import { renderTermsText } from '../accounting/invoices/terms-text.js';
import type { CatalogDraft } from './form-model.js';

/**
 * Beside the Đầu thư and Điều khoản forms: what the person is typing as it will read (docs/design/lam-lai-chung-tu.md,
 * 4.3). Both read the draft, so the page changes with every key and nothing is saved to see it.
 */

const JUSTIFY: Readonly<Record<string, string>> = {
  left: 'flex-start',
  center: 'center',
  right: 'flex-end',
};

/** A header or footer picture or HTML, as the print puts it at the top or the bottom of the page. */
function LetterPart({
  source,
  image,
  align,
  width,
  height,
  html,
  css,
  label,
}: {
  readonly source: string;
  readonly image: string;
  readonly align: string;
  readonly width: string;
  readonly height: string;
  readonly html: string;
  readonly css: string;
  readonly label: string;
}): ReactElement | null {
  const sizeOf = (text: string): number | undefined => {
    const value = Number(text);
    return Number.isFinite(value) && value > 0 ? value : undefined;
  };
  if (source === 'image') {
    if (!image) return null;
    return (
      <div
        className='flex'
        style={{ justifyContent: JUSTIFY[align] ?? 'flex-start' }}
      >
        <img
          src={image}
          alt={label}
          // The author's size in pixels, never wider than the sheet drawn here.
          style={{ width: sizeOf(width), height: sizeOf(height) }}
          className='max-w-full object-contain'
        />
      </div>
    );
  }
  if (!html.trim()) return null;
  // The HTML is the author's own markup: no scripts run in the frame and it cannot reach the page around it.
  return (
    <iframe
      title={label}
      sandbox=''
      srcDoc={`<style>body{margin:0;font:12px sans-serif}${css}</style>${html}`}
      className='h-24 w-full border-0 bg-transparent'
    />
  );
}

/** A sheet of paper drawn small, the header at its top and the footer at its foot. */
export function LetterHeadPreview({
  draft,
}: {
  readonly draft: CatalogDraft;
}): ReactElement {
  const { t } = useTranslation();
  const v = draft.values;
  return (
    <section
      data-slot='letter-head-preview'
      aria-label={t('catalogForm.preview.letterHead')}
      className='grid gap-2'
    >
      <h3 className='text-sm font-semibold'>
        {t('catalogForm.preview.letterHead')}
      </h3>
      <div
        className='relative mx-auto flex w-full max-w-72 flex-col gap-3 overflow-hidden rounded-md border bg-card p-3 shadow-sm'
        style={{ aspectRatio: '210 / 297' }}
      >
        <LetterPart
          source={v.source ?? 'image'}
          image={v.image ?? ''}
          align={v.align ?? 'left'}
          width={v.imageWidth ?? ''}
          height={v.imageHeight ?? ''}
          html={v.content ?? ''}
          css={v.customCss ?? ''}
          label={t('catalogForm.preview.header')}
        />
        <div className='grid flex-1 content-start gap-1.5' aria-hidden>
          <div className='h-1.5 w-2/3 rounded-sm bg-muted' />
          <div className='h-1.5 w-full rounded-sm bg-muted' />
          <div className='h-1.5 w-5/6 rounded-sm bg-muted' />
          <div className='h-1.5 w-full rounded-sm bg-muted' />
          <div className='h-1.5 w-1/2 rounded-sm bg-muted' />
        </div>
        <LetterPart
          source={v.footerSource ?? 'image'}
          image={v.footerImage ?? ''}
          align={v.footerAlign ?? 'left'}
          width={v.footerImageWidth ?? ''}
          height={v.footerImageHeight ?? ''}
          html={v.footer ?? ''}
          css=''
          label={t('catalogForm.preview.footer')}
        />
      </div>
      <p className='text-xs text-muted-foreground'>
        {t('catalogForm.preview.letterHeadNote')}
      </p>
    </section>
  );
}

/** The values an invoice's header holds, as an example: a name the text uses that is not here stays as written. */
const SAMPLE: Readonly<Record<string, string>> = {
  customerName: 'Công ty TNHH ABC',
  supplierName: 'Công ty CP XYZ',
  postingDate: '12/12/2026',
  dueDate: '11/01/2027',
  grandTotal: '55.000.000',
  currency: 'VND',
  number: 'HDB-2026-00001',
};

/** The terms with their `{{ place }}` filled from an example invoice, and the places no example fills named. */
export function TermsPreview({
  draft,
}: {
  readonly draft: CatalogDraft;
}): ReactElement | null {
  const { t } = useTranslation();
  const text = draft.values.terms ?? '';
  const shown = useMemo(() => renderTermsText(text, SAMPLE), [text]);
  const unknown = useMemo(
    () =>
      [
        ...new Set(
          [...shown.matchAll(/\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/gu)].map(
            (match) => match[1] ?? '',
          ),
        ),
      ].filter(Boolean),
    [shown],
  );
  if (!text.trim()) return null;
  return (
    <section
      data-slot='terms-preview'
      aria-label={t('catalogForm.preview.terms')}
      className='grid gap-2'
    >
      <h3 className='text-sm font-semibold'>
        {t('catalogForm.preview.terms')}
      </h3>
      <p className='rounded-md border bg-card p-3 text-sm break-words whitespace-pre-wrap'>
        {shown}
      </p>
      <p className='text-xs text-muted-foreground'>
        {unknown.length
          ? t('catalogForm.preview.termsUnknown', {
              names: unknown.join(', '),
            })
          : t('catalogForm.preview.termsNote')}
      </p>
    </section>
  );
}
