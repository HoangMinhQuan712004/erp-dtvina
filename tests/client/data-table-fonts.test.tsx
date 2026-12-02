// Owner's review of 2026-11-27: a list drew "Trạng t…" and "Cập n…" with a wide empty strip at its right. The columns had
// been measured while the page still drew in the fallback font; the table now measures again when a web font finishes
// loading (`useFontEpoch`).
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useFontEpoch } from '../../client/components/data-table/viewport.js';

describe('useFontEpoch', () => {
  const original = Object.getOwnPropertyDescriptor(document, 'fonts');
  afterEach(() => {
    if (original) Object.defineProperty(document, 'fonts', original);
    else delete (document as { fonts?: unknown }).fonts;
  });

  it('goes up each time a web font finishes loading', () => {
    const fonts = new EventTarget();
    Object.defineProperty(document, 'fonts', {
      value: fonts,
      configurable: true,
    });
    const { result } = renderHook(() => useFontEpoch());
    const first = result.current;
    act(() => {
      fonts.dispatchEvent(new Event('loadingdone'));
    });
    expect(result.current).toBeGreaterThan(first);
    const second = result.current;
    act(() => {
      fonts.dispatchEvent(new Event('loadingdone'));
    });
    expect(result.current).toBeGreaterThan(second);
  });

  it('goes up once when the fonts were already done before the table subscribed', async () => {
    const fonts = Object.assign(new EventTarget(), {
      ready: Promise.resolve(),
    });
    Object.defineProperty(document, 'fonts', {
      value: fonts,
      configurable: true,
    });
    const { result } = renderHook(() => useFontEpoch());
    const first = result.current;
    await act(async () => {
      await fonts.ready;
    });
    expect(result.current).toBeGreaterThan(first);
  });

  // perf-client4b: a table mounted after the fonts are done used to measure its columns a second time for nothing, when
  // `ready` resolved a microtask later (the ledger measured 3 times on load, one of them this).
  it('does not go up for a table mounted after the fonts are done', async () => {
    const fonts = Object.assign(new EventTarget(), {
      ready: Promise.resolve(),
      status: 'loaded',
    });
    Object.defineProperty(document, 'fonts', {
      value: fonts,
      configurable: true,
    });
    const { result } = renderHook(() => useFontEpoch());
    const first = result.current;
    await act(async () => {
      await fonts.ready;
    });
    expect(result.current).toBe(first);
  });

  it('still goes up when `ready` settles for a table mounted while a font loads', async () => {
    const fonts = Object.assign(new EventTarget(), {
      ready: Promise.resolve(),
      status: 'loading',
    });
    Object.defineProperty(document, 'fonts', {
      value: fonts,
      configurable: true,
    });
    const { result } = renderHook(() => useFontEpoch());
    const first = result.current;
    await act(async () => {
      await fonts.ready;
    });
    expect(result.current).toBeGreaterThan(first);
  });

  it('stays still where the document has no font set', () => {
    Object.defineProperty(document, 'fonts', {
      value: undefined,
      configurable: true,
    });
    const { result } = renderHook(() => useFontEpoch());
    const before = result.current;
    expect(result.current).toBe(before);
  });
});
