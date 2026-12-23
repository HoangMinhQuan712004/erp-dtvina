/* global document, getComputedStyle */
import type { CheckContext, Finding, H } from './helpers.ts';

/** Tables: nothing crosses its cell or the column line (a unit box over the next column, a ▸ at the row's end past the frame). */
export function cellOverflow(h: H, _ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const CELL =
    'td, th, [role=gridcell], [role=cell], [role=columnheader], [data-doc-col], [data-column]';
  for (const cell of h.all2(CELL)) {
    if (!h.inPage(cell)) continue;
    const box = cell.getBoundingClientRect();
    if (box.width < 4) continue;
    for (const child of Array.from(cell.querySelectorAll<HTMLElement>('*'))) {
      if (!h.visible(child)) continue;
      if (child.closest('[data-slot=data-table-resize]')) continue;
      const cs = h.style(child);
      if (cs.position === 'absolute' || cs.position === 'fixed') continue;
      // Skip anything that sits inside a descendant which clips or scrolls on purpose.
      let clipped = false;
      for (let p = child.parentElement; p && p !== cell; p = p.parentElement) {
        const ps = h.style(p);
        if (ps.overflowX !== 'visible') {
          clipped = true;
          break;
        }
      }
      if (clipped) continue;
      if (
        child.children.length > 0 &&
        !h.ownText(child) &&
        child.tagName !== 'INPUT'
      )
        continue;
      const r = child.getBoundingClientRect();
      const over = Math.max(r.right - box.right, box.left - r.left);
      if (over > 1) {
        out.push(
          h.make(
            'table',
            'cellOverflow',
            `Phần tử lấn ra ngoài ô ${Math.round(over)}px`,
            child,
          ),
        );
        break;
      }
    }
  }
  return h.collapse(out);
}

/** Entry table: the name column keeps at least 13rem when the table is at least 48rem wide. */
export function nameColumn(h: H, ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const rem =
    parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  for (const table of h.all2('[data-slot=doc-lines][data-layout=table]')) {
    const width = table.getBoundingClientRect().width;
    if (width < 48 * rem) continue;
    // The name column is the first data column of the table (the item, the account).
    const header = table.querySelector<HTMLElement>('[data-doc-col]');
    if (!header) continue;
    const w = header.getBoundingClientRect().width;
    if (w < 13 * rem - 1) {
      out.push(
        h.make(
          'table',
          'nameColumn',
          `Cột tên rộng ${Math.round(w)}px (${(w / rem).toFixed(1)}rem), dưới 13rem khi bảng rộng ${(width / rem).toFixed(0)}rem`,
          header,
        ),
      );
    }
  }
  void ctx;
  return out;
}

/** Rule 23: the inputs of one row have one height and one centre line (±1px). */
export function inputHeights(h: H, _ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const control =
    'input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, select, [role=combobox], [data-slot=select-trigger], [data-slot=input]';
  const rows = new Map<Element, HTMLElement[]>();
  for (const el of h.all2(control)) {
    if (!h.inPage(el)) continue;
    // The item picker of a line table's name column is as tall as its name, up to three lines (owner 2026-12-06, rule 23): it is left
    // out; the other controls of the row still have to share one height and one centre line.
    if (el.closest('[data-doc-role="name"], [data-doc-name]')) continue;
    // A control wrapped in a framed shell (the picker): measure the outermost shell that has the frame, not the inner input.
    const row = el.closest('[data-doc-row], tr, [role=row]');
    if (!row) continue;
    const list = rows.get(row) ?? [];
    list.push(el);
    rows.set(row, list);
  }
  for (const [row, list] of rows) {
    if (list.length < 2) continue;
    const frames = list.map((el) => {
      // The box the person sees: the control, or its framed parent when the control itself has no border.
      let box: HTMLElement = el;
      for (let i = 0; i < 3; i += 1) {
        const s = h.style(box);
        if (parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== 'none') break;
        const parent = box.parentElement;
        if (!parent || parent === row) break;
        box = parent;
      }
      return box.getBoundingClientRect();
    });
    // Only the controls on one line are compared: a card layout stacks its inputs one under another.
    const ref = frames[0];
    const same = frames.filter(
      (r) =>
        Math.min(r.bottom, ref.bottom) - Math.max(r.top, ref.top) >
        Math.min(r.height, ref.height) * 0.5,
    );
    if (same.length < 2) continue;
    const heights = same.map((r) => r.height);
    const centres = same.map((r) => r.top + r.height / 2);
    const dh = Math.max(...heights) - Math.min(...heights);
    const dc = Math.max(...centres) - Math.min(...centres);
    if (dh > 1 || dc > 1) {
      out.push(
        h.make(
          '23',
          'inputHeights',
          `Ô nhập trong một hàng lệch nhau: cao ${Math.min(...heights).toFixed(0)} đến ${Math.max(...heights).toFixed(0)}px, tâm lệch ${dc.toFixed(0)}px`,
          // A row drawn with `display: contents` has no box of its own: name the tallest control.
          row.getBoundingClientRect().height > 0
            ? row
            : (list[
                frames.findIndex((f) => f.height === Math.max(...heights))
              ] ?? list[0]),
        ),
      );
    }
  }
  return h.collapse(out);
}

