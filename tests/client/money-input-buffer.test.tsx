// perf-client.md (2026-12-02): an amount box tells the form once typing pauses, on leaving the box and before Ctrl S, so a
// voucher of twenty lines does not redraw on every key. The form still ends with the number typed, and always through the
// newest handler.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState, type ReactElement } from 'react';

import { BUFFERED_COMMIT_MS } from '../../client/hooks/use-buffered-commit.js';
import { NumberCell } from '../../client/pages/accounting/invoices/number-cell.js';

function Host({ seen }: { readonly seen: (value: string) => void }): ReactElement {
  const [value, setValue] = useState('');
  return (
    <>
      <NumberCell
        label='amount'
        unit='money'
        value={value}
        onChange={(next) => {
          seen(next);
          setValue(next);
        }}
      />
      <span data-testid='held'>{value}</span>
      <button type='button'>other</button>
    </>
  );
}

describe('buffered amount boxes', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shows each key at once and tells the form once, after the pause, with the last number', () => {
    const seen = vi.fn();
    render(<Host seen={seen} />);
    const box = screen.getByLabelText('amount') as HTMLInputElement;
    fireEvent.focus(box);
    for (const text of ['1', '12', '123']) fireEvent.change(box, { target: { value: text } });
    expect(box.value).toBe('123');
    expect(seen).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(BUFFERED_COMMIT_MS + 1));
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen).toHaveBeenCalledWith('123');
    expect(screen.getByTestId('held').textContent).toBe('123');
  });

  it('tells the form before the focus leaves, so the next box starts from an up-to-date form', () => {
    const seen = vi.fn();
    render(<Host seen={seen} />);
    const box = screen.getByLabelText('amount') as HTMLInputElement;
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: '45' } });
    fireEvent.blur(box);
    expect(seen).toHaveBeenCalledWith('45');
    expect(screen.getByTestId('held').textContent).toBe('45');
    // Nothing is told twice by the timer left over.
    act(() => void vi.advanceTimersByTime(BUFFERED_COMMIT_MS * 3));
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('tells the form, drawn, before Ctrl S is read by a listener outside the box', () => {
    const seen = vi.fn();
    render(<Host seen={seen} />);
    const box = screen.getByLabelText('amount') as HTMLInputElement;
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: '7' } });
    fireEvent.keyDown(box, { key: 's', ctrlKey: true });
    expect(seen).toHaveBeenCalledWith('7');
    expect(screen.getByTestId('held').textContent).toBe('7');
  });

  it('drops a held number when the box goes away', () => {
    const seen = vi.fn();
    const { unmount } = render(<Host seen={seen} />);
    const box = screen.getByLabelText('amount') as HTMLInputElement;
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: '9' } });
    unmount();
    act(() => void vi.advanceTimersByTime(BUFFERED_COMMIT_MS * 3));
    expect(seen).not.toHaveBeenCalled();
  });
});
