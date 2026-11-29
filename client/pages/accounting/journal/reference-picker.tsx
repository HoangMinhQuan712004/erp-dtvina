import { useTranslation } from '@nocobase/i18n/client';
import { FileText } from 'lucide-react';
import type { ReactElement } from 'react';

import { CatalogPicker, type CatalogOption } from '#components/catalog-picker';

import { catalogModule } from '../../catalogs/modules.js';

/**
 * The "Chứng từ tham chiếu" cell of a journal entry line: the vouchers of the type beside it that this line may refer to
 * (`reference_name_query` of `journal_entry.js`, served by `GET accounting/journalEntries/referenceChoices`). It waits for what
 * ERPNext waits for: the type, and for an invoice or a journal entry the account of the line.
 */
export function ReferencePicker({
  id,
  label,
  type,
  account,
  party,
  costCenter,
  value,
  invalid,
  describedBy,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly type: string;
  readonly account: string;
  readonly party: string;
  readonly costCenter: string;
  readonly value: string;
  readonly invalid: boolean;
  readonly describedBy?: string;
  readonly onChange: (id: string, option?: CatalogOption) => void;
}): ReactElement {
  const { t } = useTranslation();
  const needsAccount =
    type === 'salesInvoice' ||
    type === 'purchaseInvoice' ||
    type === 'journalEntry';
  const waiting = !type || (needsAccount && !account);
  const query: Record<string, string> = { type };
  if (account) query.account = account;
  if (party) query.party = party;
  if (costCenter) query.costCenter = costCenter;
  return (
    <CatalogPicker
      // A new type or account is a new list.
      key={`${type}|${account}|${party}`}
      id={id}
      label={label}
      noun={t('accountingJournal.reference.noun')}
      source='accounting/journalEntries/referenceChoices'
      query={query}
      value={value || null}
      onChange={(next, option) => onChange(next ?? '', option)}
      icon={FileText}
      tone={catalogModule('accounting').tone}
      clearable
      disabled={waiting}
      emptyText={
        waiting
          ? t(
              type
                ? 'accountingJournal.reference.needAccount'
                : 'accountingJournal.reference.needType',
            )
          : undefined
      }
      invalid={invalid}
      describedBy={describedBy}
    />
  );
}
