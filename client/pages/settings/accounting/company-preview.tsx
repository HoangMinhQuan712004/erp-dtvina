import { useTranslation } from '@nocobase/i18n/client';
import { Building2, Globe, Mail, MapPin, Phone } from 'lucide-react';
import type { ComponentType, ReactElement, ReactNode } from 'react';

import { asText, type useAccountingForm } from './use-form.js';

type Form = ReturnType<typeof useAccountingForm>;

/** A value that is being edited. */
const MARKED = 'rounded-sm bg-(--status-warning-background) px-0.5';

/** One line of the header; a field with no value has no line (an empty box would look like something to type in). */
function Line({
  icon: Icon,
  value,
  label,
  changed = false,
}: {
  readonly icon: ComponentType<{ readonly className?: string }>;
  /** The field is being edited: its text is marked, so the person sees which line answers the box they are typing in. */
  readonly changed?: boolean;
  readonly value: string;
  readonly label: string;
}): ReactElement | null {
  if (!value) return null;
  return (
    <li className='flex min-w-0 items-start gap-2' aria-label={label}>
      <Icon className='mt-0.5 size-3.5 shrink-0 text-muted-foreground' />
      <span
        className={`min-w-0 break-words text-foreground ${changed ? MARKED : ''}`}
      >
        {value}
      </span>
    </li>
  );
}

/**
 * What the typed values look like at the top of a printed page (docs/design/soat-phien-truoc-lam.md, Công ty): the
 * logo, the name, the tax code, the address and the contacts, redrawn at every keystroke from the form's draft. An empty
 * field shows as a dashed box in its place, so the person sees what a print would be missing.
 */
export function CompanyPreview({
  form,
  footer,
}: {
  readonly form: Form;
  /** Under the page, inside the same box: which letter head the documents print with. */
  readonly footer?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const text = (name: string): string => asText(form.value(name)).trim();
  const logo = text('companyLogo');
  const name = text('companyName');
  const taxId = text('taxId');
  const hasContact = ['address', 'phoneNo', 'email', 'website'].some(
    (field) => text(field) !== '',
  );
  return (
    <aside
      data-slot='company-preview'
      aria-label={t('soatLam.company.previewTitle')}
      className='flex min-w-0 flex-col gap-2'
    >
      <h2 className='text-12 font-medium text-muted-foreground'>
        {t('soatLam.company.previewTitle')}
      </h2>
      <div className='flex flex-col gap-3 rounded-lg border bg-card p-4 text-13 shadow-xs'>
        <div className='flex items-start gap-3'>
          {logo ? (
            <img
              src={logo}
              alt={t('soatLam.company.previewLogo')}
              className='h-14 max-w-28 shrink-0 object-contain'
            />
          ) : (
            <span
              aria-label={t('soatLam.company.previewLogo')}
              className='grid size-14 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground'
            >
              <Building2 aria-hidden className='size-6' />
            </span>
          )}
          <div className='flex min-w-0 flex-col gap-1'>
            {name ? (
              <p
                className={`w-fit text-16 font-bold break-words uppercase ${form.changed('companyName') ? MARKED : ''}`}
              >
                {name}
              </p>
            ) : (
              <p className='w-fit text-14 text-muted-foreground'>
                {t('soatLam.company.previewName')}
              </p>
            )}
            <p className='text-12 text-muted-foreground'>
              {t('soatLam.company.previewTaxId')}:{' '}
              {taxId ? (
                <span
                  className={`font-medium text-foreground ${form.changed('taxId') ? MARKED : ''}`}
                >
                  {taxId}
                </span>
              ) : (
                <span>{t('soatLam.company.previewNone')}</span>
              )}
            </p>
          </div>
        </div>
        {hasContact ? (
          <ul className='flex flex-col gap-1.5 border-t pt-3 text-12'>
            <Line
              icon={MapPin}
              label={t('soatLam.company.previewAddress')}
              value={text('address')}
              changed={form.changed('address')}
            />
            <Line
              icon={Phone}
              label={t('soatLam.company.previewPhone')}
              value={text('phoneNo')}
              changed={form.changed('phoneNo')}
            />
            <Line
              icon={Mail}
              label={t('soatLam.company.previewEmail')}
              value={text('email')}
              changed={form.changed('email')}
            />
            <Line
              icon={Globe}
              label={t('soatLam.company.previewWebsite')}
              value={text('website')}
              changed={form.changed('website')}
            />
          </ul>
        ) : (
          <p className='border-t pt-3 text-12 text-muted-foreground'>
            {t('soatLam.company.previewEmpty')}
          </p>
        )}
      </div>
      {footer}
    </aside>
  );
}
