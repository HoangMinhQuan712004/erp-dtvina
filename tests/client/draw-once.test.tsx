// Guards for causes of a second draw or a late first answer that already happened once
// (.agents/rules/performance.md, "Forbidden"). Unopened tabs are guarded in record-page.test.tsx.
import { renderWithApp } from '@nocobase/app-testing/client';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { memo, useState, type ReactElement } from 'react';
import {
  MemoryRouter,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  type NavigateFunction,
} from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import {
  createSendStore,
  SendEstimateContext,
  useSendEstimate,
  useSendPreview,
} from '../../client/components/approval/send-preview.js';
import { ChoiceCombobox } from '../../client/components/choice-combobox.js';
import { KeptDrawers } from '../../client/routing/kept-drawers.js';

describe('the first question of a form', () => {
  it('goes at once; only what is typed waits', async () => {
    const asked: number[] = [];
    function Form({ typing }: { readonly typing: boolean }): null {
      // oxlint-disable-next-line react/hook-use-state
      const [store] = useState(createSendStore);
      useSendPreview(store, 'salesOrder', { note: 'a' }, undefined, typing);
      return null;
    }
    const started = Date.now();
    await renderWithApp(<Form typing={false} />, {
      fetch: () => {
        asked.push(Date.now() - started);
        return Promise.resolve(Response.json({ data: null }));
      },
    });
    await waitFor(() => expect(asked.length).toBeGreaterThan(0), {
      timeout: 300,
    });
  });
});

describe('what a form reports to its drawer', () => {
  it('does not draw the drawer again', () => {
    const store = createSendStore();
    const drawn = vi.fn();
    function Lines({ total }: { readonly total: number }): null {
      useSendEstimate({ grandTotal: total, netTotal: total });
      return null;
    }
    function Drawer({ total }: { readonly total: number }): ReactElement {
      drawn();
      return (
        <SendEstimateContext.Provider value={store.setEstimate}>
          <Lines total={total} />
        </SendEstimateContext.Provider>
      );
    }
    render(<Drawer total={5} />);
    expect(store.estimate()).toEqual({ grandTotal: 5, netTotal: 5 });
    expect(drawn).toHaveBeenCalledTimes(1);
  });
});

describe('a picker nobody touched', () => {
  it('is one button, and one press opens it', async () => {
    await renderWithApp(
      <ChoiceCombobox
        label='Unit'
        searchLabel='Find a unit'
        placeholder='Pick a unit'
        empty={() => 'No unit'}
        value={null}
        options={[{ value: 'kg', label: 'Kilogram' }]}
        onChange={() => {}}
      />,
    );
    const box = screen.getByRole('combobox', { name: 'Unit' });
    expect(box).toHaveAttribute('aria-expanded', 'false');
    // Nothing of the list, its hidden input or its popup is built yet.
    expect(document.querySelector('input')).toBeNull();
    await userEvent.click(box);
    expect(
      await screen.findByRole('option', { name: 'Kilogram' }),
    ).toBeInTheDocument();
  });
});

describe('the screen under a drawer', () => {
  it('is not drawn again when what is above it opens and closes', async () => {
    const drawn = vi.fn();
    let go: NavigateFunction;
    const Rows = memo(function Rows(): ReactElement {
      const { pathname } = useLocation();
      drawn(pathname);
      return <p>{pathname}</p>;
    });
    function List(): ReactElement {
      return (
        <KeptDrawers>
          <Rows />
          <Outlet />
        </KeptDrawers>
      );
    }
    function Form(): ReactElement {
      return <h2>{useLocation().pathname}</h2>;
    }
    function Go(): null {
      go = useNavigate();
      return null;
    }
    render(
      <MemoryRouter initialEntries={['/orders']}>
        <Go />
        <Routes>
          <Route path='/orders' element={<List />}>
            <Route path='new' element={<Form />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    drawn.mockClear();
    await act(async () => {
      await go('/orders/new');
    });
    // What is opened reads the live address.
    expect(screen.getByRole('heading')).toHaveTextContent('/orders/new');
    await act(async () => {
      await go(-1);
    });
    expect(drawn).not.toHaveBeenCalled();
  });
});
