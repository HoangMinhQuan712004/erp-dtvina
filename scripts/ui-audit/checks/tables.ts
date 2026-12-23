/* global document */
import type { CheckContext, Finding, H } from './helpers.ts';

/** Section 10b: every table keeps its column settings button and resize handles; its last column is whole or the frame scrolls; no scrollbar without overflow. */
export function keepList(h: H, ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const tables = [
    ...h.all2('[data-slot=data-table]'),
    ...h.all2('[data-slot=doc-lines][data-layout=table]'),
  ].filter((t) => h.inPage(t) && !h.inNestedDialog(t));
  for (const table of tables) {
    const isDoc = table.getAttribute('data-slot') === 'doc-lines';
    // A line table's head (the settings button, the edges that drag a column) is a box beside its body, both in one shell.
    const whole =
      table.closest<HTMLElement>('[data-slot=doc-lines-shell]') ?? table;
    // A table that is only its empty state ("Chưa có bộ lọc chiều") has no head row, no columns to set and none to drag: nothing to keep.
    const headRow = table.querySelector(
      'thead th, [role=columnheader], [data-doc-col]',
    );
    const dataRows = table.querySelectorAll(
      'tbody tr, [role=row][data-doc-row], [data-doc-row]',
    );
    if (!headRow || (!isDoc && dataRows.length === 0)) continue;
    // A table drawn as cards (a narrow pane) has its settings elsewhere; the rule is for the table layout.
    const settings = whole.querySelector(
      '[data-slot=data-table-settings], [data-slot=doc-lines-settings], svg.lucide-settings-2, svg.lucide-settings2, svg[class*="settings-2"]',
    );
    if (!settings) {
      out.push(
        h.make(
          '10b',
          'keepList',
          `${isDoc ? 'Bảng dòng' : 'Bảng'} thiếu nút cấu hình cột (Settings2)`,
          table,
        ),
      );
    }
    const handles = whole.querySelectorAll(
      '[data-slot=data-table-resize], [data-slot=column-resizer], [data-doc-resizer], [role=separator]',
    );
    if (handles.length === 0) {
      out.push(
        h.make(
          '10b',
          'keepList',
          `${isDoc ? 'Bảng dòng' : 'Bảng'} thiếu tay nắm kéo cột`,
          table,
        ),
      );
    }
    // The scroller of the table: the nearest box that scrolls or clips sideways.
    const headCells = Array.from(
      table.querySelectorAll<HTMLElement>(
        'th, [role=columnheader], [data-doc-col]',
      ),
    ).filter(h.visible);
    const last = headCells.reduce<HTMLElement | null>(
      (a, c) =>
        !a || c.getBoundingClientRect().right > a.getBoundingClientRect().right
          ? c
          : a,
      null,
    );
    const scrollers: HTMLElement[] = [];
    const start =
      table.querySelector<HTMLElement>('table, [role=grid]') ?? table;
    for (
      let e: HTMLElement | null = start;
      e && e !== h.scope && e !== document.body;
      e = e.parentElement
    ) {
      const s = h.style(e);
      if (/(auto|scroll|hidden|clip)/.test(s.overflowX) && e.clientWidth > 0)
        scrollers.push(e);
    }
    const scroller: HTMLElement = scrollers[0] ?? table;
    for (const sc of scrollers) {
      const s = h.style(sc);
      const scrolls = /(auto|scroll)/.test(s.overflowX);
      const diff = sc.scrollWidth - sc.clientWidth;
      // A bar the person sees with nothing (or one to six pixels) to scroll: `overflow-x: scroll`, or a stray sub-pixel overflow.
      if (scrolls && s.overflowX === 'scroll' && diff <= 1) {
        out.push(
          h.make(
            '10b',
            'keepList',
            'Thanh cuộn ngang hiện ra khi bảng không tràn (overflow-x: scroll)',
            sc,
          ),
        );
      } else if (
        scrolls &&
        diff > 1 &&
        diff <= 6 &&
        sc.offsetHeight - sc.clientHeight > 4
      ) {
        out.push(
          h.make(
            '10b',
            'keepList',
            `Thanh cuộn ngang thừa: chỉ tràn ${diff}px`,
            sc,
          ),
        );
      }
    }
    if (last && scroller) {
      const sr = scroller.getBoundingClientRect();
      const lr = last.getBoundingClientRect();
      const s = h.style(scroller);
      const canScroll =
        /(auto|scroll)/.test(s.overflowX) &&
        scroller.scrollWidth > scroller.clientWidth + 1;
      const cutOff = lr.right > sr.right + 1;
      if (cutOff && !canScroll) {
        out.push(
          h.make(
            '10b',
            'keepList',
            `Cột cuối bị cắt ${Math.round(lr.right - sr.right)}px và khung không cuộn được: "${h.text(last).slice(0, 30)}"`,
            last,
          ),
        );
      }
    }
  }
  void ctx;
  return out;
}

/** Rule 26: every icon in a control, heading or cell is the app's lucide icon; no emoji or text glyph stands for an icon. */
export function icons(h: H, _ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const container =
    'button, [role=button], [role=tab], [role=menuitem], th, td, a[href], h1, h2, h3, h4, label, summary';
  for (const svg of h.all2(`svg`)) {
    if (!h.inPage(svg)) continue;
    if (!svg.closest(container)) continue;
    if (
      svg.closest(
        '.react-flow, [data-slot=chart], .recharts-wrapper, [data-ui-audit-ignore]',
      )
    )
      continue;
    const cls = svg.getAttribute('class') ?? '';
    if (/\blucide\b/.test(cls) || /lucide-/.test(cls)) continue;
    // A checkbox or radio indicator drawn by a primitive carries its own mark.
    if (
      svg.closest(
        '[data-slot=checkbox-indicator], [data-slot=checkbox], [data-slot=radio-group-indicator]',
      )
    )
      continue;
    out.push(h.make('26', 'icons', 'Biểu tượng svg không phải lucide', svg));
  }
  const glyphs = /[⚙⊘＋▸✕⋯]|\p{Extended_Pictographic}/u;
  for (const el of h.all2(
    'button, [role=button], [role=tab], [role=menuitem], summary, th, a[href]',
  )) {
    if (!h.inPage(el)) continue;
    const t = h.text(el);
    const m = t.match(glyphs);
    if (m)
      out.push(
        h.make(
          '26',
          'icons',
          `Ký tự "${m[0]}" thay cho biểu tượng trong "${t.slice(0, 30)}"`,
          el,
        ),
      );
  }
  return h.collapse(out);
}
