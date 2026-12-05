/* global document */
// The measure that needs the real mouse wheel: the two columns of a record scroll apart (owner 2026-12-05, "con lăn kẹt ở khung dòng").
// Applies only when the two columns really stand side by side (a pane of 64rem for the document frame, 48rem for RecordPage);
// narrower than that one scroll is right and nothing is reported.
import type { Page } from '@playwright/test';
import type { Finding } from './checks/helpers.ts';

type Probe = {
  name: string;
  selector: string;
};

/** The scrollTop of every region we watch, read in one go. */
async function tops(page: Page, selectors: string[]) {
  return page.evaluate(
    (list) =>
      list.map((s) => {
        const el = document.querySelector<HTMLElement>(s);
        return el
          ? {
              top: Math.round(el.scrollTop),
              max: Math.round(el.scrollHeight - el.clientHeight),
            }
          : null;
      }),
    selectors,
  );
}

/** How many wheel probes ran, for the report (a check that never ran proves nothing). */
export const scrollStats = { probes: 0, screens: 0 };

export async function scrollCheck(page: Page): Promise<Finding[]> {
  const out: Finding[] = [];
  const layout = await page.evaluate(() => {
    // A document's frame scrolls `document-main` and `document-totals-slot`; the other record pages `record-main` and `record-side`.
    const pairs = [
      ['[data-slot=document-main]', '[data-slot=document-totals-slot]'],
      ['[data-slot=record-main]', '[data-slot=record-side]'],
    ];
    const found = pairs.find(
      ([a, b]) => document.querySelector(a) && document.querySelector(b),
    );
    if (!found) return null;
    const main = document.querySelector<HTMLElement>(found[0])!;
    const side = document.querySelector<HTMLElement>(found[1])!;
    const m = main.getBoundingClientRect();
    const s = side.getBoundingClientRect();
    const apart = s.left >= m.right - 2 && s.width > 100 && m.width > 100;
    const panel = document.querySelector<HTMLElement>(
      '[data-slot=doc-line-details]',
    );
    const p = panel?.getBoundingClientRect();
    return {
      mainSel: found[0],
      sideSel: found[1],
      apart,
      main: { x: m.x + m.width / 2, y: m.y + Math.min(m.height / 2, 300) },
      side: { x: s.x + s.width / 2, y: s.y + Math.min(s.height / 2, 300) },
      panel:
        p && p.width > 50 && p.height > 50
          ? { x: p.x + p.width / 2, y: p.y + p.height / 2 }
          : null,
    };
  });
  if (!layout || !layout.apart) return out;
  scrollStats.screens += 1;
  const main = layout.mainSel;
  const side = layout.sideSel;
  const probes: (Probe & {
    at: { x: number; y: number };
    expect: 'main' | 'side';
    others: string[];
  })[] = [
    {
      name: 'cột trái',
      selector: main,
      at: layout.main,
      expect: 'main',
      others: [side],
    },
    {
      name: 'cột phải',
      selector: side,
      at: layout.side,
      expect: 'side',
      others: [main],
    },
  ];
  if (layout.panel)
    probes.push({
      name: 'khung chi tiết dòng',
      selector: side,
      at: layout.panel,
      expect: 'side',
      others: [main],
    });
  for (const probe of probes) {
    // Start every probe from the top of both columns, so "no movement" cannot mean "already at the end".
    await page.evaluate(
      (list) => {
        for (const sel of list) {
          const el = document.querySelector<HTMLElement>(sel);
          if (el) el.scrollTop = 0;
        }
      },
      [main, side, '[data-slot=doc-line-details-body]'],
    );
    // The line panel is its own scroller inside the right column: a wheel over it may move either, never the left column.
    const inner =
      probe.name === 'khung chi tiết dòng'
        ? '[data-slot=doc-line-details-body]'
        : null;
    const watch = [probe.selector, ...probe.others, ...(inner ? [inner] : [])];
    const before = await tops(page, watch);
    const target = before[0];
    // A column with nothing to scroll cannot move; the check is whether the wheel moves the column or leaks into the other.
    if (
      !target ||
      (target.max < 8 &&
        !(inner && (before[probe.others.length + 1]?.max ?? 0) >= 8))
    )
      continue;
    scrollStats.probes += 1;
    await page.mouse.move(probe.at.x, probe.at.y);
    await page.mouse.wheel(0, 260);
    await page.waitForTimeout(220);
    const after = await tops(page, watch);
    const innerIndex = probe.others.length + 1;
    const movedTarget =
      (after[0]?.top ?? 0) -
      target.top +
      (inner
        ? (after[innerIndex]?.top ?? 0) - (before[innerIndex]?.top ?? 0)
        : 0);
    const leaked = probe.others.some(
      (_, i) =>
        Math.abs((after[i + 1]?.top ?? 0) - (before[i + 1]?.top ?? 0)) > 1,
    );
    const where = await page.evaluate((s) => {
      const el = document.querySelector<HTMLElement>(s);
      const r = el?.getBoundingClientRect();
      return r
        ? {
            x: Math.round(r.x),
            y: Math.round(r.y),
            w: Math.round(r.width),
            h: Math.round(r.height),
          }
        : { x: 0, y: 0, w: 0, h: 0 };
    }, probe.selector);
    if (movedTarget < 1) {
      out.push({
        rule: 'scroll',
        check: 'scroll',
        msg: `Con lăn trên ${probe.name} không cuộn được cột (scrollTop ${target.top} → ${after[0]?.top}, còn ${target.max}px)`,
        selector: probe.selector,
        path: probe.selector,
        rect: where,
      });
    }
    if (leaked) {
      out.push({
        rule: 'scroll',
        check: 'scroll',
        msg: `Con lăn trên ${probe.name} cuộn lan sang cột kia`,
        selector: probe.selector,
        path: probe.selector,
        rect: where,
      });
    }
    // Put the column back so the next probe and the next width start from the top.
    await page.evaluate((s) => {
      const el = document.querySelector<HTMLElement>(s);
      if (el) el.scrollTop = 0;
    }, probe.selector);
    await page.evaluate((list) => {
      for (const s of [...list, '[data-slot=doc-line-details-body]']) {
        const el = document.querySelector<HTMLElement>(s);
        if (el) el.scrollTop = 0;
      }
    }, probe.others);
  }
  return out;
}
