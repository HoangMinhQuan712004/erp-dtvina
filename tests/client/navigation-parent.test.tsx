import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import {
  PageBreadcrumbProvider,
  usePageBreadcrumb,
} from '@nocobase/app-client';
import {
  TestI18nProvider,
  createTestI18nRuntime,
} from '@nocobase/i18n/testing';
import { fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Breadcrumbs } from '../../client/components/breadcrumbs.js';
import {
  RouteTreeProvider,
  useAncestorSearch,
} from '../../client/routing/route-context.js';
import { TABLE_URL_KEYS } from '../../client/hooks/use-table-url-state.js';
import { navigationDestination } from '../../client/routing/navigation-destination.js';
import { routeKey } from '../../client/routing/route-navigation.js';
import enUS from '../../client/locales/en-US.js';

const runtime = await createTestI18nRuntime({
  application: { namespace: 'test', resources: enUS },
  strict: false,
});
const page = (
  id: string,
  path: string,
  children: AppClientRegisteredRoute[] = [],
): AppClientRegisteredRoute => ({
  id,
  name: id,
  path,
  packageName: 'test',
  source: 'application',
  auth: 'required',
  authz: 'skip',
  children,
  componentLoader: async () => ({ default: () => null }),
});
const detail = page('detail', '/records/:id');
const parent = page('parent', '/orders');
const source = page('source', '/orders/completed');
const routes = [parent, source, detail];
const allowed = { denied: new Set<string>(), loading: false };

function Record() {
  usePageBreadcrumb([
    { label: 'Orders', to: '/orders' },
    {
      label: 'Completed',
      to: '/orders/completed?q=alpha&page=2&pageSize=20&sort=name&order=desc',
    },
    { label: 'A very long record name / 长记录名称' },
  ]);
  return null;
}
function trailView(access = allowed, caption?: string) {
  return (
    <TestI18nProvider runtime={runtime}>
      <MemoryRouter basename='/main' initialEntries={['/main/records/42']}>
        <RouteTreeProvider routes={routes} access={access}>
          <PageBreadcrumbProvider>
            <Breadcrumbs caption={caption} />
            <Record />
          </PageBreadcrumbProvider>
        </RouteTreeProvider>
      </MemoryRouter>
    </TestI18nProvider>
  );
}
function renderTrail(access = allowed) {
  return render(trailView(access));
}

describe('navigation destinations', () => {
  it.each([
    'https://example.com/orders',
    '//example.com/orders',
    '/\\example.com',
    '/orders/../orders',
    '/orders/%2e%2e/orders',
    '/orders/%ZZ',
    '/missing',
    '/main/orders',
    'orders',
    'javascript:alert(1)',
  ])('rejects %s', (to) => {
    expect(navigationDestination(to, routes, allowed)).toBeUndefined();
  });
  it('requires a page and access to all its ancestors, and fails closed during permission refresh', () => {
    const tree = [
      { ...parent, componentLoader: undefined, children: [source] },
    ];
    expect(navigationDestination('/orders', tree, allowed)).toBeUndefined();
    expect(
      navigationDestination('/orders/completed', tree, {
        ...allowed,
        denied: new Set([routeKey(parent)]),
      }),
    ).toBeUndefined();
    expect(
      navigationDestination('/orders/completed', tree, {
        ...allowed,
        loading: true,
      }),
    ).toBeUndefined();
  });
  it('preserves an encoded dynamic record and list query without adding the deployment base', () => {
    expect(
      navigationDestination('/records/a%2Fb?q=alpha&page=2', routes, allowed),
    ).toEqual({
      pathname: '/records/a%2Fb',
      search: '?q=alpha&page=2',
      hash: '',
    });
  });
});

describe('parent navigation', () => {
  it('uses the same source and state for the desktop breadcrumb and mobile parent link', () => {
    renderTrail();
    const desktop = screen.getByRole('link', { name: 'Completed' });
    const mobile = screen.getByRole('link', { name: 'Back to Completed' });
    expect(mobile).toHaveAttribute('href', desktop.getAttribute('href'));
    expect(mobile).toHaveAttribute(
      'href',
      '/main/orders/completed?q=alpha&page=2&pageSize=20&sort=name&order=desc',
    );
    expect(
      screen.getByText('A very long record name / 长记录名称'),
    ).toHaveAttribute('aria-current', 'page');
  });
  it('removes a denied parent name and falls back to the next declared accessible parent', () => {
    renderTrail({ ...allowed, denied: new Set([routeKey(source)]) });
    expect(screen.queryByText('Completed')).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Back to Orders' }),
    ).toHaveAttribute('href', '/main/orders');
  });
  it('keeps the current title but exposes no parents while permissions are pending', () => {
    renderTrail({ ...allowed, loading: true });
    expect(screen.queryByText('Orders')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /^Back to/u }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('A very long record name / 长记录名称'),
    ).toHaveAttribute('aria-current', 'page');
  });
  it('removes parent links immediately on recheck or revocation and restores them after access returns', () => {
    const view = renderTrail();
    expect(
      screen.getByRole('link', { name: 'Back to Completed' }),
    ).toBeInTheDocument();
    view.rerender(trailView({ ...allowed, loading: true }));
    expect(screen.queryByText('Completed')).not.toBeInTheDocument();
    view.rerender(
      trailView({
        ...allowed,
        denied: new Set([routeKey(parent), routeKey(source)]),
      }),
    );
    expect(
      screen.queryByRole('link', { name: /^Back to/u }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('A very long record name / 长记录名称'),
    ).toHaveAttribute('aria-current', 'page');
    view.rerender(trailView(allowed));
    expect(
      screen.getByRole('link', { name: 'Back to Completed' }),
    ).toBeInTheDocument();
  });
});

