// perf-client.md (2026-12-02): rows of a report that name the same project or dimension share one lookup. The general ledger
// asked for the same project once per row (4 identical requests in the same 50 ms); now one request answers every row.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';

import { DimensionColumnText } from '../../client/pages/accounting/reports/dimension-cell.js';
import enUS from '../../client/locales/en-US.js';

const namespace = '@nocobase/option-names-lookup-test';
const options = {
  namespace,
  namespaces: { [namespace]: { 'en-US': async () => ({ default: enUS }) } },
};

const api = vi.fn(({ path }: { readonly path: string }) => {
  if (path.startsWith('accounting/reports/dimensionOptions/'))
    return { data: [{ id: 'p-lookup-1', number: 'P1', name: 'Hanoi project' }] };
  return new Response(null, { status: 404 });
});

function Rows({ count }: { readonly count: number }): ReactElement {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} data-testid='row'>
          <DimensionColumnText
            source='accounting/reports/dimensionOptions/project'
            id='p-lookup-1'
          />
        </div>
      ))}
    </>
  );
}

beforeEach(() => {
  api.mockClear();
});

describe('the name of a project shown on many rows', () => {
  it('is asked for once and shown on every row', async () => {
    renderWithApp(<Rows count={4} />, { ...options, fetch: answerApi(api) });
    await waitFor(() => expect(screen.getAllByText('P1 Hanoi project')).toHaveLength(4));
    const lookups = api.mock.calls.filter(([request]) =>
      request.path.includes('dimensionOptions/project'),
    );
    expect(lookups).toHaveLength(1);
  });
});
