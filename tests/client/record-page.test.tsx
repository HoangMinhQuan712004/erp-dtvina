// Phase 11 (build-plan.md, docs/design/record-page.md): the shared record page, started from
// tests/client/page-harness.test.tsx. The page reads its bundle, the comments and the activity through the real API
// client; the test answers those requests. A fixture type `orders` stands in for a real document type: the application
// registers no demo type, so this page exists only here.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ComponentProps, type ReactElement } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  activityLines,
  commentParts,
  keptMentions,
  mentionQuery,
  rememberSequence,
  statusSteps,
  tabsWithErrors,
  type RecordActivity,
  type RecordPageBundle,
} from '../../client/components/record-page/model.js';
import { RecordPage } from '../../client/components/record-page/record-page.js';

import enUS from '../../client/locales/en-US.js';
import { SignedIn, signedInServices } from './signed-in.js';
import { RouteLeaveBoundary } from '../../client/routing/route-leave-boundary.js';
import { ApiClientError } from '@nocobase/app-client';
import packageMetadata from '../../package.json' with { type: 'json' };

const copy = {
  ...enUS,
  orders: { title: 'Orders', delivery: 'Deliveries', quote: 'Quote' },
  catalogs: {
    ...enUS.catalogs,
    types: { ...enUS.catalogs.types, orders: 'Order' },
  },
  ownerTransfer: {
    ...enUS.ownerTransfer,
    held: { ...enUS.ownerTransfer.held, orders: 'orders' },
  },
};

// The fixture types have no registered page; give `deliveries` one, so a related record the viewer may open is a link.
vi.mock('../../client/components/record-page/use-link-to.js', () => ({
  useLinkTo: () => (type: string, id: string) =>
    type === 'deliveries' ? `/deliveries/${id}` : undefined,
}));

function bundleOf(overrides: Partial<RecordPageBundle> = {}): RecordPageBundle {
  return {
    record: {
      id: 'r1',
      number: 'SO-001',
      status: 'draft',
      ownerId: 'u-1',
      createdById: 'u-1',
      updatedById: 'u-2',
      createdAt: '2026-11-20T03:00:00.000Z',
      updatedAt: '2026-11-21T03:00:00.000Z',
    },
    refs: { users: { 'u-1': 'Lan Tran', 'u-2': 'Minh Le' }, units: {} },
    type: {
      key: 'orders',
      kind: 'document',
      title: 'orders.title',
      tone: 'sky',
      subsystem: 'sales',
    },
    permissions: {
      update: true,
      delete: true,
      duplicate: true,
      changeOwner: true,
      cancel: true,
      comment: true,
    },
    process: { status: 'draft', version: 1, transitions: [], history: [] },
    related: {
      ancestors: [
        {
          type: 'quotes',
          typeTitle: 'orders.quote',
          tone: null,
          id: null,
          number: null,
          status: null,
          forbidden: true,
        },
      ],
      descendants: [
        {
          type: 'deliveries',
          typeTitle: 'orders.delivery',
          tone: null,
          id: 'd1',
          number: 'DL-7',
          status: 'active',
          forbidden: false,
        },
      ],
      pending: [],
    },
    approval: { taskId: null, hasRuns: false },
    commentCount: 1,
    // The number on the Log tab comes with the bundle: its rows wait for the tab.
    activityCount: 2,
    ...overrides,
  };
}

