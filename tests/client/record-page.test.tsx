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
import { useState, type ReactElement } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  activityLines,
  commentParts,
  foldActivity,
  foldSystemRuns,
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
import { RouteLeaveBoundary } from '../../client/routing/route-leave-boundary.js';
import { ApiClientError } from '@nocobase/app-client';
import packageMetadata from '../../package.json' with { type: 'json' };

const copy = {
  ...enUS,
  orders: { title: 'Orders', delivery: 'Deliveries', quote: 'Quote' },
};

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
          createdAt: '2026-11-21T04:00:00.000Z',
          updatedAt: '2026-11-21T04:00:00.000Z',
          mine: true,
        },
      }),
      { status: 201, headers: { 'content-type': 'application/json' } },
    );
  if (method === 'GET' && path === 'documents/orders/records/r1/activity')
    return { data: { items: activity, nextCursor: null } };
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
  if (method === 'GET' && path === 'documents/orders/records/r1/ownerOptions')
    return {
      data: [{ id: 'u-2', name: 'Minh Le', email: 'minh@example.test' }],
      meta: { hiddenMatches: true },
    };
  if (method === 'GET' && path === 'documents/orders/records/r1/mentionOptions')
    return { data: mentionReply };
  if (
    method === 'GET' &&
    path.startsWith('documents/orders/records/r1/attachments')
  )
    return { data: { items: [] } };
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
}: {
  readonly save?: () => Promise<void>;
  readonly notesTab?: boolean;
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
) {
  const view = await renderWithApp(
    <RouteLeaveBoundary hidden={false}>
      <Probe />
      <Link to='/elsewhere'>Elsewhere</Link>
      <Routes>
        <Route
          path='/orders/:id'
          element={<OrdersPage save={save} notesTab={notesTab} />}
        />
        <Route path='/elsewhere' element={<p>Another page</p>} />
      </Routes>
    </RouteLeaveBoundary>,
    {
      route,
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: copy },
      fetch: recordingFetch,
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
    ).toEqual(['Details', 'Terms', 'Log']);
    expect(await screen.findByText('Please check')).toBeInTheDocument();
    expect(screen.getByText('@Lan Tran')).toBeInTheDocument();
    expect(
      await screen.findByText('moved the status from Draft to In review', {
        exact: false,
      }),
    ).toBeInTheDocument();
    // A field of a group the viewer may not see: the fact, not the values.
    expect(
      screen.getByText('changed salary', { exact: false }),
    ).toBeInTheDocument();
    const reads = api.mock.calls.map(([call]) => `${call.method} ${call.path}`);
    expect(
      reads.filter((read) => read === 'GET documents/orders/records/r1/page'),
    ).toHaveLength(1);
    expect(reads).not.toContain('GET documents/orders/records/r1');
  });

  it('asks for the first comments and activity together with the bundle, not after it (perf-client.md Q1)', async () => {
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
      <Routes>
        <Route path='/orders/:id' element={<OrdersPage />} />
      </Routes>,
      {
        route: '/orders/r1',
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: copy },
        fetch: holdingFetch,
      },
    );
    await waitFor(() =>
      expect(sent).toEqual(
        expect.arrayContaining([
          'GET documents/orders/records/r1/page',
          'GET documents/orders/records/r1/comments',
          'GET documents/orders/records/r1/activity',
        ]),
      ),
    );
    // All three left while the bundle was still held: one round trip instead of two.
    expect(
      screen.queryByRole('heading', { level: 1, name: 'SO-001' }),
    ).toBeNull();
    expect(sent.slice(0, 3)).toEqual([
      'GET documents/orders/records/r1/page',
      'GET documents/orders/records/r1/comments',
      'GET documents/orders/records/r1/activity',
    ]);
    releaseBundle();
    await screen.findByRole('heading', { level: 1, name: 'SO-001' });
    expect(await screen.findByText('Please check')).toBeInTheDocument();
    expect(
      await screen.findByText('moved the status from Draft to In review', {
        exact: false,
      }),
    ).toBeInTheDocument();
    // The feeds are not read a second time once the page mounts.
    expect(
      sent.filter(
        (call) => call === 'GET documents/orders/records/r1/comments',
      ),
    ).toHaveLength(1);
    expect(
      sent.filter(
        (call) => call === 'GET documents/orders/records/r1/activity',
      ),
    ).toHaveLength(1);
  });

  it('keeps the activity in its own Log tab, filtered by kind and person in the address', async () => {
    const user = userEvent.setup();
    await renderPage('/orders/r1?detailTab=log');
    const panel = screen.getByRole('tabpanel', { name: 'Log' });
    expect(
      await within(panel).findByText(
        'moved the status from Draft to In review',
        {
          exact: false,
        },
      ),
    ).toBeInTheDocument();
    // Comments stay under the tabs, never inside the log.
    expect(within(panel).queryByText('Please check')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        api.mock.calls.some(
          ([call]) =>
            call.path === 'documents/orders/records/r1/activity/actors',
        ),
      ).toBe(true),
    );
    await user.click(within(panel).getByRole('combobox', { name: 'Kind' }));
    await user.click(await screen.findByRole('option', { name: 'Approval' }));
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        'logKind=approval',
      ),
    );
    await user.click(within(panel).getByRole('combobox', { name: 'Done by' }));
    await user.click(await screen.findByRole('option', { name: 'Minh Le' }));
    await waitFor(() =>
      expect(
        api.mock.calls.some(
          ([call]) =>
            call.path === 'documents/orders/records/r1/activity' &&
            call.query?.kind === 'approval' &&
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
    await renderPage();
    await screen.findByText('Please check');
    expect(
      api.mock.calls.some(
        ([call]) => call.path === 'documents/orders/records/r1/activity/actors',
      ),
    ).toBe(false);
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
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('folds the side column on a narrow page: related documents, a forbidden one and the owner', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: /Summary/ }));
    expect(screen.getByText('No permission to view')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'DL-7' })).toBeInTheDocument();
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
    await userEvent.click(screen.getByRole('button', { name: /Summary/ }));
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
    await renderPage('/orders/r1?comment=c1');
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
    await renderPage();
    const box = await screen.findByRole('combobox', {
      name: 'Write a comment',
    });
    await userEvent.type(box, 'Hi @lvt');
    const note = await screen.findByText(
      'Some people match but cannot view this record.',
    );
    expect(note).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryAllByRole('option', { selected: true })).toHaveLength(0);
    const call = api.mock.calls
      .map(([c]) => c)
      .find((c) => c.path === 'documents/orders/records/r1/mentionOptions');
    expect(call?.query).toEqual({ search: 'lvt' });
  });

  it('offers new owners from the record’s own list, with a muted line when some would not see it', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: /Summary/ }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Change' }),
    );
    await userEvent.click(
      await screen.findByRole('combobox', { name: 'New owner' }),
    );
    await screen.findByRole('option', { name: /Minh Le/ });
    expect(
      await screen.findByText(
        'Some people match but would not be able to view this record.',
      ),
    ).toBeInTheDocument();
    expect(
      api.mock.calls.some(
        ([c]) => c.path === 'documents/orders/records/r1/ownerOptions',
      ),
    ).toBe(true);
  });

  it('shows no muted line when nobody was left out', async () => {
    await renderPage();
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
    await renderPage();
    const box = await screen.findByRole('combobox', {
      name: 'Write a comment',
    });
    await userEvent.type(box, 'Thanks @La');
    await userEvent.click(
      await screen.findByRole('option', { name: /Lan Tran/ }),
    );
    expect(box).toHaveValue('Thanks @Lan Tran ');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('Thanks');
    const post = api.mock.calls
      .map(([call]) => call)
      .find(
        (call) =>
          call.method === 'POST' &&
          call.path === 'documents/orders/records/r1/comments',
      );
    expect(post?.json).toEqual({ body: 'Thanks @Lan Tran', mentions: ['u-1'] });
    expect(
      sentHeaders
        .get('POST documents/orders/records/r1/comments')
        ?.get('Idempotency-Key'),
    ).toBeTruthy();
  });

  it('says a record is not there without telling whether it exists', async () => {
    api.mockImplementationOnce(
      () =>
        new Response(JSON.stringify({ error: { reason: 'DOC_NOT_FOUND' } }), {
          status: 404,
        }),
    );
    await renderWithApp(
      <Routes>
        <Route path='/orders/:id' element={<OrdersPage />} />
      </Routes>,
      {
        route: '/orders/r1',
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: copy },
        fetch: answerApi(api),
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

  it('folds one person repeating one action in a burst, and runs of automatic steps', () => {
    const row = (
      id: string,
      actor: string | null,
      action: string,
      seconds: number,
    ): RecordActivity => ({
      id,
      occurredAt: new Date(
        Date.UTC(2026, 10, 21, 3) - seconds * 1000,
      ).toISOString(),
      action,
      actor: actor
        ? { type: 'user', id: actor, name: actor }
        : { type: 'system', id: null, name: null },
      changes: null,
    });
    const folded = foldActivity([
      row('1', 'lan', 'record.attach', 0),
      row('2', 'lan', 'record.attach', 5),
      row('3', 'lan', 'record.attach', 20),
      row('4', 'minh', 'record.attach', 25),
      row('5', null, 'record.transition', 26),
      row('6', null, 'record.transition', 27),
      row('7', null, 'record.transition', 28),
      row('8', 'lan', 'record.update', 30),
      // Two minutes later: its own line.
      row('9', 'lan', 'record.update', 200),
    ]);
    expect(
      folded.map((entry) =>
        entry.kind === 'row'
          ? entry.item.id
          : `${entry.kind}:${entry.items.map((item) => item.id).join('')}`,
      ),
    ).toEqual(['repeat:123', '4', 'run:567', '8', '9']);
  });

  it('folds runs of three or more system rows', () => {
    const row = (id: string, type: string): RecordActivity => ({
      id,
      occurredAt: '',
      action: 'record.transition',
      actor: { type, id: null, name: null },
      changes: null,
    });
    const folded = foldSystemRuns([
      row('1', 'user'),
      row('2', 'system'),
      row('3', 'system'),
      row('4', 'system'),
      row('5', 'user'),
    ]);
    expect(folded.map((entry) => entry.kind)).toEqual(['row', 'run', 'row']);
    expect(
      foldSystemRuns([row('1', 'system'), row('2', 'system')]).map(
        (entry) => entry.kind,
      ),
    ).toEqual(['row', 'row']);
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
