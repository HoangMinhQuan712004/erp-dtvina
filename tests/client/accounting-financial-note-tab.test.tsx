// The Thuyết minh (B09) tab of a record (docs/design/accounting-fields/bctc-bo-sung.md 2.3): the form as the circular lays it out, the ledger's
// figures read only, a typed figure and a typed part saved when the box loses focus with the version the screen saw, the Cộng that follows
// the figure, the check that warns, and a final note that cannot be typed in. Against answered `/api/accounting/notes/*` responses.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import { FINANCIAL_NOTE_TABS } from '../../client/pages/accounting/notes/note-tab.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const LOAD = { timeout: 10_000 };
const namespace = packageMetadata.name;
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};

const row = (
  order: number,
  type: string,
  name: string | null,
  table: string | null = null,
) => ({ order, type, level: 2, number: null, name, table, cols: 0 });
const line = (
  key: string,
  r: ReturnType<typeof row>,
  cells: [number | null, 'auto' | 'manual' | 'total'][],
  typedName = false,
  name: string | null = null,
) => ({
  key,
  row: r,
  name,
  typedName,
  cells: cells.map(([value, source]) => ({ value, source })),
});

function view(options: {
  state?: 'draft' | 'final';
  version?: number;
  typed?: number | null;
  checks?: unknown[];
}) {
  const typed = options.typed ?? null;
  return {
    data: {
      note: {
        id: 'n1',
        name: 'B09-DNSN 2026',
        formKey: 'b09dnsn',
        form: 'B09-DNSN',
        state: options.state ?? 'draft',
        version: options.version ?? 1,
        finalizedAt: null,
      },
      tables: [
        {
          id: 'IV.1',
          title: '1. Tiền',
          firstColumn: null,
          columns: ['Cuối năm', 'Đầu năm'],
        },
      ],
      rows: [
        line('1', row(1, 'section', 'I. Đặc điểm'), []),
        line('2', row(2, 'part', '1. Hình thức sở hữu vốn.'), []),
        line('12', row(12, 'tableTitle', '1. Tiền', 'IV.1'), []),
        line('13', row(13, 'tableRow', '- Tiền mặt', 'IV.1'), [
          [1_000_000, 'auto'],
          [400_000, 'auto'],
        ]),
        line(
          '18',
          row(18, 'tableRow', '(Chi tiết)', 'IV.1'),
          [
            [typed, 'manual'],
            [null, 'manual'],
          ],
          true,
        ),
        line('16', row(16, 'tableTotal', 'Cộng', 'IV.1'), [
          [1_000_000 + (typed ?? 0), 'total'],
          [400_000, 'total'],
        ]),
      ],
      texts: { '2': 'Công ty TNHH' },
      comparison: 'priorNote',
      checks: options.checks ?? [],
    },
  };
}

function Probe({ update }: { update: boolean }): ReactElement {
  const tab = FINANCIAL_NOTE_TABS((key) => key)[0];
  const page = {
    bundle: { record: { id: 'n1' }, permissions: { update } },
    reload: () => {},
  };
  return (
    <>{typeof tab.content === 'function' ? tab.content(page as never) : null}</>
  );
}

async function render(answer: (call: ApiCall) => unknown, update = true) {
  const calls: ApiCall[] = [];
  const user = userEvent.setup();
  await renderWithApp(<Probe update={update} />, {
    route: '/',
    namespace,
    namespaces,
    fetch: answerApi((call) => {
      calls.push(call);
      const answered = answer(call);
      return answered !== undefined
        ? answered
        : new Response(null, { status: 404 });
    }),
  });
  return { calls, user };
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the notes tab', () => {
  it('draws the form, saves a typed figure and part with the version it saw, and the Cộng follows', async () => {
    let typed: number | null = null;
    let version = 1;
    const puts: ApiCall[] = [];
    const { user } = await render((call) => {
      if (call.path === 'accounting/notes/n1' && call.method === 'GET')
        return view({ typed, version });
      if (call.method === 'PUT') {
        puts.push(call);
        const body = call.json as { amount?: number };
        if (body.amount !== undefined) typed = body.amount;
        version += 1;
        return { data: { version } };
      }
      return undefined;
    });
    expect(await screen.findByText('I. Đặc điểm', {}, LOAD)).toBeTruthy();
    // The ledger's figures are read only; the line the person names is a box.
    expect(screen.getByText('- Tiền mặt')).toBeTruthy();
    expect(screen.queryByLabelText('- Tiền mặt Cuối năm')).toBeNull();
    // A typed figure: saved on blur, with the version of the note the screen showed.
    const box = await screen.findByLabelText('(Chi tiết) Cuối năm');
    await user.click(box);
    await user.type(box, '1.500.000');
    await user.tab();
    await waitFor(() => expect(puts.length).toBe(1), LOAD);
    expect(puts[0].path).toBe('accounting/notes/n1/cell');
    expect(puts[0].json).toEqual({
      rowKey: '18',
      column: 0,
      amount: 1_500_000,
      version: 1,
    });
    // The read after the write brings the new Cộng.
    const total = (await screen.findByText('Cộng')).closest('tr')!;
    await waitFor(
      () => expect(within(total).getByText('2,500,000')).toBeTruthy(),
      LOAD,
    );
    // A typed part, saved at the new version.
    const text = screen.getByLabelText('1. Hình thức sở hữu vốn.');
    await user.clear(text);
    await user.type(text, 'Công ty cổ phần');
    await user.tab();
    await waitFor(() => expect(puts.length).toBe(2), LOAD);
    expect(puts[1].path).toBe('accounting/notes/n1/text');
    expect(puts[1].json).toEqual({
      part: 2,
      text: 'Công ty cổ phần',
      version: 2,
    });
  });

  it('warns about a total that disagrees with the statements, and a final note has no box to type in', async () => {
    const { calls } = await render((call) => {
      if (call.method === 'GET')
        return view({
          state: 'final',
          typed: 5,
          checks: [
            { table: 'IV.1', label: 'Cộng', column: 0, note: 5, statement: 0 },
          ],
        });
      return undefined;
    });
    expect(await screen.findByRole('alert', {}, LOAD)).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Cuối năm');
    expect(screen.queryByLabelText('(Chi tiết) Cuối năm')).toBeNull();
    expect(screen.queryByLabelText('1. Hình thức sở hữu vốn.')).toBeNull();
    expect(screen.getByText('Reopen')).toBeTruthy();
    expect(calls.some((call) => call.method === 'PUT')).toBe(false);
  });

  it('shows no buttons to a viewer who may not change the record', async () => {
    await render(
      (call) => (call.method === 'GET' ? view({}) : undefined),
      false,
    );
    expect(await screen.findByText('I. Đặc điểm', {}, LOAD)).toBeTruthy();
    expect(screen.queryByText('Finalize notes')).toBeNull();
    expect(screen.queryByLabelText('(Chi tiết) Cuối năm')).toBeNull();
  });
});
