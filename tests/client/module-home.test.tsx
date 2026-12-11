// "Cần chú ý" of the module overviews (docs/design/accounting-ui.md, "Làm lại 4", "Trang chủ phân hệ"): the figures come
// from `GET /api/accounting/homeSummary`, each a link to the list on the tab that holds exactly those records; a figure the
// server leaves out has no row, and a page the viewer may not open has no link.
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import { ModuleAttention } from '../../client/pages/catalogs/module-home.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const LOAD = { timeout: 10_000 };
const page = (
  name: string,
  path: string,
  extra: Partial<AppClientRegisteredRoute> = {},
): AppClientRegisteredRoute => ({
  id: `test:${name}`,
  name,
  path,
  auth: 'required',
  authz: 'skip',
  packageName: packageMetadata.name,
  source: 'application',
  componentLoader: async () => ({ default: () => null }),
  ...extra,
});
const routes = [
  page('accounting', '/accounting', {
    children: [
      page('salesInvoices', '/accounting/sales-invoices'),
      // No payment page the viewer may open: its figure is not drawn.
    ],
  }),
];
const summary = (data: unknown) =>
  answerApi((call) =>
    call.path === 'accounting/homeSummary' ? { data } : undefined,
  );

async function render(ui: React.ReactElement, data: unknown) {
  await renderWithApp(
    <RouteTreeProvider routes={routes}>{ui}</RouteTreeProvider>,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: summary(data),
    },
  );
}

describe('module home "Needs attention"', () => {
  it('links each figure to the list on its tab, and draws only the figures the server sent and the viewer can open', async () => {
    await render(<ModuleAttention module='accounting' />, {
      overdueSales: { count: 3, capped: false },
      draftSales: { count: 1200, capped: true },
      // Sent, but the payments list is not in the viewer's routes.
      unallocatedPayments: { count: 4, capped: false },
      draftVouchers: { count: 0, capped: false },
    });
    const region = await screen.findByRole('region', {}, LOAD);
    const overdue = within(region).getByRole('link', {
      name: /Overdue sales invoices/u,
    });
    expect(overdue).toHaveAttribute(
      'href',
      '/accounting/sales-invoices?tab=overdue',
    );
    expect(overdue).toHaveTextContent('3');
    // A capped count says so.
    expect(
      within(region).getByRole('link', { name: /Draft sales invoices/u }),
    ).toHaveTextContent('1,200+');
    expect(
      within(region).queryByText(/unallocated amount/u),
    ).not.toBeInTheDocument();
    // A figure of zero needs nobody's attention.
    expect(
      within(region).queryByText(/Draft journal/u),
    ).not.toBeInTheDocument();
  });

  it('draws no block when the server sent no figure', async () => {
    await render(<ModuleAttention module='sales' />, {});
    await screen.findByText('', {}, { timeout: 100 }).catch(() => undefined);
    expect(
      document.querySelector('[data-slot="module-home-attention"]'),
    ).toBeNull();
  });

  it('draws nothing at all, not even a loading block, for a module with no figure', async () => {
    await render(<ModuleAttention module='stock' />, {});
    expect(
      document.querySelector('[data-slot="module-home-attention"]'),
    ).toBeNull();
  });

  it('says there is nothing to do when every figure is zero', async () => {
    await render(<ModuleAttention module='accounting' />, {
      overdueSales: { count: 0, capped: false },
    });
    expect(
      await screen.findByText(enUS.catalogList.home.attentionNone, {}, LOAD),
    ).toBeInTheDocument();
  });
});