// Phone header (2026-11-22, .agents/rules/shell.md#phone-navigation): below 768px the current title wraps to two
// lines, and the module caption over it gives way while it does, so the header stays 48px. jsdom has no layout, so
// the title's line height and full text height are supplied.
describe('phone title', () => {
  const realStyle = window.getComputedStyle.bind(window);
  function lay(titleHeight: number) {
    vi.spyOn(window, 'getComputedStyle').mockImplementation(
      (element, pseudo) => {
        const style = realStyle(element, pseudo);
        return (element as HTMLElement).dataset?.slot === 'breadcrumb-page'
          ? new Proxy(style, {
              get: (target, key) =>
                key === 'lineHeight' ? '20px' : Reflect.get(target, key),
            })
          : style;
      },
    );
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(
      function (this: HTMLElement) {
        return this.dataset.slot === 'breadcrumb-page' ? titleHeight : 0;
      },
    );
  }
  afterEach(() => vi.restoreAllMocks());
  const caption = () =>
    document.querySelector('[data-slot="breadcrumb-caption"]');

  it('keeps the module caption over a title that fits one line', () => {
    lay(20);
    render(trailView(allowed, 'Sales'));
    expect(caption()).toHaveTextContent('Sales');
    expect(caption()).not.toHaveClass('hidden');
  });
  it('hides the caption while the title takes two lines, the title clamped there rather than cut on one', () => {
    lay(40);
    render(trailView(allowed, 'Sales'));
    expect(caption()).toHaveClass('hidden');
    const title = screen.getByText('A very long record name / 长记录名称');
    expect(title).toHaveClass('max-md:line-clamp-2', 'md:truncate');
    expect(title).toHaveAttribute(
      'title',
      'A very long record name / 长记录名称',
    );
  });
});

describe('ancestor return query', () => {
  const keys = [...TABLE_URL_KEYS, 'q'];
  function Probe() {
    return (
      <>
        <Link to='/orders/42?page=2&tab=notes'>Record</Link>
        <output>{useAncestorSearch('/orders/', keys) || '(empty)'}</output>
      </>
    );
  }
  const renderAt = (entry: string) =>
    render(
      <MemoryRouter initialEntries={[entry]}>
        <RouteTreeProvider routes={routes}>
          <Probe />
        </RouteTreeProvider>
      </MemoryRouter>,
    );
  it('takes only the list keys from the URL after a direct entry or reload', () => {
    renderAt('/orders/42/edit?q=a%20b&tab=notes&page=2&pageSize=20&sort=name');
    expect(screen.getByRole('status')).toHaveTextContent(
      '?q=a+b&page=2&pageSize=20&sort=name',
    );
  });
  it('is empty when the URL carries no list key', () => {
    renderAt('/orders/42?tab=notes');
    expect(screen.getByRole('status')).toHaveTextContent('(empty)');
  });
  it('prefers the query recorded when the list was visited', () => {
    renderAt('/orders?page=3');
    fireEvent.click(screen.getByRole('link', { name: 'Record' }));
    expect(screen.getByRole('status')).toHaveTextContent('?page=3');
  });
});

// docs/design/dieu-huong-phan-he.md: a business page's trail starts at its subsystem. A module's groups share its path,
// so a lookup by address finds a group instead of the home; the level must stay a link all the same.
describe('the subsystem level', () => {
  const invoices = {
    ...page('salesInvoices', '/sales/sales-invoices'),
    breadcrumb: { title: 'Invoices' },
  };
  const group = {
    ...page('salesDocuments', '/sales', [invoices]),
    componentLoader: undefined,
  };
  const tree = [page('sales', '/sales', [group])];
  it('leads the trail and links to the subsystem home', () => {
    render(
      <TestI18nProvider runtime={runtime}>
        <MemoryRouter initialEntries={['/sales/sales-invoices']}>
          <RouteTreeProvider routes={tree} access={allowed}>
            <PageBreadcrumbProvider>
              <Breadcrumbs />
            </PageBreadcrumbProvider>
          </RouteTreeProvider>
        </MemoryRouter>
      </TestI18nProvider>,
    );
    expect(
      screen
        .getAllByRole('link', { name: /Sales/u })
        .map((link) => link.getAttribute('href')),
    ).toContain('/sales');
  });
});
