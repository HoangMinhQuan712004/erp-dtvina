// The Inbox on a laptop as the v3 mockup draws it (.agents/rules/inbox.md rules 21 to 23): rows with no permanent
// button, identical notices merged across files, the open message always drawn as open and scrolled into view, and a
// reading pane whose first button says where it leads.
import { realtimeClientToken } from '@nocobase/app-client';
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import packageMetadata from '../../package.json' with { type: 'json' };
import locales from '../../client/locales/index.js';
import { TooltipProvider } from '../../client/components/ui/tooltip';
import InboxPage from '../../client/pages/inbox.tsx';

// The route tree of a page test declares no document pages; a customer opens on the record page as in the app.
vi.mock('../../client/extensions/nocobase-inbox/use-document-href.ts', () => ({
  useDocumentHref: () => (type: string, id: string) =>
    type === 'customer' ? `/records/customer/${id}` : undefined,
}));

const day = '2026-10-01T';
const exportNotice = (id: string, hour: string, task: string) => ({
  id,
  deliveryId: `d${id}`,
  notificationId: `n${id}`,
  title: 'Export finished: General ledger',
  body: `File of ${task}, ready to download`,
  readAt: `${day}23:00:00.000Z`,
  createdAt: `${day}${hour}:00:00.000Z`,
  target: { type: 'route', path: `/excel/tasks/${task}` },
});

const messages = [
  {
    id: 'm-mention',
    deliveryId: 'dm',
    notificationId: 'nm',
    title: 'Mai mentioned you',
    body: 'Mai mentioned you in KH00002.',
    createdAt: `${day}10:00:00.000Z`,
    target: { type: 'route', path: '/records/customer/c9?comment=k1' },
  },
  {
    id: 'm-returned',
    deliveryId: 'dr',
    notificationId: 'nr',
    title: 'Returned: Customer KH00002',
    body: 'Customer KH00002 was returned to you. Open it to see why.',
    readAt: `${day}11:00:00.000Z`,
    createdAt: `${day}09:00:00.000Z`,
    target: {
      type: 'route',
      path: '/inbox?kind=approval&approvalItem=run%3Acustomer%3Ac9%3Arun1&result=returned',
    },
  },
  exportNotice('x3', '08', 't3'),
  exportNotice('x2', '07', 't2'),
  exportNotice('x1', '06', 't1'),
];

const calls: ApiCall[] = [];
const api = vi.fn((call: ApiCall) => {
  calls.push(call);
  const { path } = call;
  if (path === 'notificationInApp/messages/unreadCount')
    return { data: { count: 1 } };
  if (path === 'notificationInApp/messages')
    return { data: messages, meta: {} };
  if (path.startsWith('notificationInApp/messages/') && path.endsWith('/markRead'))
    return { data: messages[0] };
  if (/^excel\/tasks\/t\d$/u.test(path))
    return {
      data: {
        id: path.split('/').pop(),
        fileName: `ledger-${path.split('/').pop()}.xlsx`,
        hasFile: true,
        total: 3834,
      },
    };
  if (path.startsWith('documents/customer/records/c9/comments'))
    return {
      data: {
        items: [
          {
            id: 'k1',
            author: { id: 'u2', name: 'Mai' },
            body: 'Please check the credit limit',
            mentions: [],
            files: [],
            replyTo: null,
            editedAt: null,
            createdAt: `${day}10:00:00.000Z`,
            updatedAt: `${day}10:00:00.000Z`,
            mine: false,
          },
        ],
        nextCursor: null,
      },
    };
  if (path.startsWith('documents/customer/records/c9/page'))
    return {
      data: {
        record: {
          id: 'c9',
          code: 'KH00002',
          name: 'Acme Trading',
          status: 'active',
          createdById: 'user-1',
          createdAt: '2026-09-20T08:00:00.000Z',
        },
        refs: { users: { 'user-1': 'Linh' } },
        type: {
          key: 'customer',
          kind: 'catalog',
          title: 'catalogs.customer.title',
          tone: 'teal',
        },
      },
    };
  if (path.startsWith('approvals/documents/customer/c9/progress'))
    return {
      data: [
        {
          runId: 'run1',
          round: 1,
          status: 'returned',
          submitter: { id: 'user-1', name: 'Linh' },
          submittedAt: `${day}05:00:00.000Z`,
          endedAt: `${day}09:00:00.000Z`,
          currentLevel: null,
          levels: [
            {
              index: 0,
              key: 'l0',
              title: 'Purchasing manager',
              status: 'rejected',
              skipReason: null,
              pass: 1,
              groups: [],
              tasks: [
                {
                  taskId: 'task1',
                  pass: 1,
                  assignee: { id: 'u3', name: 'Hung' },
                  kind: 'original',
                  parentId: null,
                  addedBy: null,
                  delegatedFrom: null,
                  status: 'rejected',
                  auto: null,
                  comment: 'The second supplier quote is missing.',
                  dueAt: null,
                  decidedAt: `${day}09:00:00.000Z`,
                  createdAt: `${day}05:00:00.000Z`,
                },
              ],
            },
          ],
        },
      ],
    };
  if (path.startsWith('approvals/tasks/count')) return { data: { pending: 0 } };
  if (path.startsWith('approvals/tasks')) return { data: [], meta: {} };
  if (path.startsWith('work/count')) return { data: { mine: 0, queue: 0 } };
  if (path.startsWith('work/items')) return { data: [], meta: {} };
  return new Response(null, { status: 404 });
});

