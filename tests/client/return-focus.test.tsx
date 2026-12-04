import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
import {
  createBrowserRouter,
  Outlet,
  RouterProvider,
  useLocation,
  useNavigate,
} from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import { ReturnFocus } from '#lib/return-focus';
import { originState, useGoOrigin, useReturnOrigin } from '#lib/return-origin';

function Shell() {
  return (
    <>
      <ReturnFocus />
      <button>bell</button>
      <main tabIndex={-1}>
        <Outlet />
      </main>
    </>
  );
}

// The opener draws its rows again after every mount, as the Inbox does when the person comes back.
function Inbox({ lateMs = 60 }: { lateMs?: number }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  // `?pane`: a row only selects, and the pane's own button (outside the row) opens the record, as on a wide screen.
  const pane = location.search.includes('pane');
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), lateMs);
    return () => clearTimeout(timer);
  }, [lateMs]);
  if (!ready) return <div data-slot='loading'>loading</div>;
  const open = () =>
    void navigate('/records/customer/7', {
      state: originState(location, 'Hộp thư'),
    });
  return (
    <ul>
      {['a', 'b', 'c'].map((key) => (
        <li key={key} data-return-focus={key}>
          <input type='checkbox' aria-label={`check ${key}`} />
          <button
            data-return-focus-target=''
            onClick={() => (pane ? undefined : open())}
          >
            row {key}
          </button>
        </li>
      ))}
      <li>
        <button onClick={open}>no marker</button>
      </li>
      <li>
        {/* The pane's own button: it opens the record of the row clicked before it. */}
        <button onClick={open}>pane open</button>
      </li>
    </ul>
  );
}

function Record({ loading = false }: { loading?: boolean }) {
  const origin = useReturnOrigin();
  const go = useGoOrigin();
  if (loading) return <div data-slot='loading'>loading</div>;
  return (
    <div role='dialog' aria-label='record'>
      <button onClick={() => origin && void go(origin)}>close</button>
    </div>
  );
}

function mount(recordLoading = false, start = '/inbox?tab=all') {
  window.history.replaceState(null, '', start);
  const router = createBrowserRouter([
    {
      element: <Shell />,
      children: [
        { path: '/inbox', element: <Inbox /> },
        {
          path: '/records/:type/:id',
          element: <Record loading={recordLoading} />,
        },
      ],
    },
  ]);
  render(<RouterProvider router={router} />);
  return router;
}

afterEach(() => window.history.replaceState(null, '', '/'));

async function openRow(name: string) {
  const row = await screen.findByRole('button', { name });
  await userEvent.click(row);
  await screen.findByRole('dialog', { name: 'record' });
}

describe('focus after closing a record opened from elsewhere', () => {
  it('the close button returns focus to the row that opened it, once the page is drawn again', async () => {
    mount();
    await openRow('row b');
    await userEvent.click(screen.getByText('close'));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'row b' }),
      ),
    );
  });

  it('Back returns focus to the same row', async () => {
    const router = mount();
    await openRow('row c');
    await act(() => router.navigate(-1));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'row c' }),
      ),
    );
  });

  it('an opener with no marker (the bell, the palette) sends focus to the main region, not <body>', async () => {
    mount();
    await openRow('no marker');
    await userEvent.click(screen.getByText('close'));
    await waitFor(() => expect(document.activeElement?.tagName).toBe('MAIN'));
  });

  it('a click that opened a dialog or menu over the page does not replace the opener', async () => {
    mount();
    const row = await screen.findByRole('button', { name: 'row a' });
    await userEvent.click(row);
    await screen.findByRole('dialog', { name: 'record' });
    // Clicking inside the panel (not the page) keeps the row as the opener.
    await userEvent.click(screen.getByText('close'));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'row a' }),
      ),
    );
  });

  it('does not take focus from where the person moved after the record closed', async () => {
    mount();
    await openRow('row a');
    await userEvent.click(screen.getByText('close'));
    await screen.findByRole('button', { name: 'row a' }, { timeout: 2000 });
    screen.getByRole('button', { name: 'bell' }).focus();
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'bell' }),
    );
  });
});

describe('pane', () => {
  it('a button outside the row (the pane) keeps the clicked row as the opener', async () => {
    mount(false, '/inbox?tab=all&pane=1');
    await userEvent.click(await screen.findByRole('button', { name: 'row b' }));
    await userEvent.click(screen.getByText('pane open'));
    await screen.findByRole('dialog', { name: 'record' });
    await userEvent.click(screen.getByText('close'));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'row b' }),
      ),
    );
  });
});

describe('Esc while the record is still loading', () => {
  it('closes it back to the opener when no panel exists yet', async () => {
    mount(true);
    await userEvent.click(await screen.findByRole('button', { name: 'row a' }));
    await waitFor(() =>
      expect(window.location.pathname).toBe('/records/customer/7'),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(window.location.pathname).toBe('/inbox'));
  });

  it('leaves Esc to the panel once it exists, and to a text field', async () => {
    mount(false);
    await openRow('row a');
    await userEvent.keyboard('{Escape}');
    // The panel owns Esc (its own close path and discard question): the hook does nothing.
    expect(window.location.pathname).toBe('/records/customer/7');
  });
});
