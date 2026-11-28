import { useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback } from 'react';
import { useNavigate, useResolvedPath } from 'react-router';

import { usePageSearch } from '#hooks/use-page-search';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import {
  VOUCHER_ROUTES,
  isLinkedVoucher,
  type LinkedVoucherType,
} from './model.js';

/**
 * Where a report line's voucher opens. A voucher type with a screen (an invoice, a journal entry) opens as a drawer
 * over the report: a child route of the report page, so closing it returns to the report with its filters (they are on
 * the URL) and the scroll place. A type with no screen yet (a payment entry) is only a number. A person who may not
 * view that type is told so on the spot, not shown an empty drawer (docs/design/accounting-ui.md, "Quyền").
 */

export interface VoucherRef {
  readonly voucherType: string;
  readonly voucherNo: string;
}

export type VoucherAccess = 'open' | 'denied' | 'none';

export interface VoucherOpener {
  readonly access: (ref: VoucherRef) => VoucherAccess;
  /** The drawer's address, present only when the voucher can open. */
  readonly hrefOf: (ref: VoucherRef) => string | undefined;
  /** Opens the drawer, or says why it cannot. */
  readonly open: (ref: VoucherRef) => void;
  /** The voucher type in words, "Hoá đơn bán". */
  readonly typeName: (type: string) => string;
}

export function useVoucherOpener(): VoucherOpener {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toaster = useToaster();
  const base = useResolvedPath('.').pathname.replace(/\/$/u, '');
  const search = usePageSearch();
  const sales = useDocumentCan('salesInvoice', 'view');
  const purchase = useDocumentCan('purchaseInvoice', 'view');
  const journal = useDocumentCan('journalEntry', 'view');
  const salesOk = sales.can || sales.isPending;
  const purchaseOk = purchase.can || purchase.isPending;
  const journalOk = journal.can || journal.isPending;
  const access = useCallback(
    (ref: VoucherRef): VoucherAccess => {
      if (!isLinkedVoucher(ref.voucherType)) return 'none';
      // While the answer is still coming the link stays: the drawer settles it with the server's own answer.
      const may: Record<LinkedVoucherType, boolean> = {
        salesInvoice: salesOk,
        purchaseInvoice: purchaseOk,
        journalEntry: journalOk,
      };
      return may[ref.voucherType] ? 'open' : 'denied';
    },
    [salesOk, purchaseOk, journalOk],
  );
  const hrefOf = useCallback(
    (ref: VoucherRef): string | undefined =>
      access(ref) === 'open' && isLinkedVoucher(ref.voucherType)
        ? `${base}/${VOUCHER_ROUTES[ref.voucherType]}/${encodeURIComponent(ref.voucherNo)}${search}`
        : undefined,
    [access, base, search],
  );
  const open = useCallback(
    (ref: VoucherRef) => {
      const state = access(ref);
      if (state === 'denied')
        toaster.show({
          type: 'error',
          title: t('accountingReports.voucher.denied'),
        });
      const href = hrefOf(ref);
      if (href) void navigate(href);
    },
    [access, hrefOf, navigate, t, toaster],
  );
  const typeName = useCallback(
    (type: string) =>
      t(`accountingReports.voucherTypes.${type}`, { defaultValue: type }),
    [t],
  );
  return { access, hrefOf, open, typeName };
}
