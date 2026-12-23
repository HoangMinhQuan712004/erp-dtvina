/* global document, getComputedStyle */
// Two measures that need real interaction with a table's column settings (owner 2026-12-06):
//  (a) a table that scrolls sideways keeps its settings button (Settings2) inside its frame, scrolled fully right and fully left;
//  (b) the "Cấu hình cột" dialog of each kind of table opens without a red error or a locked Update button, and has a "Dính" box per column.
// The dialog is only opened and closed with Esc; nothing is saved.
import type { Page } from '@playwright/test';
import type { Finding } from './checks/helpers.ts';

/** How many tables and dialogs were examined, for the report (a check that never ran proves nothing). */
export const columnStats = { scrollers: 0, dialogs: 0 };

const KINDS = [
  ['data-table', '[data-slot=data-table]'],
  // The head of a line table (with the settings button) and its body are two boxes in one shell.
  ['doc-lines', '[data-slot=doc-lines-shell]'],
  ['catalog-lines', '[data-slot=catalog-lines], [data-slot=catalog-edit-bar]'],
] as const;

/** The button that opens "Cấu hình cột": a list's and a line table's. */
const GEAR = '[data-slot=data-table-settings], [data-slot=doc-lines-settings]';

type GearProbe = {
  kind: string;
  index: number;
  selector: string;
  scrolls: boolean;
  right: {
    inFrame: boolean;
    gear: Rect | null;
    frame: Rect | null;
    covers: string[];
  };
  left: {
    inFrame: boolean;
    gear: Rect | null;
    frame: Rect | null;
    covers: string[];
  };
};
type Rect = { x: number; y: number; w: number; h: number };

/** (a) For each table with a sideways scroll, scroll it to both ends and read where the gear sits against the frame. */
export async function gearCheck(page: Page): Promise<Finding[]> {
  const probes: GearProbe[] = await page.evaluate(
    ([kinds, gearSelector]) => {
      const out: GearProbe[] = [];
      const seen = new Set<Element>();
      for (const [kind, selector] of kinds) {
        document
          .querySelectorAll<HTMLElement>(selector)
          .forEach((box, index) => {
            if (seen.has(box)) return;
            seen.add(box);
            const gear = box.querySelector<HTMLElement>(gearSelector);
            if (!gear) return;
            const all = [box, ...box.querySelectorAll<HTMLElement>('*')];
            const scroller = all.find((el) => {
              const o = getComputedStyle(el).overflowX;
              return (
                (o === 'auto' || o === 'scroll') &&
                el.scrollWidth > el.clientWidth + 2 &&
                el.clientWidth > 100
              );
            });
            const tag = `${kind}#${index}`;
            box.setAttribute('data-audit-box', tag);
            out.push({
              kind,
              index,
              selector: `[data-audit-box="${tag}"]`,
              scrolls: Boolean(scroller),
              right: { inFrame: true, gear: null, frame: null, covers: [] },
              left: { inFrame: true, gear: null, frame: null, covers: [] },
            });
            if (scroller) scroller.setAttribute('data-audit-scroller', tag);
          });
      }
      return out;
    },
    [KINDS, GEAR] as const,
  );
  const out: Finding[] = [];
  for (const probe of probes) {
    if (!probe.scrolls) continue;
    columnStats.scrollers += 1;
    for (const side of ['right', 'left'] as const) {
      const read = await page.evaluate(
        async ([sel, edge, gearSelector]) => {
          const box = document.querySelector<HTMLElement>(sel)!;
          const tag = box.getAttribute('data-audit-box')!;
          const scroller = document.querySelector<HTMLElement>(
            `[data-audit-scroller="${tag}"]`,
          )!;
          scroller.scrollLeft = edge === 'right' ? scroller.scrollWidth : 0;
          // The gear follows the scroll by the scroll event (`--gear-shift`), which fires a frame later: read after it.
          await new Promise((resolve) => setTimeout(resolve, 150));
          const gear = box.querySelector<HTMLElement>(gearSelector)!;
          const g = gear.getBoundingClientRect();
          const f = scroller.getBoundingClientRect();
          const fb = box.getBoundingClientRect();
          // The frame is what the person sees: the scroller, cut by the table's own box.
          const frame = {
            left: Math.max(f.left, fb.left),
            right: Math.min(f.right, fb.right),
          };
          const rectOf = (r: DOMRect) => ({
            x: Math.round(r.x),
            y: Math.round(r.y),
            w: Math.round(r.width),
            h: Math.round(r.height),
          });
          // The gear must not sit on the words of a heading (owner 2026-12-06: it hid "Trạng thái" down to "hái"). A gear
          // inside its own head cell (the pinned actions column) is where it belongs; one drawn outside it is checked
          // against the text of every other heading.
          const host = gear.closest<HTMLElement>('th, [role=columnheader]');
          const h = host?.getBoundingClientRect();
          const inHost =
            !!h &&
            g.left >= h.left - 2 &&
            g.right <= h.right + 2 &&
            g.top >= h.top - 2 &&
            g.bottom <= h.bottom + 2;
          const covers: string[] = [];
          if (!inHost) {
            const heads = box.querySelectorAll<HTMLElement>(
              'th, [role=columnheader]',
            );
            for (const head of heads) {
              if (head === host) continue;
              const walker = document.createTreeWalker(head, 4);
              for (
                let node = walker.nextNode();
                node;
                node = walker.nextNode()
              ) {
                const text = (node.textContent ?? '').trim();
                if (!text) continue;
                const range = document.createRange();
                range.selectNodeContents(node);
                for (const r of Array.from(range.getClientRects())) {
                  const x =
                    Math.min(r.right, g.right) - Math.max(r.left, g.left);
                  const y =
                    Math.min(r.bottom, g.bottom) - Math.max(r.top, g.top);
                  if (x > 2 && y > 2) covers.push(text);
                }
              }
            }
          }
          return {
            inFrame:
              g.width > 0 &&
              g.left >= frame.left - 1 &&
              g.right <= frame.right + 1,
            gear: rectOf(g),
            frame: rectOf(f),
            covers,
          };
        },
        [probe.selector, side, GEAR] as const,
      );
      probe[side] = read;
    }
    await page.evaluate(
      (sel) =>
        document
          .querySelector<HTMLElement>(
            `[data-audit-scroller="${document.querySelector(sel)?.getAttribute('data-audit-box')}"]`,
          )
          ?.scrollTo({ left: 0 }),
      probe.selector,
    );
    for (const side of ['right', 'left'] as const) {
      const s = probe[side];
      if (s.covers.length > 0 && s.gear)
        out.push({
          rule: 'table',
          check: 'columns',
          msg: `nút cấu hình cột chồng lên chữ của tiêu đề "${s.covers[0]}" khi cuộn ngang hết cỡ sang ${side === 'right' ? 'phải' : 'trái'} (${probe.kind}): nó phải đứng trong ô của nó, không che tiêu đề nào`,
          selector: `${probe.kind} > data-table-settings`,
          path: probe.selector,
          rect: s.gear,
        } as Finding);
      if (s.inFrame || !s.gear) continue;
      out.push({
        rule: 'table',
        check: 'columns',
        msg: `nút cấu hình cột ra ngoài khung bảng khi cuộn ngang hết cỡ sang ${side === 'right' ? 'phải' : 'trái'} (${probe.kind}): phải dính mép phải`,
        selector: `${probe.kind} > data-table-settings`,
        path: probe.selector,
        rect: s.gear,
      } as Finding);
    }
  }
  return out;
}

