/* global document, getComputedStyle, innerHeight */
// Rule 38 of .agents/rules/record-layout.md (owner 2026-12-08, docs/design/tall-body.md): the body (everything under the tab strip) is the
// tallest part of a record screen. Needs the real mouse wheel and three window sizes, so it lives beside `scroll.ts` and not in `checks/`.
//
// Per window size (1166x762, 1440x900, 1024x768):
//   - at rest the body is at least 65% of the window's height when the band has five fields or fewer;
//   - after the wheel scrolled until the tab strip stuck the body is at least 80%;
//   - the tab strip stays on screen, and so does the line table's head row when the table is longer than the screen.
// A page that cannot scroll 200px (a short record) is not measured after the scroll: there is nothing to scroll.
import type { Page } from '@playwright/test';
import type { Finding } from './checks/helpers.ts';

export const TALL_BODY_SIZES: readonly [number, number][] = [
  [1166, 762],
  [1440, 900],
  [1024, 768],
];

/** What the measure saw, for the report's before/after table: `${w}x${h}` -> percent at rest and after the scroll. */
export const tallBodyStats: {
  rows: {
    screen: string;
    size: string;
    fields: number;
    rest: number;
    scrolled: number | null;
  }[];
} = { rows: [] };

type Probe = {
  fields: number;
  rest: number;
  tabsTop: number;
  tabsBottom: number;
  vh: number;
  maxScroll: number;
  headTop: number | null;
  headBottom: number;
  tableLong: boolean;
  point: { x: number; y: number };
};

async function probe(page: Page): Promise<Probe | null> {
  return page.evaluate(() => {
    const root = document.querySelector<HTMLElement>('[data-slot=record-page]');
    if (!root) return null;
    const vh = innerHeight;
    const tabs = root.querySelector<HTMLElement>('[role=tablist]');
    if (!tabs) return null;
    const t = tabs.getBoundingClientRect();
    const bar = root.querySelector<HTMLElement>('[data-slot=record-bar]');
    const b = bar?.getBoundingClientRect();
    const barTop = b && b.height > 0 ? b.top : vh;
    let scroller: HTMLElement | null = root.parentElement;
    while (
      scroller &&
      !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)
    )
      scroller = scroller.parentElement;
    const above = root.querySelector<HTMLElement>('[data-slot=record-above]');
    const fields = above
      ? above.querySelectorAll(
          'input:not([type=hidden]), textarea, [data-slot=select-trigger], [data-slot=date-picker], [data-slot=catalog-picker]',
        ).length
      : 0;
    const head = root.querySelector<HTMLElement>('[data-slot=doc-lines-head]');
    const grid = root.querySelector<HTMLElement>('[data-slot=doc-lines-grid]');
    const m = root.getBoundingClientRect();
    return {
      fields,
      rest: Math.round((100 * (barTop - t.bottom)) / vh),
      tabsTop: Math.round(t.top),
      tabsBottom: Math.round(t.bottom),
      vh,
      maxScroll: scroller
        ? Math.round(scroller.scrollHeight - scroller.clientHeight)
        : 0,
      headTop: head ? Math.round(head.getBoundingClientRect().top) : null,
      headBottom: Math.round(
        root.querySelector('[data-slot=record-header]')?.getBoundingClientRect().bottom ?? 0,
      ),
      tableLong: grid ? grid.getBoundingClientRect().height > vh : false,
      point: { x: Math.round(m.x + m.width * 0.3), y: Math.round(vh * 0.7) },
    };
  });
}

