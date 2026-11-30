// The two icons at the head of a report (ERPNext query_report.js, set_default_secondary_action): "Reload Report" and "Print",
// outside the ⋯ menu. A press on the first reads the report again; a press on the second opens the print view.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { useReportExport } from '../../client/components/accounting-report/report-hooks.js';
import enUS from '../../client/locales/en-US.js';
import packageMetadata from '../../package.json' with { type: 'json' };

vi.mock(
  '../../client/components/accounting-report/lazy-report-print.js',
  () => ({
    LazyReportPrintDialog: () => <div data-slot='print-dialog-stub' />,
  }),
);

const api = vi.fn(async () => new Response(null, { status: 404 }));

function Head({
  refresh,
  ready = true,
}: {
  readonly refresh?: () => void;
  readonly ready?: boolean;
}) {
  const exporter = useReportExport(
    'generalLedger',
    ready ? { from: '2026-01-01' } : null,
    'Ledger',
    {
      ...(refresh ? { refresh } : {}),
    },
  );
  return (
    <div>
      {exporter.button}
      {exporter.dialog}
    </div>
  );
}

const render = (node: React.ReactElement) =>
  renderWithApp(node, {
    route: '/r',
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
  });

describe('the icons at the head of a report', () => {
  it('shows Reload report and Print beside the menu; Reload reads the report again', async () => {
    const refresh = vi.fn();
    render(<Head refresh={refresh} />);
    const reload = await screen.findByRole('button', { name: 'Reload report' });
    expect(screen.getByRole('button', { name: 'Print' })).toBeEnabled();
    expect(document.querySelector('[data-slot="report-menu"]')).not.toBeNull();
    await userEvent.click(reload);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('opens the print view from the Print icon', async () => {
    render(<Head refresh={() => undefined} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Print' }));
    expect(
      document.querySelector('[data-slot="print-dialog-stub"]'),
    ).not.toBeNull();
  });

  it('keeps Print off while the report has no filters yet, and Reload stays', async () => {
    render(<Head refresh={() => undefined} ready={false} />);
    expect(await screen.findByRole('button', { name: 'Print' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reload report' })).toBeEnabled();
  });
});