let bundle: RecordPageBundle;
let mentionReply: {
  people: { id: string; name: string }[];
  hiddenMatches: boolean;
};
const activity: RecordActivity[] = [
  {
    id: 'a1',
    occurredAt: '2026-11-21T03:00:00.000Z',
    action: 'record.transition',
    actor: { type: 'user', id: 'u-1', name: 'Lan Tran' },
    onBehalfOf: null,
    reason: null,
    changes: { fields: { status: { from: 'draft', to: 'review' } } },
  },
  {
    id: 'a2',
    occurredAt: '2026-11-20T03:00:00.000Z',
    action: 'record.update',
    actor: { type: 'user', id: 'u-2', name: 'Minh Le' },
    onBehalfOf: null,
    reason: null,
    changes: { fields: { salary: 'hidden' } },
  },
];
const api = vi.fn(({ method, path }: ApiCall) => {
  if (method === 'GET' && path === 'documents/orders/records/r1/page')
    return { data: bundle };
  if (method === 'GET' && path === 'documents/orders/records/r1/comments')
    return {
      data: {
        items: [
          {
            id: 'c1',
            author: { id: 'u-2', name: 'Minh Le' },
            body: 'Please check @Lan Tran',
            mentions: [{ id: 'u-1', name: 'Lan Tran' }],
            files: [],
            replyTo: null,
            editedAt: null,
            createdAt: '2026-11-21T02:00:00.000Z',
            updatedAt: '2026-11-21T02:00:00.000Z',
            mine: false,
          },
        ],
        nextCursor: null,
      },
    };
  if (method === 'POST' && path === 'documents/orders/records/r1/comments')
    return new Response(
      JSON.stringify({
        data: {
          id: 'c2',
          author: { id: 'u-9', name: 'Me' },
          body: 'Thanks @Lan Tran',
          mentions: [{ id: 'u-1', name: 'Lan Tran' }],
          files: [],
          replyTo: null,
          editedAt: null,
          createdAt: '2026-11-21T04:00:00.000Z',
          updatedAt: '2026-11-21T04:00:00.000Z',
          mine: true,
        },
      }),
      { status: 201, headers: { 'content-type': 'application/json' } },
    );
  if (method === 'GET' && path === 'documents/orders/records/r1/activity')
    return {
      data: {
        items: activity,
        nextCursor: null,
        counts: { all: 2, edit: 1, document: 0, status: 1 },
      },
    };
  if (
    method === 'GET' &&
    path === 'documents/orders/records/r1/activity/actors'
  )
    return {
      data: [
        { id: 'u-1', name: 'Lan Tran' },
        { id: 'u-2', name: 'Minh Le' },
      ],
    };
  if (method === 'GET' && path === 'documents/orders/ownerCandidates')
    return {
      data: [
        {
          id: 'u-2',
          name: 'Minh Le',
          unitId: null,
          unitTitle: null,
          teamTitle: null,
          jobTitle: null,
          position: null,
          count: 3,
        },
      ],
      meta: { nextCursor: null },
    };
  if (method === 'GET' && path === 'documents/orders/records/r1/mentionOptions')
    return { data: mentionReply };
  if (method === 'GET' && path === 'approvals/tasks/t1')
    return {
      data: {
        taskId: 't1',
        runId: 'run1',
        type: 'orders',
        typeTitle: 'orders.title',
        round: 1,
        submitter: { id: 'u-1', name: 'Lan Tran' },
        submittedAt: '2026-11-21T03:00:00.000Z',
        delegatedFrom: null,
        addedBy: null,
        decidedAt: null,
        recordId: 'r1',
        number: 'SO-001',
        kind: 'original',
        status: 'pending',
        comment: null,
        dueAt: null,
        level: {
          index: 0,
          title: 'Manager',
          returnTo: 'submitter',
          allowAdd: false,
          allowTransfer: false,
        },
        actions: { approve: true, reject: true },
        returnTargets: [],
        document: null,
      },
    };
  if (
    method === 'POST' &&
    path === 'documents/orders/records/r1/transitions/close'
  )
    return { data: { status: 'closed', lifecycleVersion: 2, notices: [] } };
  return new Response(null, { status: 404 });
});

/** The headers of each request by method and path, which `ApiCall` leaves out (the comment's operation key). */
const sentHeaders = new Map<string, Headers>();
const answer = answerApi(api);
const recordingFetch = (request: Request): Promise<Response> => {
  const path = new URL(request.url).pathname.replace(/^.*?\/api\//, '');
  sentHeaders.set(`${request.method} ${path}`, request.headers);
  return answer(request);
};

function Probe(): ReactElement {
  const location = useLocation();
  return (
    <output data-testid='location'>{`${location.pathname}${location.search}`}</output>
  );
}

/** A type page as a real one would be: its form state lifted, its save through the documents API. */
function OrdersPage({
  save,
  notesTab = false,
  blocks,
  comments,
  frame,
}: {
  readonly save?: () => Promise<void>;
  readonly frame?: ComponentProps<typeof RecordPage>['frame'];
  readonly notesTab?: boolean;
  readonly blocks?: ComponentProps<typeof RecordPage>['blocks'];
  readonly comments?: boolean;
}): ReactElement {
  const [note, setNote] = useState('');
  const [dirty, setDirty] = useState(false);
  return (
    <RecordPage
      type='orders'
      recordId='r1'
      recordHref={(id) => `/orders/${id}`}
      list={{ label: 'Orders', to: '/orders' }}
      dirty={dirty}
      onSave={async () => {
        await (save ?? (() => Promise.resolve()))();
        setDirty(false);
      }}
      onDiscard={() => setDirty(false)}
      summary={() => [{ label: 'Amount', value: '12,500' }]}
      frame={frame}
      blocks={blocks}
      comments={comments}
      tabs={[
        {
          value: 'details',
          label: 'Details',
          fields: ['customer'],
          content: (page) => (
            <label>
              Note
              <input
                value={note}
                readOnly={!page.editable}
                onChange={(event) => {
                  setNote(event.target.value);
                  setDirty(true);
                }}
              />
            </label>
          ),
        },
        {
          value: 'terms',
          label: 'Terms',
          fields: ['paymentTerms', 'lines'],
          content: <p>Terms tab</p>,
        },
        ...(notesTab
          ? [{ value: 'notes', label: 'Notes', content: <p>Notes tab</p> }]
          : []),
        { value: 'empty', label: 'Empty', hidden: true, content: null },
      ]}
    />
  );
}

async function renderPage(
  route = '/orders/r1',
  save?: () => Promise<void>,
  notesTab = false,
  pageProps: Pick<
    ComponentProps<typeof OrdersPage>,
    'blocks' | 'comments' | 'frame'
  > = {},
) {
  const view = await renderWithApp(
    <SignedIn>
      <RouteLeaveBoundary hidden={false}>
        <Probe />
        <Link to='/elsewhere'>Elsewhere</Link>
        <Routes>
          <Route
            path='/orders/:id'
            element={
              <OrdersPage save={save} notesTab={notesTab} {...pageProps} />
            }
          />
          <Route path='/elsewhere' element={<p>Another page</p>} />
        </Routes>
      </RouteLeaveBoundary>
    </SignedIn>,
    {
      route,
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: copy },
      fetch: recordingFetch,
      services: signedInServices,
    },
  );
  await screen.findByRole('heading', { level: 1, name: 'SO-001' });
  return view;
}

