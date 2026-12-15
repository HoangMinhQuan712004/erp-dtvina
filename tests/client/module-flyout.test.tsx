// docs/design/dieu-huong-phan-he.md, "Bảng con": the panel a rail cell opens, by mouse, touch and keyboard.
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import {
  createTestI18nRuntime,
  TestI18nProvider,
} from '@nocobase/i18n/testing';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TooltipProvider } from '#components/ui/tooltip';

import { FLYOUT_DELAY } from '../../client/hooks/use-module-flyout.js';
import { ModuleRail } from '../../client/layouts/components/module-rail.js';
import { aimsAt, packColumns } from '../../client/lib/module-flyout-model.js';
import {
  routeKey,
  type RouteNavigationItem,
} from '../../client/routing/route-navigation.js';

const runtime = await createTestI18nRuntime({ strict: false });

function item(
  name: string,
  children: RouteNavigationItem[] = [],
  page = true,
): RouteNavigationItem {
  const route: AppClientRegisteredRoute = {
    name,
    id: name,
    path: `/${name}`,
    auth: 'required',
    authz: 'skip',
    packageName: 'test',
    source: 'application',
    navigation: { title: name },
    ...(page ? { componentLoader: async () => ({ default: () => null }) } : {}),
  };
  return { route, children };
}

const invoices = item('Invoices');
const dunnings = item('Dunnings');
const aging = item('Aging');
const sales = item('Sales', [
  item('Documents', [invoices, dunnings], false),
  item('ReportsGroup', [aging], false),
]);
const payments = item('Payments');
const funds = item('Funds', [item('Vouchers', [payments], false)], false);
const home = item('Home');

function Location() {
  return <p data-testid='location'>{useLocation().pathname}</p>;
}

function renderRail(selectedKey = routeKey(home.route)): void {
  render(
    <TestI18nProvider runtime={runtime}>
      <MemoryRouter>
        <TooltipProvider>
          <ModuleRail rail={[home, sales, funds]} selectedKey={selectedKey} />
          <Location />
          <p>outside</p>
        </TooltipProvider>
      </MemoryRouter>
    </TestI18nProvider>,
  );
}

const cell = (name: string) =>
  within(screen.getByRole('navigation', { name: 'Modules' })).getByRole(
    'link',
    { name },
  );
const panel = (name: string) => screen.queryByRole('navigation', { name });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const hover = (element: Element) =>
  fireEvent.pointerMove(element, {
    pointerType: 'mouse',
    movementX: 1,
    movementY: 1,
  });
const leave = (element: Element) =>
  fireEvent.pointerOut(element, {
    pointerType: 'mouse',
    relatedTarget: document.body,
  });
