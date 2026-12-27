import { act, fireEvent, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useRowWindow } from '../../client/components/data-table/row-window.js';

const keys = Array.from({ length: 200 }, (_, at) => String(at));

function setup(visible: boolean) {
  const wrapper = document.createElement('div');
  wrapper.checkVisibility = () => visible;
  const body = { current: document.createElement('tbody') };
  const heights = new Map<string, number>();
  return renderHook(() =>
    useRowWindow(keys, body, { current: wrapper }, heights),
  );
}

describe("the browser's find on a long table", () => {
  it.each([
    { key: 'f', ctrlKey: true },
    { key: 'F', metaKey: true },
    { key: 'F3' },
  ])('draws every row on $key', (press) => {
    const { result } = setup(true);
    expect(result.current?.to).toBeLessThan(keys.length);
    act(() => void fireEvent.keyDown(window, press));
    expect(result.current).toBeUndefined();
  });

  it('leaves a hidden table and other keys alone', () => {
    const hidden = setup(false);
    act(() => void fireEvent.keyDown(window, { key: 'f', ctrlKey: true }));
    expect(hidden.result.current).toBeDefined();
    hidden.unmount();
    const shown = setup(true);
    act(() => void fireEvent.keyDown(window, { key: 'f' }));
    expect(shown.result.current).toBeDefined();
  });
});
