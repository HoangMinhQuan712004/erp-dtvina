// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { cssZoom } from '#lib/css-zoom';

/** A drawer on a laptop is drawn at 87.5%: what mixes screen pixels with the element's own divides by this. */
afterEach(() => {
  document.body.innerHTML = '';
});

const inside = (zoom: string): Element => {
  document.body.innerHTML = `<div data-slot="drawer-zoom" style="zoom: ${zoom}"><p><span></span></p></div>`;
  return document.querySelector('span')!;
};

describe('cssZoom', () => {
  it('is 1 for nothing and for an element outside a zoomed box', () => {
    expect(cssZoom(null)).toBe(1);
    expect(cssZoom(document.body)).toBe(1);
  });

  it("takes the browser's own figure where it has one", () => {
    const element = inside('0.875');
    Object.defineProperty(element, 'currentCSSZoom', { value: 0.5 });
    expect(cssZoom(element)).toBe(0.5);
  });

  it('reads the drawer box where the browser has no such figure', () => {
    expect(cssZoom(inside('0.875'))).toBe(0.875);
  });

  it('is 1 where the box is not zoomed', () => {
    expect(cssZoom(inside('normal'))).toBe(1);
  });
});
