// Owner, 2026-12-11 (.agents/rules/shell.md, "A group is one row with a panel"): the module sidebar lists one row per
// group; a mouse gets the group's pages in a panel beside the column, the tablet drawer and the phone slide over to them.
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import {
  createTestI18nRuntime,
  TestI18nProvider,
} from '@nocobase/i18n/testing';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FLYOUT_DELAY } from '../../client/hooks/use-module-flyout.js';
import {
  AppSidebar,
  AppSidebarProvider,
  AppSidebarToggle,
} from '../../client/layouts/components/app-sidebar.js';
import { NavigationMenu } from '../../client/layouts/components/navigation-menu.js';
import { settingsSidebar } from '../../client/layouts/module-navigation.js';
import {
  createAppSidebarPreferenceStore,
  SidebarPreferenceProvider,
} from '../../client/layouts/use-sidebar-preference.js';
import { splitGroup } from '../../client/lib/module-flyout-model.js';
import { arrangeModules, MODULE_MAP } from '../../client/lib/module-map.js';
import {
  routeKey,
  type RouteNavigationItem,
} from '../../client/routing/route-navigation.js';

const runtime = await createTestI18nRuntime({ strict: false });

function route(name: string, page = true): AppClientRegisteredRoute {
  return {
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
}
const leaf = (name: string, heading?: string): RouteNavigationItem => ({
  route: route(name),
  children: [],
  ...(heading ? { heading } : {}),
});
const group = (
  name: string,
  children: RouteNavigationItem[],
): RouteNavigationItem => ({
  route: route(name, false),
  children,
  panel: true,
});

const books = leaf('Books', 'Catalogs');
const column = [
  leaf('Accounts'),
  group('Banking', [leaf('Statements'), leaf('Banks')]),
  group('Setup', [leaf('Settings'), books]),
];

function Location() {
  return <p data-testid='location'>{useLocation().pathname}</p>;
}

function renderColumn(selected = 'Accounts'): void {
  const menu = (
    <NavigationMenu
      items={column}
      label='Menu'
      title='Accounting'
      selectedKey={selected}
    />
  );
  render(
    <TestI18nProvider runtime={runtime}>
      <MemoryRouter>
        <SidebarPreferenceProvider
          value={createAppSidebarPreferenceStore('/main')}
        >
          <AppSidebarProvider secondary>
            <AppSidebar
              label='Navigation'
              rail={<div />}
              module={{ title: 'Accounting', menu }}
              mobile={menu}
            />
            <AppSidebarToggle secondary />
          </AppSidebarProvider>
        </SidebarPreferenceProvider>
        <Location />
        <p>outside</p>
      </MemoryRouter>
    </TestI18nProvider>,
  );
}

const row = (name: string) => screen.getByRole('button', { name });
const panel = (name: string) => screen.queryByRole('navigation', { name });
const names = (element: Element) =>
  within(element as HTMLElement)
    .getAllByRole('link')
    .map((link) => link.textContent);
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

beforeEach(() => {
  vi.stubGlobal('innerWidth', 1440);
  localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a group row in the docked column', () => {
  beforeEach(() => vi.useFakeTimers());

  it('is one row, with its pages nowhere in the column', () => {
    renderColumn();
    expect(row('Banking')).toHaveAttribute('aria-expanded', 'false');
    expect(row('Setup')).toHaveAttribute('aria-haspopup', 'true');
    expect(screen.queryByRole('link', { name: 'Statements' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Settings' })).toBeNull();
  });

  it('opens its panel for a resting pointer, switches at once and closes after it leaves', async () => {
    renderColumn();
    hover(row('Banking'));
    await wait(FLYOUT_DELAY.open - 10);
    expect(panel('Banking')).toBeNull();
    await wait(20);
    expect(names(panel('Banking')!)).toEqual(['Statements', 'Banks']);
    hover(row('Setup'));
    await wait(0);
    expect(panel('Banking')).toBeNull();
    expect(names(panel('Setup')!)).toEqual(['Settings', 'Books']);
    // The caption inside the group, as the rail's panel draws it.
    expect(within(panel('Setup')!).getByText('Catalogs')).toBeVisible();
    // Moving onto the panel keeps it.
    leave(row('Setup'));
    fireEvent.pointerOver(panel('Setup')!, { pointerType: 'mouse' });
    await wait(1000);
    expect(panel('Setup')).not.toBeNull();
    leave(panel('Setup')!);
    await wait(FLYOUT_DELAY.close + 10);
    expect(panel('Setup')).toBeNull();
  });

  it('opens on a click, stays open on a second one, and goes to the chosen page', async () => {
    renderColumn();
    fireEvent.click(row('Banking'), { detail: 1 });
    await wait(50);
    fireEvent.click(row('Banking'), { detail: 1 });
    await wait(0);
    expect(row('Banking')).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(
      within(panel('Banking')!).getByRole('link', { name: 'Banks' }),
    );
    await wait(0);
    expect(screen.getByTestId('location')).toHaveTextContent('/Banks');
    expect(panel('Banking')).toBeNull();
  });

  it('closes on Escape and on a press outside', async () => {
    renderColumn();
    for (const close of [
      () => fireEvent.keyDown(document.body, { key: 'Escape' }),
      () => fireEvent.pointerDown(screen.getByText('outside')),
    ]) {
      fireEvent.click(row('Banking'), { detail: 1 });
      await wait(0);
      expect(panel('Banking')).not.toBeNull();
      close();
      await wait(0);
      expect(panel('Banking')).toBeNull();
    }
  });

  it('is driven from the keyboard: Enter or the right arrow enters, Escape returns', async () => {
    renderColumn();
    for (const open of [
      // Enter and Space reach a button as a click with no pointer detail.
      () => fireEvent.click(row('Setup'), { detail: 0 }),
      () => fireEvent.keyDown(row('Setup'), { key: 'ArrowRight' }),
    ]) {
      row('Setup').focus();
      open();
      await wait(50);
      const link = (name: string) =>
        within(panel('Setup')!).getByRole('link', { name });
      expect(link('Settings')).toHaveFocus();
      fireEvent.keyDown(link('Settings'), { key: 'ArrowDown' });
      expect(link('Books')).toHaveFocus();
      fireEvent.keyDown(link('Books'), { key: 'Escape' });
      await wait(0);
      expect(panel('Setup')).toBeNull();
      expect(row('Setup')).toHaveFocus();
    }
    fireEvent.keyDown(row('Setup'), { key: 'ArrowUp' });
    expect(row('Banking')).toHaveFocus();
  });

  it('marks the group holding the page on screen, and the page in its panel', async () => {
    renderColumn(routeKey(books.route));
    expect(row('Setup')).toHaveAttribute('data-active');
    expect(row('Setup')).toHaveAttribute('aria-current', 'true');
    expect(row('Banking')).not.toHaveAttribute('data-active');
    fireEvent.click(row('Setup'), { detail: 1 });
    await wait(0);
    expect(
      within(panel('Setup')!).getByRole('link', { name: 'Books' }),
    ).toHaveAttribute('aria-current', 'page');
  });
});

describe.each([
  { where: 'the tablet drawer', width: 1024 },
  { where: 'the phone sheet', width: 390 },
])('a group row in $where', ({ width }) => {
  it('slides over to the group and back, without a panel', async () => {
    vi.stubGlobal('innerWidth', width);
    renderColumn(routeKey(books.route));
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    const sheet = await screen.findByRole('dialog');
    const inside = () => within(sheet);
    const setup = inside().getByRole('button', { name: 'Setup' });
    expect(setup).toHaveAttribute('data-active');
    expect(setup).not.toHaveAttribute('aria-haspopup');
    fireEvent.click(setup);
    expect(inside().getByRole('link', { name: 'Books' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(inside().getByText('Catalogs')).toBeVisible();
    // The group's list replaces the column.
    expect(inside().queryByRole('link', { name: 'Accounts' })).toBeNull();
    expect(inside().queryByRole('button', { name: 'Banking' })).toBeNull();
    expect(document.querySelector('[data-slot^="module-flyout"]')).toBeNull();
    const back = inside().getByRole('button', { name: 'moduleMap.backTo' });
    expect(back).toHaveTextContent('Accounting');
    expect(back).toHaveFocus();
    fireEvent.click(back);
    expect(inside().getByRole('link', { name: 'Accounts' })).toBeVisible();
    expect(inside().getByRole('button', { name: 'Setup' })).toHaveFocus();
  });
});

describe('which groups are rows with a panel', () => {
  it('every group of a subsystem column', () => {
    const index = new Map(
      MODULE_MAP.flatMap((module) => [
        module.home,
        ...module.column.flatMap((entry) =>
          entry.kind === 'group'
            ? entry.rows.flatMap((item) =>
                item.kind === 'page' ? [item.page] : [],
              )
            : [],
        ),
      ]).map((name) => [name, route(name)] as const),
    );
    const accounting = arrangeModules(index, route('base')).find(
      (module) => module.subsystem === 'accounting',
    )!;
    const groups = accounting.children.filter((item) => item.children.length);
    expect(groups.length).toBeGreaterThan(3);
    expect(groups.every((item) => item.panel)).toBe(true);
    expect(groups.every((item) => item.route.navigation?.icon)).toBe(true);
  });

  it('every row of System settings, flat in blocks', () => {
    const module = (name: string) => ({
      route: route(name),
      target: route(name),
    });
    const { items } = settingsSidebar(
      route('settingsHome'),
      [
        {
          route: route('systemSettings.account', false),
          modules: [
            'settingsUsers',
            'settingsPermissions',
            'processManagement',
            'numberingSettings',
            'excelAdmin',
            'auditManagement',
            'plugins',
            'fileStorage',
          ].map(module),
        },
      ],
      [],
      '',
    );
    // Flat rows in blocks, no group row and no panel since 2026-12-12 (docs/design/cai-dat-gon.md, mục 1; ce41f35d).
    expect(items.length).toBeGreaterThan(3);
    expect(items.filter((item) => item.panel)).toEqual([]);
    expect(items.every((item) => item.children.length === 0)).toBe(true);
    expect(items.some((item) => item.startGroup)).toBe(true);
  });
});

describe('a long group', () => {
  const rows = (count: number, captions: number[] = []) =>
    Array.from({ length: count }, (_, index) =>
      leaf(`p${index}`, captions.includes(index) ? 'caption' : undefined),
    );
  const sizes = (columns: ReturnType<typeof splitGroup>) =>
    columns.map((blocks) => blocks[0].items.length);

  it('reads down then across, in two or three columns, none lost', () => {
    expect(sizes(splitGroup(rows(8), 3))).toEqual([8]);
    // A caption near a column's end starts the next one.
    expect(sizes(splitGroup(rows(13, [7]), 3))).toEqual([7, 6]);
    const setup = splitGroup(rows(21, [2, 17]), 3);
    expect(setup).toHaveLength(3);
    expect(
      setup.flatMap((blocks) => blocks[0].items.map((i) => i.route.name)),
    ).toEqual(rows(21).map((i) => i.route.name));
    expect(splitGroup(rows(40), 3)).toHaveLength(3);
    expect(splitGroup(rows(21), 1)).toHaveLength(1);
  });
});