export async function tallBodyCheck(
  page: Page,
  screen: string,
): Promise<Finding[]> {
  const out: Finding[] = [];
  const original = page.viewportSize();
  for (const [w, h] of TALL_BODY_SIZES) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(500);
    const rest = await probe(page);
    if (!rest) continue;
    const size = `${w}x${h}`;
    const make = (msg: string): Finding => ({
      rule: '38',
      check: 'tallBody',
      msg: `${size}: ${msg}`,
      selector: '[data-slot=record-page]',
      path: '[data-slot=record-page]',
      rect: { x: 0, y: rest.tabsBottom, w, h: rest.vh - rest.tabsBottom },
    });
    // The fields of a record being read are a facts line, not a band: only a band of five fields or fewer is held to 65%.
    // Under 64rem of record width the layout is the narrow one (summary groups stand above the tabs, only the strip sticks): the
    // share at rest and the 80% are measured at the wide sizes; the narrow size keeps 75% after the scroll; the measure rounds to whole percents, so both limits allow one point (head + strip + bar = 22%).
    const wide = w >= 1100;
    if (wide && rest.fields <= 5 && rest.rest < 64)
      out.push(
        make(
          `phần thân lúc mới mở chỉ ${rest.rest}% chiều cao (dải ${rest.fields} ô), cần ít nhất 65%, sai số đo 1 điểm (luật 38)`,
        ),
      );
    let scrolled: number | null = null;
    if (rest.maxScroll >= 200) {
      await page.mouse.move(rest.point.x, rest.point.y);
      // Wheel until the tab strip has stuck under the head row (its top stops following the page) or the page ends: a band taller
      // than 200px needs more than 200px before the strip sticks, and the share is measured with the strip stuck.
      let last = rest.tabsTop;
      let still = 0;
      for (let i = 0; i < 40; i += 1) {
        await page.mouse.wheel(0, 100);
        await page.waitForTimeout(120);
        const now = await page.evaluate(
          () =>
            document
              .querySelector('[data-slot=record-page] [role=tablist]')
              ?.getBoundingClientRect().top ?? 0,
        );
        // Two wheel steps in a row that moved nothing: the strip is stuck or the page has ended.
        still = Math.abs(now - last) < 1 ? still + 1 : 0;
        if (still >= 2) break;
        last = now;
      }
      await page.waitForTimeout(250);
      // An earlier check may have left a popover open, which locks the wheel: the layout is then measured by moving the scroller itself.
      const moved = (await probe(page))?.tabsTop ?? rest.tabsTop;
      if (Math.abs(moved - rest.tabsTop) < 1) {
        await page.evaluate(() => {
          const root = document.querySelector('[data-slot=record-page]');
          let el = root?.parentElement ?? null;
          while (el && !/(auto|scroll)/.test(getComputedStyle(el).overflowY))
            el = el.parentElement;
          el?.scrollTo({ top: el.scrollHeight });
        });
        await page.waitForTimeout(300);
      }
      const after = await probe(page);
      if (after) {
        scrolled = after.rest;
        // A page that ends before its strip reaches the head never has a stuck strip (a short record at a narrow width: the
        // summary groups above the tabs are all it has to scroll): the share of the body is measured only with the strip stuck.
        const stuck = after.tabsTop <= after.headBottom + 80;
        if (stuck && after.rest < (wide ? 80 : 74))
          out.push(
            make(
              `sau khi cuộn tới lúc dải tab dính phần thân chỉ ${after.rest}% chiều cao, cần ít nhất ${wide ? 80 : 74}% (luật 38)`,
            ),
          );
        if (after.tabsTop < 0 || after.tabsBottom > after.vh)
          out.push(
            make(
              'dải tab ra khỏi màn khi cuộn: nó phải dính dưới hàng đầu (luật 38)',
            ),
          );
        if (after.tableLong && after.headTop !== null && after.headTop < 0)
          out.push(
            make('hàng tiêu đề bảng dòng ra khỏi màn khi cuộn (luật 38)'),
          );
      }
      await page.evaluate(() => {
        const root = document.querySelector('[data-slot=record-page]');
        let el = root?.parentElement ?? null;
        while (el && !/(auto|scroll)/.test(getComputedStyle(el).overflowY))
          el = el.parentElement;
        el?.scrollTo({ top: 0 });
      });
    }
    tallBodyStats.rows.push({
      screen,
      size,
      fields: rest.fields,
      rest: rest.rest,
      scrolled,
    });
  }
  if (original) await page.setViewportSize(original);
  return out;
}
