/* global document, getComputedStyle, innerHeight */
// What replaces the two-column wheel check (`scroll.ts`) and rule 38 (`tallbody.ts`) on a short frame (`data-short-form`,
// `.agents/rules/short-form.md`, "Tables"): the drawer stands still, the table scrolls inside its frame, the totals strip and the foot
// are in view at 1440x900, and the wheel is never stuck over a table or a column that has reached its end. Needs the real mouse.
import type { Page } from '@playwright/test';
import type { Finding } from './checks/helpers.ts';

/** How many wheel probes ran, and the width of every column by its title at 1440 (compared between forms by `run.mjs`). */
export const shortStats: {
  probes: number;
  columns: { title: string; px: number }[];
} = { probes: 0, columns: [] };

const FRAME = '[data-short-form]';

export const hasShortFrame = (page: Page): Promise<boolean> =>
  page.evaluate((s) => Boolean(document.querySelector(s)), FRAME);

/** Every box that scrolls up and down under or around the point, inside out, with where it stands. */
async function chain(page: Page, x: number, y: number) {
  return page.evaluate(
    ([px, py]) => {
      const out: { top: number; max: number }[] = [];
      for (
        let el: Element | null = document.elementFromPoint(px, py);
        el;
        el = el.parentElement
      ) {
        const max = el.scrollHeight - el.clientHeight;
        if (max > 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY))
          out.push({ top: Math.round(el.scrollTop), max: Math.round(max) });
      }
      return out;
    },
    [x, y] as const,
  );
}

export async function shortFormCheck(page: Page): Promise<Finding[]> {
  const out: Finding[] = [];
  const original = page.viewportSize();
  const add = (
    msg: string,
    selector: string,
    rect = { x: 0, y: 0, w: 0, h: 0 },
  ) =>
    out.push({
      rule: 'short',
      check: 'shortForm',
      msg,
      selector,
      path: selector,
      rect,
    });
  for (const [w, height] of [
    [1440, 900],
    [768, 1024],
  ] as const) {
    await page.setViewportSize({ width: w, height });
    await page.waitForTimeout(500);
    const size = `${w}x${height}`;
    const seen = await page.evaluate((selector) => {
      const frame = document.querySelector<HTMLElement>(selector);
      if (!frame) return null;
      const box = (el: Element | null) => {
        const r = el?.getBoundingClientRect();
        return r && r.width > 0 && r.height > 0
          ? {
              x: Math.round(r.x),
              y: Math.round(r.y),
              w: Math.round(r.width),
              h: Math.round(r.height),
            }
          : null;
      };
      const table =
        frame.querySelector('[data-short-table] [data-slot=doc-lines]') ??
        frame.querySelector('[data-short-table], [data-slot=data-table]');
      // The drawer, or whatever holds the frame, must not scroll itself.
      let outer = 0;
      for (let p = frame.parentElement; p; p = p.parentElement)
        if (/(auto|scroll)/.test(getComputedStyle(p).overflowY))
          outer = Math.max(outer, p.scrollHeight - p.clientHeight);
      const titles = Array.from(
        frame.querySelectorAll<HTMLElement>(
          '[data-slot=doc-lines-shell] [role=columnheader][data-doc-col]',
        ),
      ).map((el) => ({
        title: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
        px: Math.round(el.getBoundingClientRect().width),
        name: Boolean(
          frame.querySelector(
            `[data-doc-role=name][data-doc-col="${el.dataset.docCol}"]`,
          ),
        ),
      }));
      return {
        wide: frame.clientWidth >= 900,
        outer: Math.round(outer),
        totals: box(frame.querySelector('[data-short-totals]')),
        bar: box(frame.querySelector('[data-slot=doc-bar]')),
        left: box(frame.querySelector('[data-short-left]')),
        table: box(table),
        vh: innerHeight,
        titles,
      };
    }, FRAME);
    if (!seen) continue;
    if (w === 1440)
      // The item takes what is left, so its width is the form's own.
      shortStats.columns.push(
        ...seen.titles.filter((t) => !t.name && t.title && t.px > 0),
      );
    if (seen.wide) {
      if (seen.outer > 1)
        add(
          `${size}: ngăn tự cuộn ${seen.outer}px, bản ngắn chỉ bảng và cột trái cuộn bên trong`,
          FRAME,
        );
      const parts: [typeof seen.totals, string, string][] = [
        [seen.totals, 'dải tổng', '[data-short-totals]'],
        [seen.bar, 'chân ngăn', `${FRAME} [data-slot=doc-bar]`],
      ];
      for (const [rect, name, selector] of parts)
        if (rect && (rect.y < 0 || rect.y + rect.h > seen.vh + 1))
          add(
            `${size}: ${name} không nằm trọn trong màn (đáy ở ${rect.y + rect.h}px, màn cao ${seen.vh}px)`,
            selector,
            rect,
          );
    }
    for (const [rect, name, selector] of [
      [seen.table, 'bảng', '[data-short-table]'],
      [seen.left, 'cột trái', '[data-short-left]'],
    ] as [typeof seen.table, string, string][]) {
      if (!rect) continue;
      const x = rect.x + Math.min(rect.w / 2, 400);
      const y = Math.min(rect.y + rect.h / 2, seen.vh - 160);
      if (y < rect.y || y < 0) continue;
      await page.mouse.move(x, y);
      // Down until nothing under the mouse has anything left to give; one step that moves nothing before that is a stuck wheel.
      let stuck = false;
      for (const step of [240, -240]) {
        for (let i = 0; i < 60; i += 1) {
          const before = await chain(page, x, y);
          const room = before.some((b) =>
            step > 0 ? b.top < b.max - 1 : b.top > 1,
          );
          if (!room) break;
          shortStats.probes += 1;
          await page.mouse.wheel(0, step);
          await page.waitForTimeout(120);
          const after = await chain(page, x, y);
          if (JSON.stringify(after) === JSON.stringify(before)) {
            // Chrome holds a wheel gesture on the box it began on for a moment: ask once more after it let go.
            await page.waitForTimeout(700);
            await page.mouse.wheel(0, step);
            await page.waitForTimeout(250);
            if (
              JSON.stringify(await chain(page, x, y)) === JSON.stringify(before)
            ) {
              stuck = true;
              break;
            }
          }
        }
        if (stuck) break;
      }
      if (stuck)
        add(
          `${size}: con lăn trên ${name} bị kẹt dù bên ngoài còn chỗ cuộn`,
          selector,
          rect,
        );
    }
    await page.evaluate((selector) => {
      const frame = document.querySelector(selector);
      for (const el of [
        ...(frame?.querySelectorAll('*') ?? []),
        ...(frame ? [frame] : []),
      ])
        el.scrollTop = 0;
      for (let p = frame?.parentElement; p; p = p.parentElement)
        p.scrollTop = 0;
    }, FRAME);
  }
  if (original) await page.setViewportSize(original);
  return out;
}