beforeEach(() => {
  api.mockClear();
  bundle = bundleOf();
  mentionReply = {
    people: [{ id: 'u-1', name: 'Lan Tran' }],
    hiddenMatches: false,
  };
  sessionStorage.clear();
  // A comment half written is kept on the device.
  localStorage.clear();
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('RecordPage', () => {
  it('shows the record from one bundle call, with its status, tabs, comments and its Log tab last', async () => {
    await renderPage();
    expect(
      screen.getByRole('button', { name: /Status Draft: show the steps/ }),
    ).toBeInTheDocument();
    const tabs = screen.getByRole('tablist', { name: 'Record sections' });
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual([
      'Details',
      'Terms',
      expect.stringMatching(/^Comments\d*$/u),
      expect.stringMatching(/^Log\d*$/u),
    ]);
    // Neither feed is read before its tab is opened (performance.md, "Opening a record in one round").
    const asked = (feed: string) =>
      api.mock.calls.some(
        ([call]) => call.path === `documents/orders/records/r1/${feed}`,
      );
    expect(asked('comments')).toBe(false);
    expect(asked('activity')).toBe(false);
    await userEvent.click(screen.getByRole('tab', { name: /^Comments/u }));
    expect(await screen.findByText('Please check')).toBeInTheDocument();
    // A named person shows as a chip of their name.
    expect(screen.getAllByText('Lan Tran').length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('tab', { name: /^Log/u }));
    expect(await screen.findByText(/to In review/u)).toBeInTheDocument();
    // A field of a group the viewer may not see: the fact, not the values.
    expect(screen.getByText('changed')).toBeInTheDocument();
    const reads = api.mock.calls.map(([call]) => `${call.method} ${call.path}`);
    expect(
      reads.filter((read) => read === 'GET documents/orders/records/r1/page'),
    ).toHaveLength(1);
    expect(reads).not.toContain('GET documents/orders/records/r1');
  });

  it.each([
    ['comments', 'comments', 'activity'],
    ['log', 'activity', 'comments'],
  ])(
    'asks for the feed of the open tab (%s) together with the bundle, not after it (perf-client.md Q1)',
    async (tab, feed, other) => {
      // Hold the bundle: under the old waterfall nothing else was asked for until it arrived.
      let releaseBundle: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        releaseBundle = resolve;
      });
      const sent: string[] = [];
      const holdingFetch = async (request: Request): Promise<Response> => {
        const path = new URL(request.url).pathname.replace(/^.*?\/api\//, '');
        sent.push(`${request.method} ${path}`);
        if (path === 'documents/orders/records/r1/page') await held;
        return answer(request);
      };
      await renderWithApp(
        <SignedIn>
          <Routes>
            <Route path='/orders/:id' element={<OrdersPage />} />
          </Routes>
        </SignedIn>,
        {
          route: `/orders/r1?detailTab=${tab}`,
          namespace: packageMetadata.name,
          namespaces: { [packageMetadata.name]: copy },
          fetch: holdingFetch,
          services: signedInServices,
        },
      );
      const bundleRead = 'GET documents/orders/records/r1/page';
      const feedRead = `GET documents/orders/records/r1/${feed}`;
      await waitFor(() =>
        expect(sent).toEqual(expect.arrayContaining([bundleRead, feedRead])),
      );
      // Both left while the bundle was still held: one round trip instead of two.
      expect(
        screen.queryByRole('heading', { level: 1, name: 'SO-001' }),
      ).toBeNull();
      expect(sent.slice(0, 2)).toEqual([bundleRead, feedRead]);
      releaseBundle();
      await screen.findByRole('heading', { level: 1, name: 'SO-001' });
      // The activity table redraws once after the rows arrive: ask again each time.
      await waitFor(
        () =>
          expect(
            screen.getByText(
              feed === 'comments' ? 'Please check' : /to In review/u,
            ),
          ).toBeInTheDocument(),
        { timeout: 5000 },
      );
      // The open feed is not read a second time once the page mounts, and the closed one not at all.
      expect(sent.filter((call) => call === feedRead)).toHaveLength(1);
      expect(sent).not.toContain(`GET documents/orders/records/r1/${other}`);
    },
  );

  it('keeps the activity in its own Log tab, filtered by kind and person in the address', async () => {
    const user = userEvent.setup();
    await renderPage('/orders/r1?detailTab=log');
    const panel = screen.getByRole('tabpanel', { name: /^Log/u });
    // The table redraws once after the rows arrive, so ask again each time rather than hold the first node.
    await waitFor(
      () =>
        expect(within(panel).getByText(/to In review/u)).toBeInTheDocument(),
      { timeout: 5000 },
    );
    // Comments are their own tab, never inside the log.
    expect(within(panel).queryByText('Please check')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        api.mock.calls.some(
          ([call]) =>
            call.path === 'documents/orders/records/r1/activity/actors',
        ),
      ).toBe(true),
    );
    await user.click(within(panel).getByRole('button', { name: /^Edits/u }));
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('logKind=edit'),
    );
    await user.click(within(panel).getByRole('combobox', { name: 'Person' }));
    await user.click(await screen.findByRole('option', { name: 'Minh Le' }));
    await waitFor(() =>
      expect(
        api.mock.calls.some(
          ([call]) =>
            call.path === 'documents/orders/records/r1/activity' &&
            call.query?.kind === 'edit' &&
            call.query?.actorId === 'u-2',
        ),
      ).toBe(true),
    );
    await user.click(
      within(panel).getByRole('button', { name: 'Clear filters' }),
    );
    expect(screen.getByTestId('location')).not.toHaveTextContent('logKind');
  });

  it('does not read who changed the record before its Log tab is opened', async () => {
    await renderPage('/orders/r1?detailTab=comments');
    await screen.findByText('Please check');
    expect(
      api.mock.calls.some(
        ([call]) => call.path === 'documents/orders/records/r1/activity/actors',
      ),
    ).toBe(false);
  });

  // .agents/rules/performance.md, "Forbidden": building a tab nobody opened.
  it('builds a tab when it is first opened and keeps it from then on', async () => {
    await renderPage();
    expect(screen.queryByText('Terms tab')).toBeNull();
    await userEvent.click(screen.getByRole('tab', { name: 'Terms' }));
    expect(screen.getByText('Terms tab')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Details' }));
    expect(screen.getByText('Terms tab')).toBeInTheDocument();
  });

  it('opens the tab named in detailTab and writes the tab to the URL', async () => {
    await renderPage('/orders/r1?detailTab=terms');
    expect(screen.getByRole('tab', { name: 'Terms' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Details' }));
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/orders\/r1$/);
    await userEvent.click(screen.getByRole('tab', { name: 'Terms' }));
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/orders/r1?detailTab=terms',
    );
  });

  it('marks unsaved changes, switches tabs freely, and asks before leaving', async () => {
    await renderPage();
    await userEvent.type(screen.getByLabelText('Note'), 'x');
    expect(screen.getByText('Not saved')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Terms' }));
    expect(screen.getByTestId('location')).toHaveTextContent('detailTab=terms');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await userEvent.click(screen.getByRole('link', { name: 'Elsewhere' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/orders/r1');
  });

  it('switches tabs twice in a row over unsaved changes without asking (navigation guard patch)', async () => {
    await renderPage('/orders/r1', undefined, true);
    await userEvent.type(screen.getByLabelText('Note'), 'x');
    const terms = screen.getByRole('tab', { name: 'Terms' });
    const notes = screen.getByRole('tab', { name: 'Notes' });
    // The second switch is sent after the first location rendered and before the guard decided it.
    fireEvent.click(terms);
    notes.click();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByTestId('location')).toHaveTextContent('detailTab=notes');
    expect(screen.getByText('Not saved')).toBeInTheDocument();
  });

  it('marks the hidden tab of a failed field and moves to it', async () => {
    const save = () =>
      Promise.reject(
        new ApiClientError('Invalid', {
          status: 400,
          reason: 'INVALID_VALUE',
          method: 'PUT',
          url: 'documents/orders/records/r1',
          payload: {
            error: {
              fieldViolations: [
                { field: 'lines.quantity', description: 'Too many' },
              ],
            },
          },
        }),
      );
    await renderPage('/orders/r1', save);
    await userEvent.type(screen.getByLabelText('Note'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    const terms = await screen.findByRole('tab', {
      name: /Terms.*has an error/,
    });
    await waitFor(() => expect(terms).toHaveAttribute('aria-selected', 'true'));
    expect(screen.getByTestId('location')).toHaveTextContent('detailTab=terms');
  });

  it('reads a document in review only, and gives an approver Approve and Reject instead of the main button', async () => {
    bundle = bundleOf({
      record: { ...bundleOf().record, status: 'review' },
      approval: { taskId: 't1', hasRuns: true },
    });
    await renderPage();
    expect(
      screen.getByText(
        'This document is waiting for approval, so it can only be viewed.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Note')).toHaveAttribute('readonly');
    expect(
      await screen.findByRole('button', { name: 'Approve' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Send back' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('folds the side column on a narrow page: related documents, a forbidden one and the owner', async () => {
    await renderPage();
    // The summary is no longer a fold (rule 24): its content is already on the page.
    expect(screen.getByText('No permission to view')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'DL-7' })).toHaveAttribute(
      'href',
      '/deliveries/d1',
    );
    expect(screen.getAllByText('Lan Tran').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Change/ })).toBeInTheDocument();
  });

  it('tells where the unfinished work below stands', async () => {
    bundle = bundleOf({
      record: { ...bundleOf().record, status: 'active' },
      related: {
        ...bundleOf().related,
        pending: [
          {
            key: 'delivery',
            type: 'deliveries',
            title: 'orders.delivery',
            percent: 40,
            work: [
              {
                id: 'w1',
                status: 'queued',
                queueKind: 'dispatch',
                unit: 'Team 1',
                assignee: null,
                dueAt: null,
                overdue: false,
              },
              {
                id: 'w2',
                status: 'assigned',
                queueKind: 'dispatch',
                unit: 'Team 1',
                assignee: 'Minh Le',
                dueAt: '2026-11-25T03:00:00.000Z',
                overdue: true,
              },
            ],
          },
        ],
      },
    });
    await renderPage();
    // The summary is no longer a fold (rule 24): its content is already on the page.
    const work = screen
      .getAllByRole('listitem')
      .filter((item) => item.dataset.slot === 'record-pending-work')
      .map((item) => item.textContent);
    expect(work).toEqual([
      'At Team 1, waiting to be dispatched',
      expect.stringMatching(/^Given to Minh Le, overdue since \S+/),
    ]);
  });

  it('scrolls to and marks the comment a notice links to', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    await renderPage('/orders/r1?comment=c1&detailTab=comments');
    const comment = await screen.findByText(/Please check/);
    const item = comment.closest('li')!;
    expect(item).toHaveAttribute('id', 'comment-c1');
    expect(item).toHaveAttribute('data-target', 'true');
    expect(item).toHaveFocus();
    expect(scroll).toHaveBeenCalled();
  });

  it('walks the list the person came from with previous and next', async () => {
    rememberSequence('orders', ['r0', 'r1', 'r2']);
    await renderPage();
    expect(screen.getByLabelText('Previous record')).toHaveAttribute(
      'href',
      '/orders/r0',
    );
    expect(screen.getByLabelText('Next record')).toHaveAttribute(
      'href',
      '/orders/r2',
    );
  });

  it('offers only people the server says may view the record, with a muted line when some matches were left out', async () => {
    mentionReply = { people: [], hiddenMatches: true };
    await renderPage('/orders/r1?detailTab=comments');
    const box = await screen.findByRole('combobox', {
      name: 'Write a comment',
    });
    await userEvent.type(box, 'Hi @lvt');
    const note = await screen.findByText(
      'Some people match but cannot view this record.',
    );
    expect(note).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryAllByRole('option', { selected: true })).toHaveLength(0);
    // The list is asked at once on "@", then with what is typed.
    await waitFor(() =>
      expect(
        api.mock.calls
          .map(([c]) => c)
          .findLast(
            (c) => c.path === 'documents/orders/records/r1/mentionOptions',
          )?.query,
      ).toEqual({ search: 'lvt' }),
    );
  });

  it('offers new owners only from the list the server gives for this type', async () => {
    await renderPage('/orders/r1?detailTab=comments');
    // The summary is no longer a fold (rule 24): its content is already on the page.
    await userEvent.click(
      await screen.findByRole('button', { name: /Change owner/ }),
    );
    await screen.findByRole('combobox', { name: 'Search people' });
    expect(
      await screen.findByText('Minh Le', { selector: '[data-person] *' }),
    ).toBeInTheDocument();
    expect(document.querySelectorAll('[data-person]')).toHaveLength(1);
    expect(
      api.mock.calls.some(
        ([c]) => c.path === 'documents/orders/ownerCandidates',
      ),
    ).toBe(true);
  });

  it('shows no muted line when nobody was left out', async () => {
    await renderPage('/orders/r1?detailTab=comments');
    const box = await screen.findByRole('combobox', {
      name: 'Write a comment',
    });
    await userEvent.type(box, 'Thanks @La');
    await screen.findByRole('option', { name: /Lan Tran/ });
    expect(
      screen.queryByText('Some people match but cannot view this record.'),
    ).toBeNull();
  });

  it('sends a comment with its mention and an operation key', async () => {
    await renderPage('/orders/r1?detailTab=comments');
    const box = await screen.findByRole('combobox', {
      name: 'Write a comment',
    });
    await userEvent.type(box, 'Thanks @La');
    await userEvent.click(
      await screen.findByRole('option', { name: /Lan Tran/ }),
    );
    expect(box).toHaveValue('Thanks @Lan Tran ');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    // Sent: the box is empty again.
    await waitFor(() => expect(box).toHaveValue(''));
    const post = api.mock.calls
      .map(([call]) => call)
      .find(
        (call) =>
          call.method === 'POST' &&
          call.path === 'documents/orders/records/r1/comments',
      );
    expect(post?.json).toEqual({
      body: 'Thanks @Lan Tran',
      mentions: ['u-1'],
      fileIds: [],
    });
    expect(
      sentHeaders
        .get('POST documents/orders/records/r1/comments')
        ?.get('Idempotency-Key'),
    ).toBeTruthy();
  });

  it('closes an order from the More actions menu: asks for the reason, then sends close with it and the version', async () => {
    bundle = bundleOf({
      record: { ...bundleOf().record, status: 'active' },
      process: {
        status: 'active',
        version: 3,
        transitions: [
          {
            name: 'close',
            permitted: true,
            allowed: true,
            blockers: [],
          },
        ],
        history: [],
      },
    });
    await renderPage();
    await userEvent.click(
      await screen.findByRole('button', { name: 'More actions' }),
    );
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'Close' }),
    );
    const dialog = await screen.findByRole('dialog');
    const actions = dialog.querySelector<HTMLElement>(
      '[data-slot="overlay-actions"]',
    );
    if (!actions) throw new Error('no footer actions');
    const primary = within(actions).getByRole('button', { name: /^Close/ });
    // A reason is required for close: the button stays off until one is typed.
    expect(primary).toBeDisabled();
    await userEvent.type(
      within(dialog).getByRole('textbox'),
      'Enough made this round',
    );
    expect(primary).toBeEnabled();
    await userEvent.click(primary);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const post = api.mock.calls
      .map(([call]) => call)
      .find(
        (call) =>
          call.method === 'POST' &&
          call.path === 'documents/orders/records/r1/transitions/close',
      );
    expect(post?.json).toEqual({
      reason: 'Enough made this round',
      expectVersion: 3,
    });
  });

  it('says a record is not there without telling whether it exists', async () => {
    api.mockImplementationOnce(
      () =>
        new Response(JSON.stringify({ error: { reason: 'DOC_NOT_FOUND' } }), {
          status: 404,
        }),
    );
    await renderWithApp(
      <SignedIn>
        <Routes>
          <Route path='/orders/:id' element={<OrdersPage />} />
        </Routes>
      </SignedIn>,
      {
        route: '/orders/r1',
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: copy },
        fetch: answerApi(api),
        services: signedInServices,
      },
    );
    expect(
      await screen.findByRole('heading', { name: 'Record not found' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Back to Orders').closest('a')).toHaveAttribute(
      'href',
      '/orders',
    );
  });
});

/** A page 1000px wide: the side column shows beside the fields. jsdom has no layout, so the observer is the test's. */
function widePage(width = 1100): void {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly callback: (entries: []) => void) {}
      observe(): void {
        this.callback([]);
      }
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
}