function renderInbox(route = '/inbox') {
  return renderWithApp(
    <AuthenticationProvider>
      <TooltipProvider>
        <InboxPage />
      </TooltipProvider>
    </AuthenticationProvider>,
    {
      route,
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: locales },
      fetch: answerApi(api),
      services: (app) => {
        app.container.instance(authenticationClientToken, {
          getSession: async () => ({
            data: { user: { id: 'user-1' }, session: { id: 'session-1' } },
          }),
        });
        const realtime = app.container.resolve(realtimeClientToken);
        vi.spyOn(realtime, 'watch').mockReturnValue({ close: vi.fn() });
        vi.spyOn(realtime, 'subscribe').mockReturnValue(vi.fn());
        vi.spyOn(realtime, 'onOpen').mockReturnValue(vi.fn());
      },
    },
  );
}

function wideScreen(): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width: 1024px'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  calls.length = 0;
});

it('draws no permanent button on a row: the icon buttons show on hover, on the selected row and under the keyboard', async () => {
  wideScreen();
  await renderInbox();
  const row = (await screen.findByText('Mai mentioned you')).closest(
    '[data-inbox-row]',
  )!;
  const actions = row.querySelector('[data-slot="row-actions"]')!;
  const classes = actions.className;
  // Hidden until hover, the selected state or keyboard focus; hover is a plain `:hover`, never `:has()`.
  expect(classes).toContain('invisible');
  expect(classes).toContain('group-hover:visible');
  expect(classes).toContain('group-data-[selected=true]:visible');
  expect(classes).toContain('group-focus-within:visible');
  expect(row.outerHTML).not.toContain(':has(');
  // The buttons are icon-only with a name and a tooltip.
  const open = actions.querySelector('[data-action="open"]')!;
  expect(open).toHaveAttribute('aria-label', 'Open');
  expect(open).toHaveAttribute('title', 'Open');
  expect(open.textContent).toBe('');
  // The check box takes the tile's place on hover instead of a column of its own.
  expect(row.querySelector('[data-slot="row-check"]')!.className).toContain(
    'group-hover:opacity-100',
  );
  // No strip of keys under the list.
  expect(screen.queryByText('Backspace')).toBeNull();
  // No title and no to-do sentence in the list head: the app bar says "Inbox" and the tab has the count.
  expect(screen.queryByTestId('inbox-todo-label')).toBeNull();
});

it('merges identical notices of one day across their files into one "N times" row whose pane lists every file', async () => {
  wideScreen();
  await renderInbox();
  const rows = await screen.findAllByText('Export finished: General ledger');
  expect(rows).toHaveLength(1);
  const row = rows[0]!.closest('[data-inbox-row]')!;
  expect(row).toHaveTextContent('3 times');
  fireEvent.click(rows[0]!);
  const pane = await screen.findByTestId('inbox-pane');
  await waitFor(() =>
    expect(pane.querySelectorAll('[data-slot="file-row"]')).toHaveLength(3),
  );
  expect(pane).toHaveTextContent('Files (3)');
  // The main button downloads the newest file and says so.
  const main = within(pane).getByRole('button', {
    name: 'Download latest file',
  });
  await waitFor(() => expect(main).toBeEnabled());
  expect(
    pane.querySelectorAll('[data-action="download-file"]'),
  ).toHaveLength(3);
});

it('draws the open message as open and scrolls to it when an address names an older message of a merged row', async () => {
  wideScreen();
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  await renderInbox('/inbox?item=x1');
  await screen.findAllByText('Export finished: General ledger');
  const selected = await waitFor(() => {
    const node = document.querySelector('[data-inbox-row][data-selected="true"]');
    expect(node).not.toBeNull();
    return node!;
  });
  // `x1` is the oldest of the three merged messages; the merged row (keyed by the newest) is the one drawn open.
  expect(selected).toHaveTextContent('Export finished: General ledger');
  await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());
  expect(scrollIntoView.mock.contexts.at(-1)).toBe(selected);
});

it('steps the filters aside so a message the tab hides still shows on the list', async () => {
  wideScreen();
  // The Done tab holds nothing from the messages; the address names a message, so the page leaves that tab.
  await renderInbox('/inbox?tab=done&item=m-mention');
  await screen.findByTestId('inbox-pane');
  await waitFor(() =>
    expect(
      document.querySelector('[data-inbox-row][data-selected="true"]'),
    ).toHaveTextContent('Mai mentioned you'),
  );
});

