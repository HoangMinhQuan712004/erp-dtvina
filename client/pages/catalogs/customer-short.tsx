import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CreditCard } from 'lucide-react';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';

import { AmountInput } from '#components/amount-input';
import { FormField } from '#components/overlay';

import { useMoneyUnit } from '../../hooks/use-money-unit.js';
import { formatAmount, type CatalogDraft } from './form-model.js';
import { LIMITS, onlyLimit } from './customer-limit.js';
import { Card } from './item-short.js';
import { fieldId } from './noun.js';
import {
  PartyShortForm,
  type PartyShortFormProps,
  type PartyShortSpec,
} from './party-short.js';

/** The customer form of a project of short forms (storage/ui-workflow/qt-bo-o/mau-khach-hang). */
const CUSTOMER: PartyShortSpec = {
  owner: 'customer',
  kindField: 'customerType',
  groupField: 'customerGroup',
  detailsField: 'customerDetails',
  // Project edition: dtvina, the territory over the address.
  contact: ['contactName', 'phone', 'email', 'territory', 'address'],
  taxMatchesPath: 'sales/customers/taxMatches',
  // Two lines where the form is one column (a tablet, a phone), so "Liên hệ" stays on the screen.
  notesClass: '[&_textarea]:min-h-16! lg:[&_textarea]:min-h-56!',
  reminderClass: 'text-(--status-warning)',
};

export function CustomerShortForm(props: PartyShortFormProps): ReactElement {
  const card = onlyLimit(props.description);
  return (
    <PartyShortForm
      {...props}
      spec={CUSTOMER}
      placedLines={card ? [LIMITS] : []}
      extraCard={
        card ? (
          <CreditCardBox
            draft={props.draft}
            onChange={props.onChange}
            error={props.problems?.[`lines.${LIMITS}.0.creditLimit`]}
            idPrefix={props.idPrefix}
          />
        ) : null
      }
    />
  );
}

interface CreditProps {
  readonly draft: CatalogDraft;
  readonly onChange: (draft: CatalogDraft) => void;
  readonly error: ReactNode;
  readonly idPrefix: string;
}

/** The credit limit as one box, writing the single row of `creditLimits`; the blank box says what the server would hold. */
export function CreditInput({
  draft,
  onChange,
  error,
  idPrefix,
}: CreditProps): ReactElement {
  const { t, i18n } = useTranslation();
  const unit = useMoneyUnit();
  const row = draft.lines[LIMITS]?.[0];
  const value = row?.values.creditLimit ?? '';
  const inherited = useInheritedLimit(draft.values.customerGroup ?? '');
  const id = fieldId(idPrefix, 'creditLimit');
  const set = (next: string): void =>
    onChange({
      ...draft,
      lines: {
        ...draft.lines,
        // Emptied, the row goes: the customer then has the group's or the company's limit again.
        [LIMITS]: next
          ? [{ key: row?.key ?? 'limit', values: { creditLimit: next } }]
          : [],
      },
    });
  return (
    <div className='relative min-w-0'>
      <AmountInput
        id={id}
        aria-invalid={Boolean(error) || undefined}
        autoComplete='off'
        className='pr-14 tabular-nums pointer-coarse:h-11'
        // A stored zero is no limit, the same as nothing typed.
        value={value !== '' && Number(value) === 0 ? '' : value}
        placeholder={
          inherited === undefined
            ? ''
            : inherited === null
              ? t('sales.customerShort.noLimit')
              : formatAmount(String(inherited), i18n.language)
        }
        onValue={(next) => set(String(next))}
      />
      <span className='pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground'>
        {unit}
      </span>
    </div>
  );
}

function CreditCardBox(props: CreditProps): ReactElement {
  const { t } = useTranslation();
  return (
    <Card icon={CreditCard} title={t('catalogs.lines.creditLimits')}>
      <FormField
        id={fieldId(props.idPrefix, 'creditLimit')}
        label={t('catalogs.fields.creditLimit')}
        error={props.error}
        markOptional={false}
      >
        <CreditInput {...props} />
      </FormField>
    </Card>
  );
}

/** What the server would hold the customer to with nothing typed: the group's limit, else the company's; `null`: none. */
function useInheritedLimit(group: string): number | null | undefined {
  const api = useApiClient();
  const [found, setFound] = useState<{ group: string; limit: number | null }>();
  useEffect(() => {
    let live = true;
    void api
      .request<{ data: { limit: number | null } }>({
        path: 'sales/customers/creditDefault',
        query: group ? { group } : {},
      })
      .then(({ data }) => {
        if (live) setFound({ group, limit: data.limit });
      })
      // Without the answer the box simply says nothing.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, group]);
  return found?.group === group ? found.limit : undefined;
}
