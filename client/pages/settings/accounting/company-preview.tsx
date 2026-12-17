import { useTranslation } from '@nocobase/i18n/client';
import { Info } from 'lucide-react';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';

import { useFeatureOff } from '#lib/features';

import { asText, type useAccountingForm } from './use-form.js';

type Form = ReturnType<typeof useAccountingForm>;

/**
 * The value typed last is marked, so the person sees which words answer the box they are typing in. Only that one value,
 * and only for a moment: after `COOL_MS` without typing the mark fades (a transition), so a sheet edited in eight boxes
 * is not yellow all over. The paper is always white, so the mark is a pale yellow of its own, not a theme colour.
 */
const MARK = 'rounded-xs px-0.5 -mx-0.5 transition-colors duration-700';
const marked = (hot: boolean): string =>
  `${MARK} ${hot ? 'bg-yellow-100' : 'bg-transparent'}`;
const COOL_MS = 1500;
const WATCHED = [
  'companyName',
  'taxId',
  'address',
  'phoneNo',
  'email',
  'website',
] as const;

/** The field typed in last, or `undefined` once `COOL_MS` has passed without a keystroke. */
function useLastTyped(values: readonly string[]): string | undefined {
  const [last, setLast] = useState<string>();
  const [seen, setSeen] = useState(values);
  // A value that differs from the one drawn before is a keystroke (or a reset): noted while rendering, as React advises.
  const moved = values.findIndex((value, index) => value !== seen[index]);
  if (moved >= 0) {
    setSeen(values);
    setLast(WATCHED[moved]);
  }
  useEffect(() => {
    if (last === undefined) return undefined;
    const timer = window.setTimeout(() => setLast(undefined), COOL_MS);
    return () => window.clearTimeout(timer);
  }, [last, seen]);
  return last;
}

/** One "Label: value" of the paper; a field with no value has no line. */
function Part({
  label,
  value,
  hot,
}: {
  readonly label: string;
  readonly value: string;
  readonly hot: boolean;
}): ReactElement | null {
  if (!value) return null;
  return (
    <span>
      {label}: <span className={marked(hot)}>{value}</span>
    </span>
  );
}

/**
 * What the typed values look like at the top of a printed page (cai-dat-5-man-v2/01-cong-ty-*.png): a small sheet of
 * paper in the serif face of a print, the logo on the left, the name in capitals with the tax code, the address and the
 * contacts beside it, a rule, then the title of a sample sales invoice and the dashed place of its item table. It is
 * redrawn at every keystroke from the form's draft, and the words being edited are marked. A line with no value is not
 * drawn, so nothing on the sheet looks like a box to type in. Without the tax code or the address one sentence under the
 * sheet says the header then prints the name only.
 */
export function CompanyPreview({
  form,
  footer,
}: {
  readonly form: Form;
  /** Under the sheet, inside the same card, after a rule: which letter head the documents print with. */
  readonly footer?: ReactNode;
}): ReactElement {
  const { t, i18n } = useTranslation();
  // The sample sheet is a sales invoice; with Bán hàng off, a goods receipt.
  const noSales = useFeatureOff('sales');
  const text = (name: string): string => asText(form.value(name)).trim();
  const logo = text('companyLogo');
  const name = text('companyName');
  const taxId = text('taxId');
  const address = text('address');
  const phone = text('phoneNo');
  const email = text('email');
  const website = text('website');
  const [today] = useState(() => new Date());
  const date = today.toLocaleDateString(i18n.language, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const missing = taxId === '' || address === '';
  const last = useLastTyped([name, taxId, address, phone, email, website]);
  return (
    <aside
      data-slot='company-preview'
      aria-label={t('soatLam.company.previewTitle')}
      className='flex min-w-0 flex-col rounded-xl border bg-card'
    >
      <h2 className='px-4 pt-3.5 text-13 font-semibold text-muted-foreground'>
        {t('soatLam.company.previewTitle')}
      </h2>
      <div className='p-3.5'>
        <div
          data-slot='company-paper'
          className='rounded-md border bg-white p-4 pb-3 font-serif text-12 leading-[1.45] text-black shadow-xs'
        >
          <div className='flex items-start gap-3'>
            {logo ? (
              <img
                src={logo}
                alt={t('soatLam.company.previewLogo')}
                // As on the print (server/print/letter-head.ts: at most 18 mm high, 50 mm wide): kept in proportion, no
                // ground, no frame, and never marked.
                className='max-h-11 max-w-30 shrink-0 object-contain'
              />
            ) : null}
            <div className='min-w-0 break-words'>
              {name ? (
                <b className='block text-13 uppercase'>
                  <span className={marked(last === 'companyName')}>{name}</span>
                </b>
              ) : (
                <b className='block font-sans text-13 font-normal text-neutral-500'>
                  {t('soatLam.company.previewName')}
                </b>
              )}
              <Part
                label={t('soatLam.company.paperTaxId')}
                value={taxId}
                hot={last === 'taxId'}
              />
              {taxId ? <br /> : null}
              <Part
                label={t('soatLam.company.paperAddress')}
                value={address}
                hot={last === 'address'}
              />
              {address ? <br /> : null}
              <Part
                label={t('soatLam.company.paperPhone')}
                value={phone}
                hot={last === 'phoneNo'}
              />
              {phone && email ? <span className='inline-block w-2' /> : null}
              <Part
                label={t('soatLam.company.paperEmail')}
                value={email}
                hot={last === 'email'}
              />
              {phone || email ? <br /> : null}
              <Part
                label={t('soatLam.company.paperWebsite')}
                value={website}
                hot={last === 'website'}
              />
            </div>
          </div>
          <div className='mt-2.5 mb-2 border-t-[1.5px] border-black' />
          <h3 className='text-center font-serif text-13 font-bold'>
            {t(
              noSales
                ? 'soatLam.company.paperTitleStock'
                : 'soatLam.company.paperTitle',
            )}
          </h3>
          <p className='text-center text-12 text-neutral-600'>
            {t(
              noSales
                ? 'soatLam.company.paperNumberStock'
                : 'soatLam.company.paperNumber',
              { year: today.getFullYear(), date },
            )}
          </p>
          <div className='mt-2 grid h-11 place-items-center rounded-sm border border-dashed border-neutral-300 font-sans text-12 text-neutral-500'>
            {t('soatLam.company.paperTable')}
          </div>
        </div>
      </div>
      {missing ? (
        <p className='flex items-start gap-1.5 px-3.5 pb-3 text-13 text-muted-foreground'>
          <Info aria-hidden className='mt-0.5 size-3.5 shrink-0' />
          {t(
            taxId === '' && address === ''
              ? 'soatLam.company.previewMissing'
              : taxId === ''
                ? 'soatLam.company.previewMissingTaxId'
                : 'soatLam.company.previewMissingAddress',
          )}
        </p>
      ) : null}
      {footer}
    </aside>
  );
}