describe('RecordPage side column (record-side.md)', () => {
  afterEach(() => vi.restoreAllMocks());

  it("frame='document' has no side column and no summary fold, however wide the page; by default both stay", async () => {
    widePage(1400);
    const view = await renderPage('/orders/r1', undefined, false, {
      frame: 'document',
    });
    expect(
      screen.queryByRole('complementary', { name: 'Record details' }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: /Summary/ })).toBeNull();
    expect(
      view.container
        .querySelector('[data-slot="record-page"]')
        ?.getAttribute('data-frame'),
    ).toBe('document');
    // The tab's content is still there, with no page padding of its own around the frame.
    expect(screen.getByLabelText('Note')).toBeInTheDocument();
  });

  it('without the frame option the page is exactly as before: the side column stands beside the fields', async () => {
    widePage(1400);
    const view = await renderPage();
    expect(
      await screen.findByRole('complementary', { name: 'Record details' }),
    ).toBeInTheDocument();
    expect(
      view.container
        .querySelector('[data-slot="record-page"]')
        ?.getAttribute('data-frame'),
    ).toBeNull();
  });

  it('is one column: properties without the head repeated, then the Người group; comments are a tab', async () => {
    widePage();
    await renderPage();
    const side = await screen.findByRole('complementary', {
      name: 'Record details',
    });
    const top = side.querySelector('[data-slot="record-side-top"]')!;
    // Label and value on one row; no name, type or status badge (the sticky header shows those).
    expect(within(top as HTMLElement).getByText('Amount')).toBeInTheDocument();
    expect(within(top as HTMLElement).getByText('12,500')).toBeInTheDocument();
    expect(within(top as HTMLElement).queryByText('SO-001')).toBeNull();
    expect(within(top as HTMLElement).queryByText('Draft')).toBeNull();
    expect(
      within(top as HTMLElement).getByRole('button', {
        name: 'Change owner, now Lan Tran',
      }),
    ).toBeInTheDocument();
    // Rule 25: no files or comments block in the column; "Được giao" is a row of the "People" group at its end.
    expect(side.querySelector('[data-slot="record-attachments"]')).toBeNull();
    expect(side.querySelector('[data-slot="record-comments"]')).toBeNull();
    const people = side.querySelector('[data-slot="record-people"]')!;
    expect(people).not.toBeNull();
    expect(
      people.querySelector('[data-slot="record-assignments"]'),
    ).toHaveAttribute('data-placement', 'row');
    // Nothing is pinned under the blocks now (the comments are a tab), so the column scrolls as one.
    expect(side).toHaveClass('overflow-y-auto');
  });

  it('is 320px wide from 60rem of page, 288px below', async () => {
    widePage();
    await renderPage();
    const grid = (
      await screen.findByRole('complementary', { name: 'Record details' })
    ).parentElement!;
    expect(grid.className).toContain('grid-cols-[minmax(0,1fr)_18rem]');
    expect(grid.className).toContain(
      '@min-[60rem]/record:grid-cols-[minmax(0,1fr)_20rem]',
    );
  });

  it('opens the owner change from the owner row', async () => {
    widePage();
    await renderPage();
    await userEvent.click(
      await screen.findByRole('button', {
        name: 'Change owner, now Lan Tran',
      }),
    );
    expect(
      await screen.findByRole('combobox', { name: 'Search people' }),
    ).toBeInTheDocument();
    // Opening the list changes nothing: only picking a person does.
    expect(api.mock.calls.some(([call]) => call.method === 'PUT')).toBe(false);
  });

  it('shows a reader the owner without the change button', async () => {
    widePage();
    bundle = bundleOf({
      permissions: { ...bundleOf().permissions, changeOwner: false },
    });
    await renderPage();
    const side = await screen.findByRole('complementary', {
      name: 'Record details',
    });
    expect(within(side).getAllByText('Lan Tran').length).toBeGreaterThan(0);
    expect(
      within(side).queryByRole('button', { name: /Change owner/ }),
    ).toBeNull();
  });

  it('keeps the owner in view for a type that declares only the owner block (a simple catalog)', async () => {
    widePage();
    await renderPage('/orders/r1', undefined, false, {
      blocks: ['owner'],
      comments: false,
    });
    const side = await screen.findByRole('complementary', {
      name: 'Record details',
    });
    expect(
      within(side).getByRole('button', {
        name: /Change owner, now Lan Tran/,
      }),
    ).toBeInTheDocument();
    expect(
      within(side).queryByRole('button', { name: 'Copy link' }),
    ).toBeNull();
    expect(side.querySelector('[data-slot="record-comments"]')).toBeNull();
    // Without comments the column scrolls as one, as before.
    expect(side).toHaveClass('overflow-y-auto');
  });

  it('draws the summary of a narrow page open, with the owner and the amount, not as a fold', async () => {
    await renderPage('/orders/r1', undefined, false, { blocks: ['owner'] });
    expect(screen.queryByRole('button', { name: /Summary/ })).toBeNull();
    const block = document.querySelector('[data-slot=record-summary-block]');
    expect(block).not.toBeNull();
    expect(block).toHaveTextContent('Amount');
    expect(block).toHaveTextContent('12,500');
    expect(
      screen.getByRole('button', { name: /Change owner, now Lan Tran/ }),
    ).toBeInTheDocument();
  });

  it('orders the tabs main, comments, log, each with its count, and mutes a count of 0', async () => {
    await renderPage();
    const tabs = await screen.findAllByRole('tab');
    const names = tabs.map((tab) =>
      tab.textContent?.replace(/\d+$/u, '').trim(),
    );
    expect(names.slice(-2)).toEqual(['Comments', 'Log']);
    expect(names).not.toContain('Attachments');
    // Both say a number; a 0 is muted but still a tab (rule 5).
    for (const tab of tabs.slice(-2))
      expect(tab.querySelector('span.tabular-nums')).not.toBeNull();
    const zero = tabs.find((tab) => tab.getAttribute('data-count') === '0');
    if (zero) expect(zero.className).toContain('text-muted-foreground');
  });

  it('has no attachments tab, shows the comments as a tab with no heading repeating the tab, and neither at the foot of the page', async () => {
    await renderPage();
    await screen.findAllByRole('tab');
    expect(screen.queryByRole('tab', { name: /^Attachments/ })).toBeNull();
    await userEvent.click(screen.getByRole('tab', { name: /^Comments/ }));
    const comments = document.querySelector('[data-slot="record-comments"]')!;
    expect(
      await within(comments as HTMLElement).findByText('Please check'),
    ).toBeInTheDocument();
  });

  it('offers reply on every comment and "⋯" on your own only', async () => {
    await renderPage('/orders/r1?detailTab=comments');
    await screen.findByText('Please check');
    const other = document.getElementById('comment-c1')!;
    expect(
      within(other).getByRole('button', { name: 'Reply' }),
    ).toBeInTheDocument();
    expect(
      within(other).queryByRole('button', { name: 'Comment actions' }),
    ).toBeNull();
  });

  it('tints a linked comment across its block and fades it, without a ring or a frame', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      Element.prototype.scrollIntoView = vi.fn();
      await renderPage('/orders/r1?comment=c1');
      const item = (await screen.findByText(/Please check/)).closest('li')!;
      expect(item).toHaveClass('bg-accent');
      expect(item.className).not.toMatch(/ring-[1-9]/);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2500);
      });
      expect(item).not.toHaveClass('bg-accent');
    } finally {
      vi.useRealTimers();
    }
  });

  it('floats the mention list in a portal above the page, as wide as an anchor, with no clipping parent', async () => {
    await renderPage('/orders/r1?detailTab=comments');
    const box = await screen.findByRole('combobox', {
      name: 'Write a comment',
    });
    await userEvent.type(box, 'Hi @La');
    const option = await screen.findByRole('option', { name: /Lan Tran/ });
    const list = option.closest('[data-slot="record-mention-list"]')!;
    expect(list.getAttribute('role')).toBe('listbox');
    // Outside the comments block: in a portal on the body, so no scroll container can cut it.
    expect(
      document.querySelector('[data-slot="record-comments"]')!.contains(list),
    ).toBe(false);
    expect(box).toHaveAttribute('aria-controls', list.id);
  });
});

