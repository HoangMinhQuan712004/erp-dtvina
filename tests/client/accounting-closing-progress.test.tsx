// The progress panel of a period closing voucher says what the days say (U11-B11 step 0): a voucher marked done with a paused day is
// not shown as done, the two lines of a day are one row, and "Chạy tiếp" stands beside the status.
import { screen, within } from '@testing-library/react';
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { describe, expect, it } from 'vitest';

import { ClosingProgressPanel } from '../../client/pages/accounting/closing/progress.js';
import viVN from '../../client/locales/vi-VN.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const day = (date: string, reportType: string, status: string, attempts = 0) => ({
  date,
  reportType,
  parentField: 'normalBalances',
  status,
  attempts,
});

async function show(voucherStatus: string, days: ReturnType<typeof day>[]) {
  await renderWithApp(
    <ClosingProgressPanel
      id='pcv1'
      voucherStatus={voucherStatus}
      errorMessage=''
      canChange
      onChanged={() => undefined}
    />,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: viVN },
      fetch: answerApi(() => ({
        data: {
          status: 'running',
          done: days.filter((item) => item.status === 'completed').length,
          total: days.length,
          days,
        },
      })),
    },
  );
  await screen.findByText('Tiến độ ghi sổ');
}

describe('the progress panel of a period closing voucher', () => {
  it('says paused, never done, while a day is paused, and puts "Chạy tiếp" beside that word', async () => {
    await show('completed', [
      day('2019-01-08', 'profitAndLoss', 'paused', 5),
      day('2019-01-08', 'balanceSheet', 'paused', 5),
      day('2019-01-09', 'profitAndLoss', 'queued'),
      day('2019-01-09', 'balanceSheet', 'queued'),
    ]);
    const panel = document.querySelector('[data-slot="closing-progress"]') as HTMLElement;
    await within(panel).findByText('Tạm dừng', { selector: 'span.text-sm' });
    expect(within(panel).queryByText('Đã xong')).toBeNull();
    const resume = within(panel).getByRole('button', { name: 'Chạy tiếp' });
    // Beside the status word, in the line of the title, not under the bar.
    expect(resume.parentElement?.textContent).toContain('Tạm dừng');
  });

  it('lists one row a day with both of its lines, the date as dd/mm/yyyy', async () => {
    await show('inProgress', [
      day('2019-01-08', 'profitAndLoss', 'queued'),
      day('2019-01-08', 'balanceSheet', 'queued'),
      day('2019-01-09', 'profitAndLoss', 'running'),
      day('2019-01-09', 'balanceSheet', 'queued'),
    ]);
    const rows = document.querySelectorAll('[data-slot="closing-day"]');
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('08/01/2019');
    expect(rows[0]?.textContent).not.toContain('2019-01-08');
    // Two lines with the same state are said once.
    expect(rows[0]?.textContent).toContain('Lãi lỗ / Bảng cân đối');
    expect(screen.queryByRole('button', { name: 'Chạy tiếp' })).toBeNull();
  });
});
