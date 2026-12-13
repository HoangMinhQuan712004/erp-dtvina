// The UI audit's rule 35 check (scripts/ui-audit/checks/strip.ts) against a fake layout shaped like ScrollTabs:
// [‹ button][scroller > tablist > tabs][› button]. jsdom has no layout, so every rectangle is set by hand.
// A strip whose selected tab lies wholly inside the scroller's visible box gives 0 findings; a cut tab still gives findings.
import { describe, expect, it } from 'vitest';

import { tabStrip } from '../../scripts/ui-audit/checks/strip.ts';
import type { CheckContext, H } from '../../scripts/ui-audit/checks/helpers.ts';

type Box = { left: number; width: number };

function put(el: HTMLElement, box: Box, extra: Record<string, number> = {}) {
  const rect = {
    left: box.left,
    right: box.left + box.width,
    top: 50,
    bottom: 94,
    width: box.width,
    height: 44,
    x: box.left,
    y: 50,
    toJSON: () => ({}),
  };
  el.getBoundingClientRect = () => rect as DOMRect;
  for (const [key, value] of Object.entries(extra))
    Object.defineProperty(el, key, { value, configurable: true });
}

/** The strip: a scroller of `view` px showing `tabs` laid out from `start`; the selected one is `selected`. */
function build({
  tabs,
  selected,
  scrollLeft,
  fade,
}: {
  tabs: Box[];
  selected: number;
  scrollLeft: number;
  fade: boolean;
}) {
  document.body.innerHTML = '';
  const row = document.createElement('div');
  const back = document.createElement('button');
  const scroller = document.createElement('div');
  scroller.dataset.scrollX = 'true';
  scroller.dataset.ox = 'auto';
  if (fade)
    scroller.dataset.mask = 'linear-gradient(to right, transparent, #000)';
  const list = document.createElement('div');
  list.setAttribute('role', 'tablist');
  row.append(back, scroller);
  scroller.append(list);
  tabs.forEach((box, i) => {
    const tab = document.createElement('button');
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', String(i === selected));
    tab.textContent = `Tab ${i}`;
    put(tab, box);
    list.append(tab);
  });
  document.body.append(row);
  // The strip sits between the two chevrons: 40..350 on a 390 screen, its content 679 wide.
  put(row, { left: 0, width: 390 });
  put(back, { left: 8, width: 28 });
  put(
    scroller,
    { left: 40, width: 310 },
    {
      clientWidth: 310,
      clientLeft: 0,
      scrollWidth: 679,
      scrollLeft,
    },
  );
  put(list, { left: 40 - scrollLeft, width: 679 });
  return scroller;
}

function fakeH(): H {
  const make = (rule: string, check: string, msg: string, el: Element) => ({
    rule,
    check,
    msg,
    selector: el.tagName,
    path: '',
    rect: { x: 0, y: 0, w: 0, h: 0 },
  });
  return {
    scope: document.body,
    win: window,
    all2: (selector: string) =>
      Array.from(document.body.querySelectorAll<HTMLElement>(selector)),
    inPage: () => true,
    visible: () => true,
    text: (el: Element) => el.textContent ?? '',
    style: (el: HTMLElement) =>
      ({
        overflowX: el.dataset.ox ?? 'visible',
        maskImage: el.dataset.mask ?? '',
        webkitMaskImage: '',
        backgroundImage: '',
        position: 'static',
        borderBottomWidth: '0px',
      }) as unknown as CSSStyleDeclaration,
    make,
    collapse: (list: unknown[]) => list,
  } as unknown as H;
}

const ctx = { kind: 'list', width: 390 } as unknown as CheckContext;
// Four tabs of 90px with 8px gaps, the strip scrolled by `scrollLeft`.
const laid = (scrollLeft: number): Box[] =>
  [0, 1, 2, 3].map((i) => ({ left: 40 + i * 170 - scrollLeft, width: 160 }));

describe('ui-audit rule 35 (tabStrip)', () => {
  it('reports nothing when the selected tab lies wholly inside the strip', () => {
    // Scrolled by 380: tab 3 sits at 170..330, inside 40..350; the half-hidden tab 1 at the left has the fade.
    build({ tabs: laid(380), selected: 3, scrollLeft: 380, fade: true });
    expect(tabStrip(fakeH(), ctx)).toEqual([]);
  });

  it("measures the scroller's box, not the tablist or the chevron frame around it", () => {
    // Same strip scrolled to the start: the selected first tab is inside; the hidden right side has the fade.
    build({ tabs: laid(0), selected: 0, scrollLeft: 0, fade: true });
    expect(tabStrip(fakeH(), ctx)).toEqual([]);
  });

  it('still reports a selected tab that is cut off', () => {
    build({ tabs: laid(0), selected: 3, scrollLeft: 0, fade: true });
    const found = tabStrip(fakeH(), ctx);
    expect(found.some((f) => f.msg.includes('đang chọn không nằm trọn'))).toBe(
      true,
    );
  });

  it('still reports a half-hidden tab with no fade at that edge', () => {
    build({ tabs: laid(0), selected: 0, scrollLeft: 0, fade: false });
    const found = tabStrip(fakeH(), ctx);
    expect(found.some((f) => f.msg.includes('khuất bên phải'))).toBe(true);
    expect(found.some((f) => f.msg.includes('bị cắt nửa'))).toBe(true);
  });
});