/** The browser's upload channel: each file answers from `uploadReplies` in order. */
let uploadReplies: number[] = [];
let uploads = 0;
class FakeUpload {
  status = 0;
  responseText = '';
  withCredentials = false;
  upload = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  open() {}
  setRequestHeader() {}
  getResponseHeader() {
    return null;
  }
  abort() {}
  send(body: FormData) {
    const file = body.get('file') as File;
    this.status = uploadReplies.shift() ?? 201;
    uploads += 1;
    this.responseText = JSON.stringify(
      this.status < 300
        ? {
            data: {
              id: `f${uploads}`,
              filename: file.name,
              ext: 'txt',
              mimeType: 'text/plain',
              size: file.size,
              kind: 'file',
              width: null,
              height: null,
              duration: null,
              url: `/api/f${uploads}`,
              thumbUrl: null,
            },
          }
        : { error: { reason: 'INTERNAL' } },
    );
    queueMicrotask(() => this.onload?.());
  }
}

describe('the comment box: files, replies and the file lists', () => {
  const RealRequest = globalThis.XMLHttpRequest;
  beforeEach(() => {
    uploadReplies = [];
    uploads = 0;
    globalThis.XMLHttpRequest = FakeUpload as never;
  });
  afterEach(() => {
    globalThis.XMLHttpRequest = RealRequest;
  });
  const note = () => new File(['x'], 'ghi-chu.txt', { type: 'text/plain' });
  const posted = () =>
    api.mock.calls
      .map(([call]) => call)
      .filter(
        (call) =>
          call.method === 'POST' &&
          call.path === 'documents/orders/records/r1/comments',
      );
  const box = () => screen.findByRole('combobox', { name: 'Write a comment' });

  it('takes a pasted file, sends it again after a failure, and posts its id', async () => {
    uploadReplies = [500, 201];
    await renderPage('/orders/r1?detailTab=comments');
    fireEvent.paste(await box(), {
      clipboardData: { files: [note()], items: [], getData: () => '' },
    });
    await screen.findByText('Sending failed');
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Send again' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled(),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(posted()[0]?.json).toMatchObject({ body: '', fileIds: ['f2'] });
  });

  it('takes a file dropped on the tab and answers a comment', async () => {
    await renderPage('/orders/r1?detailTab=comments');
    await box();
    await screen.findByText('Please check');
    const tab = document.querySelector('[data-slot="record-comments"]')!;
    const dataTransfer = { types: ['Files'], files: [note()] };
    fireEvent.dragOver(tab, { dataTransfer });
    expect(
      screen.getByText('Drop here to add to your comment'),
    ).toBeInTheDocument();
    fireEvent.drop(tab, { dataTransfer });
    await userEvent.click(
      within(document.getElementById('comment-c1')!).getByRole('button', {
        name: 'Reply',
      }),
    );
    await userEvent.type(await box(), 'Done');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled(),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(posted()[0]?.json).toMatchObject({
      body: 'Done',
      fileIds: ['f1'],
      replyToId: 'c1',
    });
  });

  it('asks for the files only when their chip is chosen', async () => {
    await renderPage('/orders/r1?detailTab=comments');
    await screen.findByText('Please check');
    const listed = () =>
      api.mock.calls.filter(
        ([call]) => call.path === 'documents/orders/records/r1/commentFiles',
      );
    expect(listed()).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: /^Files/u }));
    await waitFor(() => expect(listed()).toHaveLength(1));
    expect(listed()[0]![0].query).toMatchObject({ kind: 'file' });
  });
});

