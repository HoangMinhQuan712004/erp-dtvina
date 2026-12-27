// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { useFootPress } from '#components/document-form/draft-foot';

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

function foot(): { node: HTMLDivElement; button: HTMLButtonElement } {
  const node = document.createElement('div');
  const button = document.createElement('button');
  node.append(button);
  document.body.append(node);
  return { node, button };
}

test('a press on the foot holds the bar back until the click is done', () => {
  vi.useFakeTimers();
  const { node, button } = foot();
  const { result } = renderHook(() => useFootPress(node));
  const atOnce = vi.fn();
  result.current(atOnce);
  expect(atOnce).toHaveBeenCalledOnce();

  button.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  const held = vi.fn();
  const calledOff = vi.fn();
  result.current(held);
  result.current(calledOff)();
  // A finger lifts before the focus moves and the click comes: lifting alone releases nothing yet.
  button.dispatchEvent(new Event('pointerup', { bubbles: true }));
  expect(held).not.toHaveBeenCalled();
  button.click();
  vi.runAllTimers();
  expect(held).toHaveBeenCalledOnce();
  expect(calledOff).not.toHaveBeenCalled();
});

test('a press that slid off the button releases on its own', () => {
  vi.useFakeTimers();
  const { node, button } = foot();
  const { result } = renderHook(() => useFootPress(node));
  button.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  const held = vi.fn();
  result.current(held);
  document.body.dispatchEvent(new Event('pointerup', { bubbles: true }));
  vi.advanceTimersByTime(500);
  expect(held).toHaveBeenCalledOnce();
});
