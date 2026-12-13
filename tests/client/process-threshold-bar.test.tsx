// The threshold bar of "Chia theo" over a number field (storage/ui-workflow/vong-3/quy-trinh-danh-so, v4/03): a handle and
// an amount box for each threshold, the range between two of them named with who approves it, and a key moves a handle.
import { renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import { ThresholdBar } from '../../client/pages/settings/process/design-split.js';
import type {
  Draft,
  Lane,
} from '../../client/pages/settings/process/design-model.js';

const namespace = '@nocobase/process-threshold-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};

const lane = (key: string, from: number | null): Lane => ({
  key,
  active: true,
  name: '',
  isDefault: from === null,
  conditions:
    from === null ? [] : [{ field: 'amount', op: 'gte', value: from }],
  levels: [],
});

const draft: Draft = {
  field: 'amount',
  lanes: [
    lane('high', 500_000_000),
    lane('mid', 100_000_000),
    lane('rest', null),
  ],
};

describe('the threshold bar', () => {
  it('names each range with its approvers and moves a threshold with the arrow keys', async () => {
    const onThreshold = vi.fn();
    const user = userEvent.setup();
    await renderWithApp(
      <ThresholdBar
        draft={draft}
        counts={undefined}
        canEdit
        formatter={(value) => `${value / 1_000_000} million`}
        chain={(key) =>
          ({
            rest: 'Unit head',
            mid: 'Unit head › Chief accountant',
            high: 'Unit head › Chief accountant › Finance director',
          })[key] ?? ''
        }
        onThreshold={onThreshold}
        onTitle={(key) => key}
      />,
      { route: '/', namespace, namespaces },
    );
    expect(await screen.findByText('Under 100 million')).toBeInTheDocument();
    expect(screen.getByText('From 100 million')).toBeInTheDocument();
    expect(screen.getByText('From 500 million')).toBeInTheDocument();
    expect(
      screen.getByText('Unit head › Chief accountant › Finance director'),
    ).toBeInTheDocument();
    const handles = screen.getAllByRole('slider');
    expect(handles).toHaveLength(2);
    handles[0].focus();
    await user.keyboard('{ArrowRight}');
    expect(onThreshold).toHaveBeenCalledWith('mid', expect.any(Number));
    expect(onThreshold.mock.calls[0][1]).toBeGreaterThan(100_000_000);
  });
});
