import { renderWithApp } from '@nocobase/app-testing/client';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  DetailDrawer,
  DetailHeader,
  DetailPane,
  DetailTabs,
  EmptyLine,
  ListDetail,
  ListPane,
  ListRow,
  SaveBar,
  SegmentedFilter,
  TabBody,
  TabToolbar,
} from '#components/list-detail';

import enUS from '../../client/locales/en-US.js';

const namespace = 'list-detail-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};

/** Makes `matchMedia` answer for a screen of this width. */
function screenWidth(width: number) {
  vi.stubGlobal('matchMedia', (query: string) => {
    const min = /min-width:\s*(\d+)px/u.exec(query);
    const max = /max-width:\s*(\d+)px/u.exec(query);
    const matches =
      (!min || width >= Number(min[1])) && (!max || width <= Number(max[1]));
    return {
      matches,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const RECORDS = [
  { key: 'a', name: 'Kế toán trưởng', count: 2 },
  { key: 'b', name: 'Kế toán viên', count: 5 },
  { key: 'c', name: 'Thủ kho', count: 8 },
];

function Workspace({
  listHidden = false,
}: {
  readonly listHidden?: boolean;
}): ReactElement {
  const [selected, setSelected] = useState('a');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('people');
  const [filter, setFilter] = useState<'all' | 'direct'>('all');
  const [drawer, setDrawer] = useState(false);
  const record = RECORDS.find((item) => item.key === selected)!;
  return (
    <ListDetail
      listLabel='Roles'
      listHidden={listHidden}
      list={
        <ListPane
          label='Roles'
          search={{ value: query, onSearch: setQuery, label: 'Search roles' }}
          create={{ label: 'New role', onClick: () => {} }}
          footer={
            <ListRow
              asItem={false}
              tile={null}
              label='Shared history'
              active={false}
              onSelect={() => {}}
            />
          }
        >
          {RECORDS.filter((item) => item.name.includes(query)).map((item) => (
            <ListRow
              key={item.key}
              tile={null}
              label={item.name}
              count={item.count}
              countLabel={`${item.count} recipients`}
              active={item.key === selected}
              onSelect={() => setSelected(item.key)}
            />
          ))}
        </ListPane>
      }
    >
      <DetailPane label={record.name}>
        <DetailHeader
          tile={null}
          title={record.name}
          description='What the role does'
          switchLabel='Pick another role'
          tabs={
            <DetailTabs
              label={record.name}
              value={tab}
              onChange={setTab}
              tabs={[
                { value: 'people', label: 'Recipients', count: record.count },
                { value: 'history', label: 'History' },
              ]}
            />
          }
        />
        <TabToolbar
          search={{ value: '', onSearch: () => {}, label: 'Search people' }}
          end={<button type='button'>Add</button>}
        >
          <SegmentedFilter
            label='How'
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All', count: record.count },
              { value: 'direct', label: 'Direct', count: 1 },
            ]}
          />
        </TabToolbar>
        <div className='flex min-h-0 flex-1'>
          <TabBody>
            <p>Showing {filter}</p>
            <EmptyLine action={<button type='button'>Retry</button>}>
              Nothing here
            </EmptyLine>
            <button type='button' onClick={() => setDrawer(true)}>
              Open module
            </button>
          </TabBody>
          <DetailDrawer
            open={drawer}
            title='Module A'
            onClose={() => setDrawer(false)}
          >
            Module detail
          </DetailDrawer>
        </div>
        <SaveBar
          title={`Editing ${record.name}`}
          end={<button type='button'>Save</button>}
        />
      </DetailPane>
    </ListDetail>
  );
}

describe('list and detail pattern', () => {
  it('shows the list beside the detail from 1024px; rows pick, arrows move, the figure says what it counts', async () => {
    screenWidth(1440);
    const user = userEvent.setup();
    await renderWithApp(<Workspace />, { namespace, namespaces });
    const list = screen.getByRole('navigation', { name: 'Roles' });
    const rows = within(list).getAllByRole('button');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Kế toán trưởng'),
      expect.stringContaining('Kế toán viên'),
      expect.stringContaining('Thủ kho'),
      'Shared history',
    ]);
    expect(rows[0]).toHaveAttribute('aria-current', 'page');
    expect(within(rows[1]!).getByText('5 recipients')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Kế toán trưởng' }),
    ).toBeVisible();
    // No switcher while the list is beside the detail.
    expect(
      screen.queryByRole('button', { name: /Pick another role/u }),
    ).not.toBeInTheDocument();

    await user.click(rows[1]!);
    expect(screen.getByRole('heading', { name: 'Kế toán viên' })).toBeVisible();
    rows[1]!.focus();
    await user.keyboard('{ArrowDown}');
    expect(rows[2]).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('heading', { name: 'Thủ kho' })).toBeVisible();

    // "/" goes to the detail's search first; from the list, to the list's.
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    await user.keyboard('/');
    expect(
      screen.getByRole('searchbox', { name: 'Search people' }),
    ).toHaveFocus();
    rows[0]!.focus();
    await user.keyboard('/');
    expect(
      screen.getByRole('searchbox', { name: 'Search roles' }),
    ).toHaveFocus();

    // The grouped filter keeps one pressed.
    await user.click(screen.getByRole('button', { name: /Direct/u }));
    expect(screen.getByText('Showing direct')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Direct/u })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(
      screen.getByRole('region', { name: 'Editing Thủ kho' }),
    ).toBeVisible();

    // The drawer is a pane beside the content; Esc closes it.
    await user.click(screen.getByRole('button', { name: 'Open module' }));
    expect(
      screen.getByRole('complementary', { name: 'Module A' }),
    ).toBeVisible();
    await user.keyboard('{Escape}');
    expect(
      screen.queryByRole('complementary', { name: 'Module A' }),
    ).not.toBeInTheDocument();
  });

  it('below 1024px, and when the detail hides the list, the name opens the list in a sheet and a pick closes it', async () => {
    screenWidth(768);
    const user = userEvent.setup();
    await renderWithApp(<Workspace />, { namespace, namespaces });
    expect(
      screen.queryByRole('navigation', { name: 'Roles' }),
    ).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Pick another role: Kế toán trưởng' }),
    );
    const sheet = await screen.findByRole('dialog', { name: 'Roles' });
    await user.click(within(sheet).getByRole('button', { name: /Thủ kho/u }));
    expect(
      screen.getByRole('button', { name: 'Pick another role: Thủ kho' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('dialog', { name: 'Roles' }),
    ).not.toBeInTheDocument();
  });

  it('a wide screen hides the list when asked (the permission grid) and keeps the switcher', async () => {
    screenWidth(1440);
    await renderWithApp(<Workspace listHidden />, { namespace, namespaces });
    expect(
      screen.queryByRole('navigation', { name: 'Roles' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Pick another role: Kế toán trưởng' }),
    ).toBeVisible();
  });

  it('on a phone the drawer is a sheet', async () => {
    screenWidth(390);
    const user = userEvent.setup();
    await renderWithApp(<Workspace />, { namespace, namespaces });
    await user.click(screen.getByRole('button', { name: 'Open module' }));
    expect(
      await screen.findByRole('dialog', { name: 'Module A' }),
    ).toHaveTextContent('Module detail');
  });

  it('joins the filter buttons into one strip when wide and wraps them as separate buttons on a phone', async () => {
    const options = [
      'All',
      'Direct',
      'Through a unit',
      'Heads and deputies',
    ].map((label, index) => ({ value: String(index), label, count: index }));
    const strip = () => screen.getByRole('group', { name: 'How received' });
    screenWidth(1024);
    const { unmount } = await renderWithApp(
      <SegmentedFilter
        label='How received'
        value='0'
        options={options}
        onChange={() => {}}
      />,
      { namespace, namespaces },
    );
    expect(strip()).toHaveAttribute('data-spacing', '0');
    expect(strip()).toHaveAttribute('data-scroll-x', 'true');
    unmount();

    screenWidth(390);
    await renderWithApp(
      <SegmentedFilter
        label='How received'
        value='0'
        options={options}
        onChange={() => {}}
      />,
      { namespace, namespaces },
    );
    expect(strip()).toHaveAttribute('data-spacing', '1');
    expect(strip()).toHaveClass('flex-wrap');
    expect(strip()).not.toHaveAttribute('data-scroll-x');
  });
});