const tap = (element: Element) => {
  fireEvent.pointerDown(element, { pointerType: 'touch' });
  fireEvent.click(element);
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('module flyout', () => {
  it('opens for a resting pointer and lists the groups', async () => {
    renderRail();
    hover(cell('Sales'));
    await wait(FLYOUT_DELAY.open - 10);
    expect(panel('Sales')).toBeNull();
    await wait(20);
    const open = panel('Sales')!;
    expect(
      within(open)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['moduleMap.openOverview', 'Invoices', 'Dunnings', 'Aging']);
    expect(cell('Sales')).toHaveAttribute('aria-expanded', 'true');
  });

  it('opens no panel for the cell on screen, whose column is beside it', async () => {
    renderRail(routeKey(aging.route));
    hover(cell('Sales'));
    await wait(1000);
    expect(panel('Sales')).toBeNull();
  });

  it('builds the panel hidden while the pointer waits, and shows that same one', async () => {
    renderRail();
    hover(cell('Sales'));
    await wait(FLYOUT_DELAY.prepare);
    const waiting = document.querySelector(
      '[data-slot="module-flyout-prepared"]',
    )!;
    expect(waiting).toHaveAttribute('inert');
    expect(panel('Sales')).toBeNull();
    await wait(FLYOUT_DELAY.open);
    expect(panel('Sales')).toBe(waiting);
  });

  it('drops the prepared panel when the pointer moves on before it opens', async () => {
    renderRail();
    hover(cell('Sales'));
    await wait(FLYOUT_DELAY.prepare);
    leave(cell('Sales'));
    await wait(1000);
    expect(document.querySelector('[data-slot^="module-flyout"]')).toBeNull();
  });

  it('switches at once to another cell, and closes a while after the pointer leaves', async () => {
    renderRail();
    hover(cell('Sales'));
    await wait(FLYOUT_DELAY.open);
    hover(cell('Funds'));
    await wait(0);
    expect(panel('Sales')).toBeNull();
    // A subsystem without a home page offers none.
    expect(
      within(panel('Funds')!)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Payments']);
    leave(cell('Funds'));
    await wait(FLYOUT_DELAY.close - 10);
    expect(panel('Funds')).not.toBeNull();
    await wait(20);
    expect(panel('Funds')).toBeNull();
  });

  it('ignores a cell that appears under a pointer that has not moved', async () => {
    renderRail();
    fireEvent.pointerMove(cell('Sales'), {
      pointerType: 'mouse',
      movementX: 0,
      movementY: 0,
    });
    await wait(1000);
    expect(panel('Sales')).toBeNull();
  });

  it('goes to the subsystem on a mouse click', async () => {
    renderRail();
    hover(cell('Sales'));
    await wait(FLYOUT_DELAY.open);
    fireEvent.pointerDown(cell('Sales'), { pointerType: 'mouse' });
    fireEvent.click(cell('Sales'));
    await wait(0);
    expect(screen.getByTestId('location')).toHaveTextContent('/Sales');
    expect(panel('Sales')).toBeNull();
  });

  it('closes on choosing a page, on Escape and on a press outside', async () => {
    renderRail();
    hover(cell('Sales'));
    await wait(FLYOUT_DELAY.open);
    fireEvent.click(
      within(panel('Sales')!).getByRole('link', { name: 'Invoices' }),
    );
    await wait(0);
    expect(screen.getByTestId('location')).toHaveTextContent('/Invoices');
    expect(panel('Sales')).toBeNull();
    for (const close of [
      () => fireEvent.keyDown(document.body, { key: 'Escape' }),
      () => fireEvent.pointerDown(screen.getByText('outside')),
    ]) {
      leave(cell('Sales'));
      hover(cell('Sales'));
      await wait(FLYOUT_DELAY.open);
      expect(panel('Sales')).not.toBeNull();
      close();
      await wait(0);
      expect(panel('Sales')).toBeNull();
    }
  });

  it('opens on a first tap without leaving the page, and goes there on the second', async () => {
    renderRail();
    tap(cell('Sales'));
    await wait(0);
    expect(panel('Sales')).not.toBeNull();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/);
    tap(cell('Sales'));
    await wait(0);
    expect(screen.getByTestId('location')).toHaveTextContent('/Sales');
  });

  it('opens with the right arrow, moves with the arrows and gives focus back', async () => {
    renderRail();
    cell('Sales').focus();
    await wait(1000);
    expect(panel('Sales')).toBeNull();
    fireEvent.keyDown(cell('Sales'), { key: 'ArrowRight' });
    await wait(50);
    const open = panel('Sales')!;
    const link = (name: string) => within(open).getByRole('link', { name });
    expect(link('Invoices')).toHaveFocus();
    fireEvent.keyDown(link('Invoices'), { key: 'ArrowDown' });
    expect(link('Dunnings')).toHaveFocus();
    fireEvent.keyDown(link('Dunnings'), { key: 'ArrowLeft' });
    await wait(0);
    expect(panel('Sales')).toBeNull();
    expect(cell('Sales')).toHaveFocus();
  });

  it('gives no panel to a lone page', async () => {
    renderRail();
    expect(cell('Home')).not.toHaveAttribute('aria-haspopup');
  });
});

describe('module flyout layout', () => {
  const group = (name: string, size: number) =>
    item(
      name,
      Array.from({ length: size }, (_, index) => item(`${name}${index}`)),
      false,
    );

  it('stacks short groups, cuts a long one in two and keeps to the column limit', () => {
    const columns = packColumns(
      [group('a', 4), group('b', 3), group('c', 12), group('d', 2)],
      4,
    );
    expect(columns.length).toBeLessThanOrEqual(4);
    expect(
      columns
        .flat()
        .map((block) => [block.group?.route.name, block.items.length]),
    ).toEqual([
      ['a', 4],
      ['b', 3],
      ['c', 6],
      [undefined, 6],
      ['d', 2],
    ]);
    expect(packColumns([group('a', 4), group('b', 3)], 1)).toHaveLength(1);
  });

  it("lays System settings' blocks side by side under their names when there is room", () => {
    const row = (name: string, extra: object = {}) => ({
      ...item(name),
      ...extra,
    });
    const rows = [
      row('company', { heading: 'settingsHome.groups.people' }),
      row('users'),
      row('numbering', {
        startGroup: true,
        heading: 'settingsHome.groups.work',
      }),
      row('print'),
      row('status', {
        startGroup: true,
        heading: 'settingsHome.groups.system',
      }),
    ];
    const columns = packColumns(rows, 4);
    expect(
      columns.map((column) => [
        column[0].caption,
        column[0].items.map((r) => r.route.name),
      ]),
    ).toEqual([
      ['settingsHome.groups.people', ['company', 'users']],
      ['settingsHome.groups.work', ['numbering', 'print']],
      ['settingsHome.groups.system', ['status']],
    ]);
    // A narrow window: one column, as the sidebar lists them.
    expect(packColumns(rows, 2)).toHaveLength(1);
  });

  it('tells a pointer heading for the panel from one going down the rail', () => {
    const panelBox = { left: 60, top: 50, bottom: 500 };
    expect(aimsAt({ x: 20, y: 100 }, { x: 30, y: 112 }, panelBox)).toBe(true);
    expect(aimsAt({ x: 28, y: 100 }, { x: 29, y: 120 }, panelBox)).toBe(false);
    expect(aimsAt({ x: 28, y: 100 }, { x: 28, y: 110 }, panelBox)).toBe(false);
  });
});
