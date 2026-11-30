// "Báo cáo đã lưu" (F117): ERPNext's Save and Related Reports. A report saved from a report is site-wide and keeps the filters of
// the screen; a press on a related report puts its filters back; "Save report" asks for a name and posts the filters as they are.
import { renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CustomReportsMenu } from '../../client/components/accounting-report/custom-reports.js';
import enUS from '../../client/locales/en-US.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const posted: unknown[] = [];
const saved = [
  {
    id: 'r1',
    report: 'accounting.reports.aging',
    name: '[e2e] Over 60 days',
    filters: 'ageRanges=60,90&mode=detail',
  },
];

function render(apply: (filters: string) => void) {
  return renderWithApp(
    <CustomReportsMenu
      reportKey='accounting.reports.aging'
      query='mode=summary'
      apply={apply}
    />,
    {
      route: '/r',
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: async (request) => {
        const url = new URL(request.url);
        if (!url.pathname.endsWith('/accounting/customReports'))
          return new Response(null, { status: 404 });
        if (request.method === 'POST') {
          posted.push(await request.clone().json());
          return Response.json({ data: { id: 'r2', created: true } });
        }
        expect(url.searchParams.get('report')).toBe('accounting.reports.aging');
        return Response.json({ data: saved });
      },
    },
  );
}

beforeEach(() => {
  posted.length = 0;
});

describe('Saved reports', () => {
  it('lists the reports saved from this report and puts the filters of the one pressed back', async () => {
    const apply = vi.fn();
    await render(apply);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Saved reports' }),
    );
    expect(await screen.findByText('Related Reports')).toBeTruthy();
    await userEvent.click(
      await screen.findByRole('menuitem', { name: '[e2e] Over 60 days' }),
    );
    expect(apply).toHaveBeenCalledWith('ageRanges=60,90&mode=detail');
  });

  it('asks for a name and posts it with the filters of the screen', async () => {
    await render(vi.fn());
    await userEvent.click(
      await screen.findByRole('button', { name: 'Saved reports' }),
    );
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'Save report' }),
    );
    expect(await screen.findByText('Save Report')).toBeTruthy();
    const save = await screen.findByRole('button', { name: 'Save' });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    // `[` opens a key description in `type`; the name is pasted.
    await userEvent.click(screen.getByRole('textbox', { name: 'Report Name' }));
    await userEvent.paste('  [e2e] Summary  ');
    await userEvent.click(save);
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toEqual({
      report: 'accounting.reports.aging',
      name: '[e2e] Summary',
      filters: 'mode=summary',
    });
  });
});
