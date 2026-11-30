import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, type ReactElement } from 'react';

import {
  DocumentListPage,
  type DocumentRecord,
} from '#components/document-list';

import { BankStatusBadge } from './status.js';

/** `/accounting/bank-transactions`: where the list lives; a row opens its drawer over it. */
export const BANK_TRANSACTIONS_PATH = '/accounting/bank-transactions';

const COLUMNS = [
  'number',
  'date',
  'bankTransactionStatus',
  'bankAccount',
  'description',
  'deposit',
  'withdrawal',
  'unallocatedAmount',
  'createdAt',
] as const;
const COMMON = ['bankTransactionStatus', 'bankAccount', 'date'] as const;

const cells = {
  bankTransactionStatus: (record: DocumentRecord): ReactElement => (
    <BankStatusBadge
      status={
        typeof record.bankTransactionStatus === 'string'
          ? record.bankTransactionStatus
          : 'pending'
      }
      size='sm'
    />
  ),
};

/**
 * "Giao dịch ngân hàng": ERPNext's list view of the Bank Transaction doctype, every transaction of every bank account whatever its
 * state (the reconciliation tool shows the ones still to match). A row opens the transaction's drawer, the same the tool opens; the
 * transactions are made by a statement import, so the list has no add button.
 */
export function BankTransactionListPage(): ReactElement {
  const { t } = useTranslation();
  const recordHref = useCallback(
    (record: DocumentRecord) =>
      `${BANK_TRANSACTIONS_PATH}/${encodeURIComponent(record.id)}`,
    [],
  );
  return (
    <DocumentListPage
      type='bankTransaction'
      columns={COLUMNS}
      recordHref={recordHref}
      cellOf={cells}
      listToolbar={{
        savedViews: true,
        common: COMMON,
        quickTabs: {
          label: t('listToolbar.tabsLabel'),
          tabs: [
            { value: 'all', label: t('listToolbar.tabs.all') },
            ...(['pending', 'unreconciled', 'reconciled'] as const).map(
              (value) => ({
                value,
                label: t(
                  `accounting.bankTransaction.options.bankTransactionStatus.${value}`,
                ),
                conditions: [
                  {
                    field: 'bankTransactionStatus',
                    op: 'in' as const,
                    value: [value],
                  },
                ],
              }),
            ),
          ],
        },
      }}
    />
  );
}
