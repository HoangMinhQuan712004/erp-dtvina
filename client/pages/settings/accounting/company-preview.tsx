import { useTranslation } from '@nocobase/i18n/client';
import { Info } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { asText, type useAccountingForm } from './use-form.js';

type Form = ReturnType<typeof useAccountingForm>;

/** The words of a field that is being edited are marked, so the person sees which line answers the box they are typing in. */
const MARKED = 'rounded-xs bg-(--status-warning-background)';

/** One "Label: value" of the paper; a field with no value has no line. */
function Part({
  label,
  value,
  changed,
}: {
  readonly label: string;
  readonly value: string;
  readonly changed: boolean;
}): ReactElement | null {
  if (!value) return null;
  return (
    <span>
      {label}: <span className={changed ? MARKED : ''}>{value}</span>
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
                className={`size-11 shrink-0 object-contain ${form.changed('companyLogo') ? MARKED : ''}`}
              />
            ) : null}
            <div className='min-w-0 break-words'>
              {name ? (
                <b
                  className={`block text-13 uppercase ${form.changed('companyName') ? MARKED : ''}`}
                >
                  {name}
                </b>
              ) : (
                <b className='block font-sans text-13 font-normal text-neutral-500'>
                  {t('soatLam.company.previewName')}
                </b>
              )}
              <Part
                label={t('soatLam.company.paperTaxId')}
                value={taxId}
                changed={form.changed('taxId')}
              />
              {taxId ? <br /> : null}
              <Part
                label={t('soatLam.company.paperAddress')}
                value={address}
                changed={form.changed('address')}
              />
              {address ? <br /> : null}
              <Part
                label={t('soatLam.company.paperPhone')}
                value={phone}
                changed={form.changed('phoneNo')}
              />
              {phone && email ? <span>&nbsp;&nbsp;</span> : null}
              <Part
                label={t('soatLam.company.paperEmail')}
                value={email}
                changed={form.changed('email')}
              />
              {phone || email ? <br /> : null}
              <Part
                label={t('soatLam.company.paperWebsite')}
                value={website}
                changed={form.changed('website')}
              />
            </div>
          </div>
          <div className='mt-2.5 mb-2 border-t-[1.5px] border-black' />
          <h3 className='text-center font-serif text-13 font-bold'>
            {t('soatLam.company.paperTitle')}
          </h3>
          <p className='text-center text-12 text-neutral-600'>
            {t('soatLam.company.paperNumber', {
              year: today.getFullYear(),
              date,
            })}
          </p>
          <div className='mt-2 grid h-11 place-items-center rounded-sm border border-dashed border-neutral-300 font-sans text-12 text-neutral-500'>
            {t('soatLam.company.paperTable')}
          </div>
        </div>
      </div>
      {missing ? (
        <p className='flex items-start gap-1.5 px-3.5 pb-3 text-13 text-muted-foreground'>
          <Info aria-hidden className='mt-0.5 size-3.5 shrink-0' />
          {t('soatLam.company.previewMissing')}
        </p>
      ) : null}
      {footer}
    </aside>
  );
}