/**
 * Rule 22 (as set down 2026-12-06): the head row is 30px for a one-line heading, and a heading may take two lines (46px),
 * never three. A body row is 32px (44px by touch); it is taller only when its own text wraps (a name, a description),
 * and a short value (under 24 characters) that wraps is a column squeezed, which is a defect: the table scrolls sideways
 * rather than squeeze a column.
 * In a short frame (short-form.md, "Tables") a row is 62px and the head 40px, with a mouse and by touch; names there are one line, so
 * no row is taller for its text. The entry table of that frame (`DocLines short`) is measured by `shortTable` (short.ts).
 */
export function rowSizes(h: H, ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  // How many lines a text takes in its box: the distinct tops of the client rects of its text nodes (inside the function:
  // a check is sent to the page on its own).
  // The most lines one piece of text takes (the distinct tops of its client rects); a cell that stacks a title over a
  // subtitle has two pieces of one line each, which is not a wrap. `short` is the length of the shortest piece that wraps.
  const wrapOf = (el: HTMLElement): { lines: number; short: number } => {
    let lines = 1;
    let short = Infinity;
    const walker = document.createTreeWalker(el, 4);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = (node.textContent ?? '').trim();
      if (!text) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const tops = new Set<number>();
      for (const rect of Array.from(range.getClientRects()))
        if (rect.width > 0) tops.add(Math.round(rect.top / 4));
      if (tops.size > 1) {
        lines = Math.max(lines, tops.size);
        short = Math.min(short, text.length);
      }
    }
    return { lines, short };
  };
  const linesOf = (el: HTMLElement): number => wrapOf(el).lines;
  // The distinct tops of all the text in a cell: two or more are a stack or a wrap.
  const stackedLines = (el: HTMLElement): number => {
    const tops = new Set<number>();
    const walker = document.createTreeWalker(el, 4);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!(node.textContent ?? '').trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of Array.from(range.getClientRects()))
        if (rect.width > 0) tops.add(Math.round(rect.top / 4));
    }
    return tops.size;
  };
  for (const table of h.all2(
    '[data-slot=data-table] table, [data-slot=table-container] table',
  )) {
    if (!h.inPage(table)) continue;
    const rows = Array.from(
      table.querySelectorAll<HTMLElement>('tbody > tr'),
    ).filter(h.visible);
    if (rows.length === 0) continue;
    const short = h.shortOf(table) !== null;
    const want = short ? 62 : ctx.touch ? 44 : 32;
    const lowest = rows.reduce((a, b) =>
      b.getBoundingClientRect().height < a.getBoundingClientRect().height
        ? b
        : a,
    );
    const min = lowest.getBoundingClientRect().height;
    if (Math.abs(min - want) > 1.5) {
      let wrapped = false;
      let squeezed = false;
      for (const cell of Array.from(
        lowest.querySelectorAll<HTMLElement>('td'),
      )) {
        const text = (cell.textContent ?? '').trim();
        if (text === '') continue;
        const wrap = wrapOf(cell);
        // Pieces stacked on purpose (a title over a subtitle) make the row two lines tall, and that is its content.
        if (wrap.lines < 2) {
          if (stackedLines(cell) >= 2) wrapped = true;
          continue;
        }
        wrapped = true;
        if (wrap.short < 24) squeezed = true;
      }
      if (!short && min > want + 1.5 && wrapped && !squeezed) {
        // Real wrapped text: the row is as tall as its text needs.
      } else {
        out.push(
          h.make(
            '22',
            'rowSize',
            min <= want + 1.5
              ? `Hàng thấp nhất của bảng cao ${min.toFixed(0)}px, luật ${want}px`
              : squeezed
                ? `Hàng thấp nhất cao ${min.toFixed(0)}px vì một ô ngắn bị ép xuống dòng (luật ${want}px; bảng cuộn ngang, không ép cột)`
                : `Hàng thấp nhất của bảng cao ${min.toFixed(0)}px mà không có chữ xuống dòng, luật ${want}px`,
            lowest,
          ),
        );
      }
    }
    const head = table.querySelector<HTMLElement>('thead > tr');
    if (head && h.visible(head) && (short || !ctx.touch)) {
      const hh = head.getBoundingClientRect().height;
      let lines = 1;
      for (const cell of Array.from(head.querySelectorAll<HTMLElement>('th')))
        lines = Math.max(lines, linesOf(cell));
      const expected = short ? 40 : 14 + 16 * Math.min(lines, 2);
      if (lines > 2)
        out.push(
          h.make(
            '22',
            'rowSize',
            `Tiêu đề cột xuống ${lines} dòng (luật: tối đa 2 dòng, không cắt)`,
            head,
          ),
        );
      else if (Math.abs(hh - expected) > 1.5)
        out.push(
          h.make(
            '22',
            'rowSize',
            short
              ? `Hàng tiêu đề của bảng bản ngắn cao ${hh.toFixed(0)}px, luật 40px`
              : `Hàng tiêu đề cao ${hh.toFixed(0)}px, luật ${expected}px cho ${lines} dòng (30px cho một dòng)`,
            head,
          ),
        );
    }
  }
  return h.collapse(out);
}