it('gives the pane a main button that names where it leads, and the reason and document cards of a returned document', async () => {
  wideScreen();
  await renderInbox();
  fireEvent.click(await screen.findByText('Returned: Customer KH00002'));
  const pane = await screen.findByTestId('inbox-pane');
  await waitFor(() =>
    expect(
      pane.querySelector('[data-slot="result-reason"]'),
    ).toHaveTextContent('The second supplier quote is missing.'),
  );
  expect(pane).toHaveTextContent('Document returned');
  expect(pane).toHaveTextContent('Hung (Purchasing manager) returned it to you');
  const document_ = pane.querySelector('[data-slot="result-document"]')!;
  await waitFor(() => expect(document_).toHaveTextContent('KH00002'));
  expect(document_).toHaveTextContent('You, ');
  const open = pane.querySelector('[data-action="open-target"]')!;
  expect(open).toHaveTextContent('Open KH00002');
  expect(open).toHaveAttribute('href', '/records/customer/c9');
  // Mark unread and delete are in the same row of buttons.
  expect(within(pane).getByRole('button', { name: 'Mark as unread' })).toBeVisible();
  expect(within(pane).getByRole('button', { name: 'Delete' })).toBeVisible();
});

it('shows the shortcuts through "…" and the ? key instead of a strip under the list', async () => {
  wideScreen();
  await renderInbox();
  await screen.findByText('Mai mentioned you');
  fireEvent.keyDown(window, { key: '?' });
  const list = await screen.findByTestId('inbox-shortcuts');
  expect(list).toHaveTextContent('Backspace');
});

/** Below 1024 px the drawer reads the same body as the pane (inbox.md rule 26). */
it('the drawer of a returned document has the main button that names its goal, the reason and document cards, and a thin row of icon buttons above the title', async () => {
  await renderInbox();
  // A row about a document: its title is the link to the document, the rest of the row reads it in the drawer.
  const select = (await screen.findByText('Returned: Customer KH00002')).closest('[data-inbox-row]')!.querySelector('[data-slot=row-select]')!;
  fireEvent.click(select);
  const dialog = await screen.findByRole('dialog');
  await waitFor(() =>
    expect(
      dialog.querySelector('[data-slot="result-reason"]'),
    ).toHaveTextContent('The second supplier quote is missing.'),
  );
  const document_ = dialog.querySelector('[data-slot="result-document"]')!;
  await waitFor(() => expect(document_).toHaveTextContent('KH00002'));
  const open = dialog.querySelector('[data-action="open-target"]')!;
  expect(open).toHaveTextContent('Open KH00002');
  expect(open).toHaveAttribute('href', '/records/customer/c9');
  expect(within(dialog).getByRole('button', { name: 'Mark as unread' })).toBeVisible();
  expect(within(dialog).getByRole('button', { name: 'Delete' })).toBeVisible();
  // The thin row holds only icon buttons and comes before the title, which is not cut.
  const bar = dialog.querySelector('[data-slot="inbox-drawer-bar"]')!;
  expect(within(bar as HTMLElement).getByRole('button', { name: 'Previous item' })).toBeInTheDocument();
  expect(within(bar as HTMLElement).getByRole('button', { name: 'Next item' })).toBeInTheDocument();
  const barButtons = [...bar.querySelectorAll('button')];
  expect(barButtons.length).toBeGreaterThanOrEqual(3);
  for (const button of barButtons) {
    expect(button.querySelector('svg')).not.toBeNull();
  }
  const title = dialog.querySelector('[data-slot="inbox-drawer-title"]')!;
  expect(title).toHaveTextContent('Returned: Customer KH00002');
  expect(title.className).not.toMatch(/truncate|line-clamp/u);
  expect(
    bar.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

it('the drawer of merged exports lists every file with its own button and downloads the newest from the main one', async () => {
  await renderInbox();
  fireEvent.click(await screen.findByText('Export finished: General ledger'));
  const dialog = await screen.findByRole('dialog');
  await waitFor(() =>
    expect(dialog.querySelectorAll('[data-slot="file-row"]')).toHaveLength(3),
  );
  expect(dialog).toHaveTextContent('Files (3)');
  expect(
    dialog.querySelectorAll('[data-action="download-file"]'),
  ).toHaveLength(3);
  const main = within(dialog).getByRole('button', {
    name: 'Download latest file',
  });
  await waitFor(() => expect(main).toBeEnabled());
});

it('the drawer of a mention keeps its comment and record cards and the button that names the record', async () => {
  await renderInbox();
  // A row with a page opens it on a tap; its "Show the message" button reads it in the drawer (rule 18).
  const peek = (await screen.findByText('Mai mentioned you')).closest('[data-inbox-row]')!.querySelector('[data-action=peek]')!;
  fireEvent.click(peek);
  const dialog = await screen.findByRole('dialog');
  await waitFor(() =>
    expect(dialog).toHaveTextContent('Please check the credit limit'),
  );
  await waitFor(() =>
    expect(dialog.querySelector('[data-action="open-target"]')).toHaveTextContent(
      /KH00002/u,
    ),
  );
});