/** (b) Open the settings dialog of the first table of each kind, read it, close it with Esc. */
export async function dialogCheck(page: Page): Promise<Finding[]> {
  const out: Finding[] = [];
  for (const [kind, selector] of KINDS) {
    const gear = page.locator(selector.split(',')[0]!).locator(GEAR).first();
    if (!(await gear.count()) || !(await gear.isVisible().catch(() => false)))
      continue;
    const before = await page.locator('[role=dialog]').count();
    await gear.click({ timeout: 3000 }).catch(async () => {
      await gear
        .evaluate((el: HTMLElement) => el.click())
        .catch(() => undefined);
    });
    await page.waitForTimeout(500);
    const info = await page.evaluate(
      ([n]) => {
        const dialogs = [
          ...document.querySelectorAll<HTMLElement>('[role=dialog]'),
        ];
        const dialog = dialogs.length > n ? dialogs[dialogs.length - 1] : null;
        if (!dialog) return null;
        const rows = [...dialog.querySelectorAll('li')].filter((li) =>
          li.querySelector('input[inputmode=numeric]'),
        );
        const pins = rows.filter((li) =>
          /^(dính|pin)$/iu.test(
            (li.querySelector('label')?.textContent ?? '').trim(),
          ),
        );
        const alerts = [...dialog.querySelectorAll<HTMLElement>('[role=alert]')]
          .map((a) => (a.textContent ?? '').trim())
          .filter(Boolean);
        const invalid = dialog.querySelectorAll('[aria-invalid=true]').length;
        const submit = [
          ...dialog.querySelectorAll<HTMLButtonElement>('button'),
        ].find((b) => b.type === 'submit');
        const r = dialog.getBoundingClientRect();
        return {
          rows: rows.length,
          pins: pins.length,
          alerts,
          invalid,
          submitLocked: submit ? submit.disabled : null,
          rect: {
            x: Math.round(r.x),
            y: Math.round(r.y),
            w: Math.round(r.width),
            h: Math.round(r.height),
          },
        };
      },
      [before] as const,
    );
    if (!info) {
      out.push({
        rule: 'table',
        check: 'columns',
        msg: `hộp Cấu hình cột không mở được từ nút cấu hình (${kind})`,
        selector: `${kind} > data-table-settings`,
        path: selector,
        rect: { x: 0, y: 0, w: 0, h: 0 },
      } as Finding);
      continue;
    }
    columnStats.dialogs += 1;
    const bad: string[] = [];
    if (info.rows > 0 && info.pins !== info.rows)
      bad.push(`thiếu ô "Dính" (${info.pins}/${info.rows} cột)`);
    if (info.rows === 0) bad.push('không có dòng cột nào');
    if (info.alerts.length > 0 || info.invalid > 0)
      bad.push(`lỗi đỏ ngay khi mở: ${info.alerts.join(' / ') || 'ô sai'}`);
    if (info.submitLocked) bad.push('nút Cập nhật bị khoá ngay khi mở');
    for (const msg of bad)
      out.push({
        rule: 'table',
        check: 'columns',
        msg: `hộp Cấu hình cột (${kind}): ${msg}`,
        selector: `${kind} > hộp Cấu hình cột`,
        path: selector,
        rect: info.rect,
      } as Finding);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    // A dialog that stays after Esc would swallow the next measure: close it by its own button as a last resort.
    if ((await page.locator('[role=dialog]').count()) > before)
      await page.keyboard.press('Escape');
  }
  return out;
}
