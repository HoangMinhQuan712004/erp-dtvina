import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  createBrowserRouter,
  Navigate,
  RouterProvider,
  useLocation,
  useNavigate,
} from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import {
  originState,
  readOrigin,
  useGoOrigin,
  useReturnOrigin,
} from '#lib/return-origin';

function Inbox() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <div>
      <p data-testid='at'>{`inbox${location.search}`}</p>
      <p data-testid='key'>{location.key}</p>
      <button
        onClick={() =>
          void navigate('/fwd/customer/7?comment=3', {
            state: originState(location, 'Hộp thư'),
          })
        }
      >
        open
      </button>
    </div>
  );
}

// The record forwarder replaces itself and keeps the state, like `pages/records/forward.tsx`.
function Forward() {
  const location = useLocation();
  return <Navigate replace to='/sales/customers/7' state={location.state} />;
}

function Record() {
  const origin = useReturnOrigin();
  const go = useGoOrigin();
  const navigate = useNavigate();
  return (
    <div>
      <p data-testid='at'>record</p>
      <p data-testid='origin'>{origin?.label ?? 'none'}</p>
      <button
        onClick={() =>
          origin ? void go(origin) : void navigate('/sales/customers')
        }
      >
        close
      </button>
    </div>
  );
}

function mount(start: string) {
  window.history.replaceState(null, '', start);
  const router = createBrowserRouter([
    { path: '/inbox', element: <Inbox /> },
    { path: '/fwd/:type/:id', element: <Forward /> },
    { path: '/sales/customers/:id', element: <Record /> },
    { path: '/sales/customers', element: <p data-testid='at'>customers</p> },
  ]);
  render(<RouterProvider router={router} />);
  return router;
}

afterEach(() => window.history.replaceState(null, '', '/'));

describe('return origin', () => {
  it('closing a record opened from the Inbox returns to the same Inbox entry', async () => {
    mount('/inbox?tab=todo&kind=mention');
    const key = screen.getByTestId('key').textContent;
    await userEvent.click(screen.getByText('open'));
    await waitFor(() =>
      expect(screen.getByTestId('at').textContent).toBe('record'),
    );
    expect(screen.getByTestId('origin').textContent).toBe('Hộp thư');
    await userEvent.click(screen.getByText('close'));
    await waitFor(() =>
      expect(screen.getByTestId('at').textContent).toBe(
        'inbox?tab=todo&kind=mention',
      ),
    );
    // The same history entry (so scroll place, tab and filters are the ones the browser's Back brings).
    expect(screen.getByTestId('key').textContent).toBe(key);
  });

  it('without an origin the record closes to its module list as before', async () => {
    mount('/sales/customers/7');
    expect(screen.getByTestId('origin').textContent).toBe('none');
    await userEvent.click(screen.getByText('close'));
    await waitFor(() =>
      expect(screen.getByTestId('at').textContent).toBe('customers'),
    );
  });

  it('ignores an origin that points outside the application', () => {
    for (const to of [
      'https://evil.example/x',
      '//evil.example/x',
      'javascript:alert(1)',
      '/\\evil.example',
      'inbox',
      '',
    ])
      expect(
        readOrigin({ origin: { to, label: 'X', idx: 1 } }),
      ).toBeUndefined();
    expect(
      readOrigin({ origin: { to: '/inbox', label: '', idx: 1 } }),
    ).toBeUndefined();
    expect(
      readOrigin({ origin: { to: '/inbox', label: 'X', idx: 'a' } }),
    ).toBeUndefined();
    expect(readOrigin(null)).toBeUndefined();
    expect(
      readOrigin({
        origin: { to: '/inbox?tab=todo', label: 'Hộp thư', idx: 0 },
      }),
    ).toEqual({
      to: '/inbox?tab=todo',
      label: 'Hộp thư',
      idx: 0,
    });
  });
});
