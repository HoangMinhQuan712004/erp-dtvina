// The UI audit's rule 36 check (scripts/ui-audit/checks/strip.ts, narrowHead): the main title and its status chip stand on one line
// from 480px. The code over the title ("Mặt hàng K2U-F1", "Phiếu kho" over a number) is a small line above and is not measured.
// jsdom has no layout, so each rectangle is set by hand.
import { describe, expect, it } from 'vitest';

import { narrowHead } from '../../scripts/ui-audit/checks/strip.ts';
import type { CheckContext, H } from '../../scripts/ui-audit/checks/helpers.ts';

function rect(top: number, left = 0, width = 100, height = 24): DOMRect {
  return {
    top,
    left,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

function build(chipTop: number) {
  document.body.innerHTML = `
    <div data-slot="record-header">
      <p><span data-slot="record-code">K2U-F1</span></p>
      <h1>Cà phê</h1>
      <span data-slot="badge">Đang dùng</span>
    </div>`;
  const q = (selector: string) =>
    document.body.querySelector<HTMLElement>(selector)!;
  q('[data-slot=record-header]').getBoundingClientRect = () =>
    rect(0, 0, 800, 90);
  Object.defineProperty(q('[data-slot=record-header]'), 'scrollWidth', {
    value: 800,
    configurable: true,
  });
  Object.defineProperty(q('[data-slot=record-header]'), 'clientWidth', {
    value: 800,
    configurable: true,
  });
  q('[data-slot=record-code]').getBoundingClientRect = () => rect(10);
  q('h1').getBoundingClientRect = () => rect(30);
  q('[data-slot=badge]').getBoundingClientRect = () => rect(chipTop, 300, 80);
}

function fakeH(): H {
  return {
    scope: document.body,
    visible: () => true,
    all2: (selector: string) =>
      Array.from(document.body.querySelectorAll<HTMLElement>(selector)),
    collapse: (list: unknown[]) => list,
    make: (rule: string, check: string, msg: string, el: Element) => ({
      rule,
      check,
      msg,
      selector: el.tagName,
      path: '',
      rect: { x: 0, y: 0, w: 0, h: 0 },
    }),
  } as unknown as H;
}
const ctx = { kind: 'record', width: 1440 } as unknown as CheckContext;

describe('ui-audit rule 36 (narrowHead)', () => {
  it('accepts a chip on the title line even though the code line is above', () => {
    build(30);
    expect(
      narrowHead(fakeH(), ctx).filter((f) => f.msg.includes('Tiêu đề')),
    ).toEqual([]);
  });
  it('still reports a chip that is off the title line', () => {
    build(70);
    expect(
      narrowHead(fakeH(), ctx).some((f) => f.msg.includes('Tiêu đề và chip')),
    ).toBe(true);
  });
});