/** The tablet rule: something to press is at least 44px in both directions at 768 and 390 (a pseudo-element's touch area counts). */
export function touchTargets(h: H, ctx: CheckContext): Finding[] {
  if (!ctx.touch) return [];
  const out: Finding[] = [];
  const press =
    'a[href], button, [role=button], [role=tab], [role=menuitem], [role=switch], [role=checkbox], [role=combobox], input:not([type=hidden]), select, summary, textarea';
  for (const el of h.all2(press)) {
    if (!h.inPage(el)) continue;
    // A link inside running text is not a target of its own.
    if (
      el.tagName === 'A' &&
      el.closest('p, li') &&
      !el.closest('nav, [role=tablist]')
    ) {
      const s0 = h.style(el);
      if (s0.display === 'inline') continue;
    }
    const r = el.getBoundingClientRect();
    let w = r.width;
    let hh = r.height;
    for (const pseudo of ['::before', '::after']) {
      const s = getComputedStyle(el, pseudo);
      if (s.content === 'none' || s.position !== 'absolute') continue;
      w = Math.max(w, parseFloat(s.width) || 0);
      hh = Math.max(hh, parseFloat(s.height) || 0);
    }
    // A checkbox hidden under its label: the label is the target.
    const label = el.closest('label');
    if (label && label !== el) {
      const lr = label.getBoundingClientRect();
      w = Math.max(w, lr.width);
      hh = Math.max(hh, lr.height);
    }
    if (w < 43.5 || hh < 43.5) {
      out.push(
        h.make(
          'touch',
          'touch',
          `Vùng chạm ${Math.round(w)}×${Math.round(hh)}px, dưới 44px`,
          el,
        ),
      );
    }
  }
  return h.collapse(out);
}

/**
 * Owner 2026-12-06 (the voucher list: the column rule ran through the "P" of "PKT-…" and over the select tick):
 * the real text box of a cell (Range, not the cell's box) stays at least 4px from the column lines, a checkbox at least 8px and entirely
 * inside its cell; a column head never ends in "…" (rule 22).
 */
