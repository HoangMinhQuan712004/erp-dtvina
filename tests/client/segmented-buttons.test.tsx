// docs/design/lam-lai-5-module.md, "Phần chung": choosing one of a few is a row of joined buttons, never a pill, whose
// outer corners take --radius-control (owner defect 2026-12-12: square corners looked sharp),
// and the five circled settings modules draw no head block under the common tab strip.
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SegmentedButtons } from '../../client/components/segmented-buttons.js';
import { PAGE_TABS } from '../../client/lib/page-tabs.js';

describe('SegmentedButtons', () => {
  it('is a radio group with one selected button, rounded outer corners, and reports a choice', async () => {
    const onChange = vi.fn();
    render(
      <SegmentedButtons
        value='always'
        ariaLabel='Duyệt khi'
        onChange={onChange}
        options={[
          { value: 'always', label: 'Luôn' },
          { value: 'when', label: 'Khi…' },
        ]}
      />,
    );
    const group = screen.getByRole('radiogroup', { name: 'Duyệt khi' });
    expect(screen.getByRole('radio', { name: 'Luôn' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Khi…' })).not.toBeChecked();
    const labels = Array.from(group.querySelectorAll('label'));
    // The outer ends are rounded like every control, the join between buttons is straight.
    for (const label of labels) {
      expect(label.className).toContain(
        'first:rounded-l-[var(--radius-control)]',
      );
      expect(label.className).toContain(
        'last:rounded-r-[var(--radius-control)]',
      );
    }
    await userEvent.click(screen.getByText('Khi…'));
    expect(onChange).toHaveBeenCalledWith('when');
  });
});

describe('the common strips without a head block', () => {
  it('are Quy trình duyệt, In ấn, Tình trạng hệ thống and AI', () => {
    expect(
      PAGE_TABS.filter((strip) => strip.headless).map((strip) => strip.key),
    ).toEqual(['print', 'process', 'system', 'ai']);
  });
});
