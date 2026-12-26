import { useTranslation } from '@nocobase/i18n/client';
import { Search } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { OwedParties } from '#components/document-form/owed-parties';

import { ChoiceField } from '../../catalogs/inputs.js';

import { PAYMENT_ENTRY } from './model.js';

/** A supplier and currency of `GET /purchasing/payables`: what is read of it here. */
export interface OwedRow {
  readonly supplier: string;
  readonly name: string;
  readonly currency: string;
  readonly overdue: number;
  readonly thisWeek: number;
  readonly debt: number;
  /** Returns not paid back and money paid ahead, netted off `debt` in the list. */
  readonly prepaid?: number;
  readonly note: { readonly kind: string; readonly days?: number } | null;
}

interface Owed {
  readonly rows: readonly OwedRow[];
  readonly total: number;
}

/** Who is owed, shown while no supplier is chosen; a click chooses. */
export function OwedSuppliers({
  companyCurrency,
  onChoose,
  framed = false,
  everyone = false,
}: {
  readonly companyCurrency: string;
  readonly onChoose: (row: OwedRow) => void;
  readonly framed?: boolean;
  /** Also those nothing is owed to on invoices. */
  readonly everyone?: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  return (
    <OwedParties<OwedRow>
      key={String(everyone)}
      framed={framed}
      path={
        everyone
          ? 'purchasing/payables?view=supplier'
          : 'purchasing/payables?view=supplier&owing=true'
      }
      report='purchasing.reports'
      scopes={[`documents/${PAYMENT_ENTRY}`, 'documents/purchaseInvoice']}
      tableId='purchasing.pay.owed'
      companyCurrency={companyCurrency}
      rowsOf={(data: Owed) => data.rows}
      totalOf={(data: Owed) => data.total}
      rowOf={(row) => ({
        id: row.supplier,
        name: row.name,
        currency: row.currency,
        overdue: row.overdue,
        thisWeek: row.thisWeek,
        debt: row.debt - (row.prepaid ?? 0),
        days: row.note?.days,
      })}
      words={{
        party: t('purchasingPay.supplier'),
        overdue: t('purchasingPay.overdue'),
        thisWeek: t('purchasingPay.thisWeek'),
        debt: framed
          ? t('shortForms.pay.totalOwed')
          : t('purchasingPay.totalDebt'),
        action: t('purchasingPay.pay'),
        actionOf: (name) => t('purchasingPay.payTo', { name }),
        longestLate: (count) => t('purchasingPay.longestLate', { count }),
        tableLabel: t('purchasingPay.owedSuppliers'),
        choose: t('purchasingPay.chooseSupplier'),
        nobody: t('purchasingPay.owesNobody'),
        loadFailed: t('purchasingPay.loadFailed'),
      }}
      onChoose={onChoose}
    />
  );
}

/** The short payment before a supplier is chosen (mb-moi-luc-moi-mo): the search, which list, and who is owed. */
export function OwedSearch({
  picker,
  companyCurrency,
  onChoose,
}: {
  /** Searching is picking: it is also the way to pay ahead a supplier nothing is owed to. */
  readonly picker: ReactNode;
  readonly companyCurrency: string;
  readonly onChoose: (row: OwedRow) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [list, setList] = useState('owing');
  return (
    <div data-short-owed className='@container/doc grid min-w-0 gap-4 p-1'>
      <div className='flex flex-wrap gap-3'>
        <div
          data-doc-field='supplier'
          data-short-search
          className='relative min-w-0 flex-1 basis-64'
        >
          <Search aria-hidden />
          {picker}
        </div>
        <div className='w-full @min-[40rem]/doc:w-64'>
          <ChoiceField
            id='pay-owed-list'
            label={t('shortForms.pay.filter')}
            value={list}
            clearable={false}
            options={[
              { value: 'owing', label: t('shortForms.pay.owingOnly') },
              { value: 'all', label: t('shortForms.pay.allSuppliers') },
            ]}
            onChange={setList}
          />
        </div>
      </div>
      <OwedSuppliers
        framed
        everyone={list === 'all'}
        companyCurrency={companyCurrency}
        onChoose={onChoose}
      />
    </div>
  );
}