export function cellPadding(h: H, _ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const CELL =
    'td, th, [role=gridcell], [role=cell], [role=columnheader], [data-doc-col]';
  const kindOf = (el: Element) =>
    el.closest('[data-slot=doc-lines]')
      ? 'dòng chứng từ'
      : el.closest('[data-slot=data-table]')
        ? 'danh sách'
        : 'bảng khác';
  for (const cell of h.all2(CELL)) {
    if (!h.inPage(cell) || !h.visible(cell)) continue;
    // A line card of a short frame has no column lines to keep away from.
    if (cell.closest('[data-short-card]')) continue;
    const box = cell.getBoundingClientRect();
    if (box.width < 12) continue;
    // The text: every visible text node of the cell, outside nested cells and descendants that scroll or clip on purpose.
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    let left = Infinity;
    let right = -Infinity;
    let sample: Element | null = null;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent || !n.textContent.trim()) continue;
      const parent = n.parentElement;
      if (!parent || !h.visible(parent)) continue;
      if (parent.closest(CELL) !== cell) continue;
      // `CutText` ends in its own ellipsis inside its box; its overflowing text is not the cell's text edge.
      if (parent.closest('[data-slot=cut-text]')) continue;
      // Nor is a name of a short frame that its own box cuts with "…" and shows whole on hover.
      if (h.wholeOnHover(parent)) {
        let ownBox = false;
        for (
          let p: Element | null = parent;
          p && p !== cell;
          p = p.parentElement
        )
          if (h.style(p).textOverflow === 'ellipsis') ownBox = true;
        if (ownBox) continue;
      }
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width < 1) continue;
      left = Math.min(left, r.left);
      right = Math.max(right, r.right);
      sample = sample ?? parent;
    }
    if (sample && left !== Infinity) {
      const lo = left - box.left;
      const hi = box.right - right;
      if (lo < 4 || hi < 4)
        out.push(
          h.make(
            'table',
            'cellPadding',
            `Chữ trong ô sát đường kẻ cột: cách mép ${lo < 4 ? 'trái' : 'phải'} ${Math.round(Math.min(lo, hi))}px, cần ít nhất 4px (bảng ${kindOf(cell)})`,
            sample,
          ),
        );
    }
    for (const box2 of Array.from(
      cell.querySelectorAll<HTMLElement>(
        'input[type=checkbox], [role=checkbox]',
      ),
    )) {
      if (!h.visible(box2) || box2.closest(CELL) !== cell) continue;
      const r = box2.getBoundingClientRect();
      // A finger-sized hit area (44px under touch) draws the same 16px tick in its middle: the tick is what must clear the lines.
      const drawn = Math.min(r.width, 16);
      const mid = r.left + r.width / 2;
      const lo = mid - drawn / 2 - box.left;
      const hi = box.right - (mid + drawn / 2);
      if (lo < 10 || hi < 10)
        out.push(
          h.make(
            'table',
            'cellPadding',
            `Ô tick sát hoặc đè đường kẻ cột: cách mép ${lo < hi ? 'trái' : 'phải'} ${Math.round(Math.min(lo, hi))}px, cần ít nhất 10px tới mỗi đường kẻ (luật 22a) (bảng ${kindOf(cell)})`,
            box2,
          ),
        );
    }
    // In a short frame the cells of the rows carry `data-doc-col` as well, and a name in them may be cut: only the head is a heading.
    const heading = h.shortOf(cell)
      ? 'th, [role=columnheader]'
      : 'th, [role=columnheader], [data-doc-col]';
    if (cell.matches(heading)) {
      for (const el of [
        cell,
        ...Array.from(cell.querySelectorAll<HTMLElement>('*')),
      ]) {
        if (!h.visible(el) || !h.ownText(el)) continue;
        const s = h.style(el);
        if (
          s.textOverflow === 'ellipsis' &&
          el.scrollWidth > el.clientWidth + 1
        ) {
          out.push(
            h.make(
              '22',
              'cellPadding',
              `Tiêu đề cột bị cắt bằng "…" (${h.text(el).slice(0, 24)}) (bảng ${kindOf(cell)})`,
              el,
            ),
          );
          break;
        }
      }
    }
  }
  // The tick of the head row sits in line with the ticks of the rows (same centre, within 1.5px).
  for (const table of h.all2('table, [role=table], [role=grid]')) {
    if (!h.inPage(table)) continue;
    const ticks = Array.from(
      table.querySelectorAll<HTMLElement>(
        'input[type=checkbox], [role=checkbox]',
      ),
    ).filter((el) => h.visible(el));
    const head = ticks.filter((el) =>
      el.closest('thead, [role=columnheader], th'),
    );
    const body = ticks.filter(
      (el) => !el.closest('thead, [role=columnheader], th'),
    );
    if (head.length === 0 || body.length === 0) continue;
    const hc = head[0].getBoundingClientRect();
    const hx = hc.left + hc.width / 2;
    const bc = body[0].getBoundingClientRect();
    const bx = bc.left + bc.width / 2;
    if (Math.abs(hx - bx) > 1.5)
      out.push(
        h.make(
          'table',
          'cellPadding',
          `Ô tick ở dòng tiêu đề lệch ô tick ở các dòng ${Math.round(Math.abs(hx - bx))}px (luật 22a)`,
          head[0],
        ),
      );
  }
  return h.collapse(out);
}