/** "Số lượng" is as wide on every form: the columns of one title that differ between the measured screens. */
export function unequalColumns(
  units: { screen: string; columns: { title: string; px: number }[] }[],
): { screen: string; finding: Finding }[] {
  const byTitle = new Map<string, Map<number, Set<string>>>();
  for (const unit of units)
    for (const { title, px } of unit.columns) {
      const widths = byTitle.get(title) ?? new Map<number, Set<string>>();
      const at = [...widths.keys()].find((w) => Math.abs(w - px) <= 1) ?? px;
      widths.set(at, (widths.get(at) ?? new Set()).add(unit.screen));
      byTitle.set(title, widths);
    }
  const out: { screen: string; finding: Finding }[] = [];
  for (const [title, widths] of byTitle) {
    if (widths.size < 2) continue;
    // The width most screens have is the right one; the others are named.
    const [common, ...others] = [...widths].sort(
      (a, b) => b[1].size - a[1].size,
    );
    for (const [px, screens] of others)
      for (const screen of screens)
        out.push({
          screen,
          finding: {
            rule: 'short',
            check: 'shortColumns',
            msg: `Cột "${title}" rộng ${px}px, còn ở ${[...common[1]].join(', ')} là ${common[0]}px (cùng tên thì cùng độ rộng)`,
            selector: '[data-slot=doc-lines-head] [role=columnheader]',
            path: '[data-slot=doc-lines-head]',
            rect: { x: 0, y: 0, w: 0, h: 0 },
          },
        });
  }
  return out;
}
