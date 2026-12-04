// A row of the Inbox reaches its record in one action (.agents/rules/inbox.md, "one action away"): a notice with a page
// of its own is a real link that marks the row read; a row about a document has the document as a real link on its
// title and keeps the drawer for the decision; a row with no page opens the drawer.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import packageMetadata from '../../package.json' with { type: 'json' };
import locales from '../../client/locales/index.js';
import { InboxRowView } from '../../client/extensions/nocobase-inbox/inbox-row.tsx';
import { PaneRowView } from '../../client/extensions/nocobase-inbox/pane-row.tsx';
import {
  buildRows,
  type InboxRow,
} from '../../client/extensions/nocobase-inbox/rows.ts';

const t = (key: string): string => key;
const empty = {
  items: [],
  tasks: [],
  work: [],
  handled: [],
  doneWork: [],
  sent: [],
  t,
};
const message = (id: string, path: string | null): never =>
  ({
    id,
    deliveryId: `d${id}`,
    notificationId: `n${id}`,
    title: `Title ${id}`,
    body: `Body ${id}`,
    createdAt: new Date().toISOString(),
    ...(path ? { target: { type: 'route', path } } : {}),
  }) as never;

function show(row: InboxRow, pane = false) {
  const handlers = {
    onOpen: vi.fn(),
    onFollow: vi.fn(),
    onGo: vi.fn(),
    onCheck: vi.fn(),
    onApprove: vi.fn(),
    onChanged: vi.fn(),
  };
  void renderWithApp(
    <ul>
      {pane ? (
        <PaneRowView
          row={row}
          selected={false}
          checked={false}
          pane
          docHref={(type, id) => (type === 'customer' ? `/c/${id}` : undefined)}
          {...handlers}
        />
      ) : (
        <InboxRowView
          row={row}
          selected={false}
          checked={false}
          pane={false}
          docHref={(type, id) => (type === 'customer' ? `/c/${id}` : undefined)}
          {...handlers}
        />
      )}
    </ul>,
    {
      route: '/inbox',
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: locales },
      fetch: answerApi((() => new Response(null, { status: 404 })) as never),
    },
  );
  return handlers;
}

it('makes a notice with a page of its own a real link that marks it read when followed', async () => {
  const [row] = buildRows({
    ...empty,
    items: [message('m1', '/records/customer/c1?comment=k1')],
  });
  const handlers = show(row!);
  const link = await screen.findByRole('link', { name: /Title m1/u });
  expect(link).toHaveAttribute('href', '/records/customer/c1?comment=k1');
  expect(row!.kind).toBe('mention');
  fireEvent.click(link);
  expect(handlers.onGo).toHaveBeenCalledWith(
    row,
    '/records/customer/c1?comment=k1',
  );
  expect(handlers.onOpen).not.toHaveBeenCalled();
  // Ctrl/Cmd-click is left to the browser (a new tab); the row still counts as read.
  fireEvent.click(link, { ctrlKey: true });
  expect(handlers.onFollow).toHaveBeenCalledWith(row);
  // The desktop action column offers "Mở" to the same page, and an arrow that reads the message in the drawer.
  expect(document.querySelector('[data-action=open]')).toHaveAttribute(
    'href',
    '/records/customer/c1?comment=k1',
  );
  fireEvent.click(
    screen.getAllByRole('button', {
      name: /Show the message|Xem nội dung/u,
      hidden: true,
    })[0]!,
  );
  expect(handlers.onOpen).toHaveBeenCalledWith(row);
});

it('opens the drawer for a notice with no page', async () => {
  const [row] = buildRows({ ...empty, items: [message('m2', null)] });
  const handlers = show(row!);
  fireEvent.click(await screen.findByRole('button', { name: /Title m2/u }));
  expect(handlers.onOpen).toHaveBeenCalledWith(row);
  expect(screen.queryByRole('link', { name: /Title m2/u })).toBeNull();
});

it('gives a document row its document as a real link and keeps the drawer for the decision', async () => {
  const [row] = buildRows({
    ...empty,
    tasks: [
      {
        taskId: 't1',
        kind: 'original',
        status: 'pending',
        type: 'customer',
        typeTitle: 'Customer',
        recordId: 'r1',
        number: 'KH0001',
        round: 1,
        level: { index: 0, title: 'Head' },
        submitter: { id: 'u1', name: 'Mai' },
        delegatedFrom: null,
        addedBy: null,
        dueAt: null,
        overdue: false,
        amount: null,
        createdAt: new Date().toISOString(),
        decidedAt: null,
      } as never,
    ],
  });
  const handlers = show(row!);
  const link = await screen.findByRole('link', { name: /KH0001/u });
  expect(link).toHaveAttribute('href', '/c/r1');
  fireEvent.click(link);
  expect(handlers.onGo).toHaveBeenCalledWith(row, '/c/r1');
  fireEvent.click(screen.getAllByRole('button', { name: /KH0001/u })[0]!);
  expect(handlers.onOpen).toHaveBeenCalledWith(row);
});

it('gives a row with a page a touch-size button that reads its message, beside the row that opens the page', async () => {
  const [row] = buildRows({
    ...empty,
    items: [message('m2', '/records/customer/c1?comment=k1')],
  });
  const handlers = show(row!);
  await screen.findByRole('link', { name: /Title m2/u });
  const phonePeek = document.querySelector('[data-slot=peek-phone]');
  expect(phonePeek).not.toBeNull();
  expect(phonePeek!.getAttribute('aria-label')).toMatch(
    /Show the message|Xem nội dung/u,
  );
  expect(phonePeek!.className).toContain('size-11');
  fireEvent.click(phonePeek!);
  expect(handlers.onOpen).toHaveBeenCalledWith(row);
  expect(handlers.onFollow).not.toHaveBeenCalled();
});

it('gives a row with no page no peek button: the row itself opens the message', async () => {
  const [row] = buildRows({ ...empty, items: [message('m3', null)] });
  show(row!);
  await screen.findByText(/Title m3/u);
  expect(document.querySelector('[data-slot=peek-phone]')).toBeNull();
});

it('two-column layout: a click on a row with a page selects it into the pane, "Mở" goes to the record, no peek arrow', async () => {
  const [row] = buildRows({
    ...empty,
    items: [message('m4', '/records/customer/c1?comment=k1')],
  });
  const handlers = show(row!, true);
  fireEvent.click(await screen.findByRole('link', { name: /Title m4/u }));
  expect(handlers.onOpen).toHaveBeenCalledWith(row);
  expect(handlers.onGo).not.toHaveBeenCalled();
  expect(document.querySelector('[data-action=peek]')).toBeNull();
  const open = document.querySelector('[data-action=open]')!;
  expect(open).toHaveAttribute('href', '/records/customer/c1?comment=k1');
  fireEvent.click(open);
  expect(handlers.onGo).toHaveBeenCalledWith(
    row,
    '/records/customer/c1?comment=k1',
  );
  // Ctrl-click on the row opens a new tab and counts as read: the browser, not the pane, handles it.
  fireEvent.click(screen.getByRole('link', { name: /Title m4/u }), {
    ctrlKey: true,
  });
  expect(handlers.onFollow).toHaveBeenCalledWith(row);
  expect(handlers.onOpen).toHaveBeenCalledTimes(1);
});
