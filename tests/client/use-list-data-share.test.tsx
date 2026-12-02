// Views that start the same first read together share one request (the roles list was asked 3 times in 50 ms on "Cài đặt
// kế toán"); a read after a write never joins an older one (docs/design/perf-client.md, section 11).
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { announceDataChange } from '../../client/hooks/use-data-changes.js';
import { useListData } from '../../client/hooks/use-list-data.js';
import enUS from '../../client/locales/en-US.js';
import packageMetadata from '../../package.json' with { type: 'json' };

function Reader({ name }: { readonly name: string }) {
  const read = useListData<{ data: string }>('roles');
  return (
    <>
      <output data-testid={name}>{read.data?.data ?? ''}</output>
      <button onClick={read.reload}>reload {name}</button>
    </>
  );
}

const show = (ui: React.ReactElement, api: (call: ApiCall) => unknown) =>
  renderWithApp(ui, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
  });

describe('first reads of one path started together', () => {
  it('make one request and every view shows its answer', async () => {
    const api = vi.fn(() => ({ data: 'one' }));
    await show(
      <>
        <Reader name='a' />
        <Reader name='b' />
        <Reader name='c' />
      </>,
      api,
    );
    await waitFor(() =>
      expect(screen.getByTestId('c')).toHaveTextContent('one'),
    );
    expect(screen.getByTestId('a')).toHaveTextContent('one');
    expect(screen.getByTestId('b')).toHaveTextContent('one');
    expect(
      api.mock.calls.filter(([call]) => call.path === 'roles'),
    ).toHaveLength(1);
  });

  it('a reload asks the server again, even while the first read of a sibling is fresh', async () => {
    let served = 0;
    const api = vi.fn(() => ({ data: `v${++served}` }));
    await show(
      <>
        <Reader name='a' />
        <Reader name='b' />
      </>,
      api,
    );
    await waitFor(() =>
      expect(screen.getByTestId('a')).toHaveTextContent('v1'),
    );
    await userEvent.setup().click(screen.getByText('reload a'));
    await waitFor(() =>
      expect(screen.getByTestId('a')).toHaveTextContent('v2'),
    );
    expect(
      api.mock.calls.filter(([call]) => call.path === 'roles'),
    ).toHaveLength(2);
  });

  it('a view that mounts after a write is announced reads again, never the older read', async () => {
    let served = 0;
    const api = vi.fn(() => ({ data: `v${++served}` }));
    function Late() {
      const [late, setLate] = useState(false);
      return (
        <>
          <Reader name='first' />
          <button
            onClick={() => {
              announceDataChange({ scopes: ['roles'] });
              setLate(true);
            }}
          >
            write and mount
          </button>
          {late ? <Reader name='late' /> : null}
        </>
      );
    }
    await show(<Late />, api);
    // The first read is still in flight when the write is announced and the second view mounts.
    act(() => screen.getByText('write and mount').click());
    await waitFor(() =>
      expect(screen.getByTestId('late')).not.toHaveTextContent(''),
    );
    expect(
      api.mock.calls.filter(([call]) => call.path === 'roles').length,
    ).toBeGreaterThanOrEqual(2);
  });
});
