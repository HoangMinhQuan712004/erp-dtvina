import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { MessageSquareQuote, Tags } from 'lucide-react';

import { QUOTATION_KEY, RFQ_KEY } from './model.js';

const viewOf = (key: string) =>
  ({
    resource: { type: 'composite', id: `doc.${key}` },
    action: 'view',
  }) as const;

/**
 * "Hỏi và so sánh giá": Yêu cầu báo giá and Báo giá nhà cung cấp, one menu item with two tabs
 * (docs/design/mua-hang-ui.md). Both close with that switch (features/manifest.ts). So sánh báo giá is a page of a request.
 */
export const RFQ_ROUTE: AppClientRouteDefinition = {
  name: 'purchasingRfqs',
  path: 'rfqs',
  auth: 'required',
  authz: viewOf(RFQ_KEY),
  navigation: {
    title: 'purchasingQuotes.rfq.title',
    icon: MessageSquareQuote,
  },
  breadcrumb: { title: 'purchasingQuotes.rfq.title' },
  componentLoader: () =>
    import('./list-page.js').then((page) => ({ default: page.RfqListPage })),
  children: [
    {
      name: 'purchasingRfqsNew',
      path: 'new',
      presentation: { kind: 'drawer', title: 'purchasingQuotes.rfq.new' },
      componentLoader: () =>
        import('./create.js').then((page) => ({
          default: page.RfqCreatePage,
        })),
    },
    {
      name: 'purchasingRfqsRecord',
      path: ':id',
      presentation: { kind: 'drawer', title: 'purchasingQuotes.rfq.title' },
      componentLoader: () =>
        import('./rfq-record.js').then((page) => ({
          default: page.RfqRecordPage,
        })),
    },
    {
      name: 'purchasingRfqComparison',
      path: ':id/comparison',
      presentation: { kind: 'child-page' },
      auth: 'required',
      authz: viewOf(QUOTATION_KEY),
      breadcrumb: { title: 'purchasingQuotes.compare.title' },
      componentLoader: () => import('./comparison.js'),
    },
  ],
};

export const QUOTATION_ROUTE: AppClientRouteDefinition = {
  name: 'purchasingQuotations',
  path: 'quotations',
  auth: 'required',
  authz: viewOf(QUOTATION_KEY),
  navigation: {
    title: 'purchasingQuotes.quotation.title',
    icon: Tags,
  },
  breadcrumb: { title: 'purchasingQuotes.quotation.title' },
  componentLoader: () =>
    import('./list-page.js').then((page) => ({
      default: page.QuotationListPage,
    })),
  children: [
    {
      name: 'purchasingQuotationsNew',
      path: 'new',
      presentation: { kind: 'drawer', title: 'purchasingQuotes.quotation.new' },
      componentLoader: () =>
        import('./create.js').then((page) => ({
          default: page.QuotationCreatePage,
        })),
    },
    {
      name: 'purchasingQuotationsRecord',
      path: ':id',
      presentation: {
        kind: 'drawer',
        title: 'purchasingQuotes.quotation.title',
      },
      componentLoader: () =>
        import('./record-drawer.js').then((page) => ({
          default: page.QuotationRecordPage,
        })),
    },
  ],
};
