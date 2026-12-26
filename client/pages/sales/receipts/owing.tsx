import { useTranslation } from '@nocobase/i18n/client';
import { Search } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { OwedParties } from '#components/document-form/owed-parties';

import { ChoiceField } from '../../catalogs/inputs.js';

import { PAYMENT_ENTRY } from './model.js';

/** A customer and currency of `GET /sales/receivables?view=customer`: what is read of it here. */
interface Owing {
  readonly customer: string;
  readonly name: string;
  readonly currency: string;
  readonly own: {
    readonly overdue: number;
    readonly thisWeek: number;
    readonly debt: number;
    /** `debt` less the returns not paid back and the money held: what Công nợ phải thu says they owe. */
    readonly total: number;
    /** Below zero: what the customer is owed for returns. */
    readonly returns: number;
  };
  readonly note: { readonly days?: number } | null;
}

interface Answer {
  readonly customers: readonly Owing[];
  readonly total: number;
}

/** Who owes (or is owed for returns), shown while no customer is chosen; a click chooses. */
export function OwingCustomers({
  refund,
  companyCurrency,
  onChoose,
  framed = false,
  everyone = false,
}: {
  readonly refund: boolean;
  readonly companyCurrency: string;
  readonly onChoose: (customer: string) => void;
  readonly framed?: boolean;
  /** Also those who owe nothing on invoices. */
  readonly everyone?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <OwedParties<Owing>
      key={`${String(refund)}-${String(everyone)}`}
      framed={framed}
      path={
        everyone
          ? 'sales/receivables?view=customer'
          : `sales/receivables?view=customer&owing=${refund ? 'refund' : 'debt'}`
      }
      report='sales.reports'
      scopes={[`documents/${PAYMENT_ENTRY}`, 'documents/salesInvoice']}
      tableId={refund ? 'sales.receipts.refundable' : 'sales.receipts.owing'}
      companyCurrency={companyCurrency}
      onlyDebt={refund}
      rowsOf={(data: Answer) => data.customers}
      totalOf={(data: Answer) => data.total}
      rowOf={(row) => ({
        id: row.customer,
        name: row.name,
        currency: row.currency,
        overdue: row.own.overdue,
        thisWeek: row.own.thisWeek,
        debt: refund ? -row.own.returns : row.own.total,
        days: row.note?.days,
      })}
      words={{
        party: t('salesCollect.customer'),
        overdue: t('salesCollect.overdue'),
        thisWeek: t('salesCollect.thisWeek'),
        debt: t(
          refund
            ? 'salesCollect.columns.refundLeft'
            : 'salesCollect.owing.total',
        ),
        action: t(refund ? 'salesCollect.refund' : 'salesCollect.pay'),
        actionOf: (name) =>
          t(
            refund
              ? 'salesCollect.owing.refundTo'
              : 'salesCollect.owing.collectFrom',
            { name },
          ),
        longestLate: (count) => t('salesCollect.owing.longestLate', { count }),
        tableLabel: t('salesCollect.owing.label'),
        choose: t('salesCollect.chooseCustomer'),
        nobody: t(
          refund
            ? 'salesCollect.owing.nobodyRefund'
            : 'salesCollect.owing.nobody',
        ),
        loadFailed: t('salesCollect.loadFailed'),
      }}
      onChoose={(row) => onChoose(row.customer)}
    />
  );
}

/** The short payment before a customer is chosen (mb-moi-luc-moi-mo): the search, which list, and who owes. */
export function OwingSearch({
  picker,
  refund,
  companyCurrency,
  onChoose,
}: {
  /** Searching is picking: it is also the way to be paid ahead by a customer who owes nothing. */
  readonly picker: ReactNode;
  readonly refund: boolean;
  readonly companyCurrency: string;
  readonly onChoose: (customer: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [list, setList] = useState('owing');
  return (
    <div data-short-owed className='@container/doc grid min-w-0 gap-4'>
      <div className='flex flex-wrap gap-3'>
        <div
          data-doc-field='customer'
          data-short-search
          className='relative min-w-0 flex-1 basis-64'
        >
          <Search aria-hidden />
          {picker}
        </div>
        <div className='w-full @min-[40rem]/doc:w-64'>
          <ChoiceField
            id='pay-owing-list'
            label={t('salesShort.owingFilter')}
            value={list}
            clearable={false}
            options={[
              { value: 'owing', label: t('salesShort.owingOnly') },
              { value: 'all', label: t('salesShort.allCustomers') },
            ]}
            onChange={setList}
          />
        </div>
      </div>
      <OwingCustomers
        framed
        refund={refund}
        everyone={list === 'all'}
        companyCurrency={companyCurrency}
        onChoose={onChoose}
      />
    </div>
  );
}