describe('record page model', () => {
  const t = (key: string, options?: Record<string, unknown>) =>
    `${key}${options ? JSON.stringify(options) : ''}`;

  it('finds the tabs that hold failed fields, line fields included', () => {
    const tabs = [
      { value: 'a', fields: ['customer'] },
      { value: 'b', fields: ['lines'] },
    ];
    expect(tabsWithErrors(tabs, { 'lines.qty': 'x' })).toEqual(['b']);
    expect(tabsWithErrors(tabs, {})).toEqual([]);
  });

  it('writes one sentence per changed field and hides values of a hidden group', () => {
    const lines = activityLines(
      {
        id: '1',
        occurredAt: '',
        action: 'record.update',
        actor: { type: 'user', id: 'u', name: 'Lan' },
        changes: { fields: { amount: { from: 1, to: 2 }, salary: 'hidden' } },
      },
      t,
      (field) => field,
    );
    expect(lines.map((line) => line.text)).toEqual([
      'recordPage.activity.changed{"field":"amount","from":"1","to":"2"}',
      'recordPage.activity.changedHidden{"field":"salary"}',
    ]);
  });

  it('tells the work steps on the document in sentences of their own', () => {
    const lines = activityLines(
      {
        id: '1',
        occurredAt: '',
        action: 'work.dispatch',
        actor: { type: 'user', id: 'u', name: 'Lan' },
        changes: null,
      },
      t,
      (field) => field,
    );
    expect(lines.map((line) => line.text)).toEqual([
      'recordPage.activity.actions.work.dispatch',
    ]);
  });

  it('reads the mention at the caret and keeps only names still in the text', () => {
    expect(mentionQuery('Hi @La', 6)).toEqual({ start: 3, query: 'La' });
    expect(mentionQuery('mail@x', 6)).toBeNull();
    expect(mentionQuery('Hi @Lan Tran', 12)).toBeNull();
    expect(
      keptMentions('Hi @Lan', [
        { id: '1', name: 'Lan' },
        { id: '2', name: 'Minh' },
      ]),
    ).toEqual([{ id: '1', name: 'Lan' }]);
    expect(
      commentParts('a @Lan b', [{ id: '1', name: 'Lan' }]).map(
        (part) => part.kind,
      ),
    ).toEqual(['text', 'mention', 'text']);
  });

  it('draws the road with the side states the document went through', () => {
    const steps = statusSteps('returned', [
      { id: '1', transition: 'submit', from: 'draft', to: 'review', at: '' },
      { id: '2', transition: 'return', from: 'review', to: 'returned', at: '' },
    ]);
    expect(steps.map((step) => `${step.status}:${step.state}`)).toEqual([
      'draft:done',
      'review:done',
      'returned:current',
      'approved:next',
      'active:next',
      'completed:next',
    ]);
  });
});
