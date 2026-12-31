/**
 * "Khai báo" of a customer's page in a project of short forms (mock `xem-khac`): four titled blocks of label-and-value
 * rows, edited in place. It writes the same draft as `CatalogFields`; a field or line table it has no row for is drawn
 * by `CatalogFields` under the blocks, so nothing a project switches on goes missing.
 */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

import { ShortFact, ShortFacts } from '#components/short-form';

import { LIMITS, onlyLimit } from './customer-limit.js';
import { CreditInput } from './customer-short.js';
import { CatalogFields } from './fields.js';
import { formFields } from './form-model.js';
import { fieldId } from './noun.js';
import type { PartyShortFormProps } from './party-short.js';

// Project edition: dtvina, the territory over the address.
const GENERAL = ['name', 'customerType', 'customerGroup', 'taxId', 'territory', 'address'];
const CONTACT = ['contactName', 'phone', 'email'];
const NOTES = 'customerDetails';

/** The row carries the label: the field's own is kept for screen readers only. */
const BARE =
  'min-w-0 [&_[data-slot=catalog-grid]>*]:col-span-full! [&_label]:sr-only';

export function CustomerDeclared(props: PartyShortFormProps): ReactElement {
  const { description, draft, onChange, problems, idPrefix } = props;
  const { t } = useTranslation();
  const byName = new Map(
    formFields(description).map((field) => [field.name, field]),
  );
  const common = {
    ...props,
    autoFocus: undefined,
    onChange: (next: typeof draft): void => onChange(next),
  };
  const card = onlyLimit(description);
  const rest = [...byName.keys()].filter(
    (name) =>
      ![...GENERAL, ...CONTACT, NOTES, 'code', 'idNumber'].includes(name),
  );
  if (byName.has('idNumber') && draft.values.customerType === 'individual')
    rest.unshift('idNumber');
  const lines = description.lines.filter(
    (line) => !(card && line.key === LIMITS),
  );
  const row = (name: string): ReactElement | null => {
    const field = byName.get(name);
    if (!field) return null;
    return (
      <ShortFact
        key={name}
        name={name}
        label={t(field.title)}
        htmlFor={fieldId(idPrefix, name)}
        required={field.required}
      >
        <div className={BARE}>
          <CatalogFields {...common} only={[name]} />
        </div>
      </ShortFact>
    );
  };
  const block = (title: string, children: ReactNode): ReactElement => (
    <section className='grid min-w-0 content-start gap-2'>
      <h3 className='text-15 font-bold'>{title}</h3>
      <ShortFacts>{children}</ShortFacts>
    </section>
  );
  return (
    // The rows' own colours, which the short form's frame would otherwise give: this is a tab, not a form.
    <div className='@container/item [--short-frame:var(--border)] [--short-hair:var(--table-column-line)] [&_[data-short-facts]]:block!'>
      <div data-slot='customer-declared' className='grid gap-4'>
        {/* Project edition: dtvina, one block under the other, each the whole width. */}
        <div className='grid min-w-0 items-start gap-y-5'>
          {block(t('shortForms.view.general'), GENERAL.map(row))}
          {block(t('muaForm.contact'), CONTACT.map(row))}
          {card
            ? block(
                t('shortForms.view.debtBlock'),
                <ShortFact
                  name='creditLimit'
                  label={t('catalogs.fields.creditLimit')}
                  htmlFor={fieldId(idPrefix, 'creditLimit')}
                  error={problems?.[`lines.${LIMITS}.0.creditLimit`]}
                >
                  <CreditInput
                    draft={draft}
                    onChange={onChange}
                    error={problems?.[`lines.${LIMITS}.0.creditLimit`]}
                    idPrefix={idPrefix}
                  />
                </ShortFact>,
              )
            : null}
          {byName.has(NOTES)
            ? block(t('shortForms.view.remarks'), row(NOTES))
            : null}
        </div>
        {rest.length ? <CatalogFields {...common} only={rest} /> : null}
        {lines.length ? (
          <CatalogFields
            {...common}
            linesOnly={lines.map((line) => line.key)}
          />
        ) : null}
      </div>
    </div>
  );
}
