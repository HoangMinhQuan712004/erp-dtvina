/* global document, NodeFilter, getComputedStyle */
// Rules 27 to 33 of .agents/rules/record-layout.md ("Space, alignment, empty and editable states", owner 2026-12-06).
// Each function is serialised into the page: it may use only `h`, `ctx` and page globals (no imports, no module constants).
import type { CheckContext, Finding, H } from './helpers.ts';

/** Rule 27: a two-column record has content in its right column; no blank width over 300px, no lone block above a blank 60%. */
export function emptyColumn(h: H, ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const pairs = [
    ['[data-slot=record-main]', '[data-slot=record-side]'],
    ['[data-slot=document-main]', '[data-slot=document-totals-slot]'],
  ];
  const found = pairs.find(
    ([a, b]) => h.scope.querySelector(a) && h.scope.querySelector(b),
  );
  if (!found || ctx.kind !== 'record') return out;
  const main = h.scope.querySelector<HTMLElement>(found[0])!;
  const side = h.scope.querySelector<HTMLElement>(found[1])!;
  const m = main.getBoundingClientRect();
  const s = side.getBoundingClientRect();
  // Only when the two really stand side by side (the narrow pane has one column, which is right).
  if (!(s.left >= m.right - 2 && s.width > 100 && m.width > 100)) return out;
  if (m.width + s.width < 1024) return out;
  const leaves = Array.from(side.querySelectorAll<HTMLElement>('*')).filter(
    (el) => {
      if (!h.visible(el)) return false;
      const own = h.ownText(el);
      return (
        Boolean(own) ||
        ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'SVG', 'IMG'].includes(
          el.tagName.toUpperCase(),
        )
      );
    },
  );
  if (leaves.length === 0) {
    out.push(
      h.make(
        '27',
        'emptyColumn',
        'Cột phải không có nội dung nào (luật 27: bỏ cột, thân dùng cả chiều rộng)',
        side,
      ),
    );
    return out;
  }
  let right = s.left;
  let bottom = s.top;
  for (const el of leaves) {
    const r = el.getBoundingClientRect();
    right = Math.max(right, r.right);
    bottom = Math.max(bottom, r.bottom);
  }
  const blankW = Math.round(s.right - right);
  if (blankW > 300)
    out.push(
      h.make(
        '27',
        'emptyColumn',
        `Cột phải trống ${blankW}px bề ngang (luật 27: trên 300px)`,
        side,
      ),
    );
  const visibleH = Math.min(s.bottom, h.win.innerHeight) - s.top;
  const blankH = Math.min(s.bottom, h.win.innerHeight) - bottom;
  if (visibleH > 200 && blankH / visibleH > 0.6) {
    // One block only (a lone card or totals) above the blank space.
    const blocks = new Set<Element>();
    for (const el of leaves) {
      let cur: Element = el;
      while (cur.parentElement && cur.parentElement !== side)
        cur = cur.parentElement;
      blocks.add(cur);
    }
    out.push(
      h.make(
        '27',
        'emptyColumn',
        `Cột phải chỉ có ${blocks.size} khối, dưới trống ${Math.round((blankH / visibleH) * 100)}% chiều cao (luật 27: trên 60%)`,
        side,
        { suspect: blocks.size > 1 },
      ),
    );
  }
  return out;
}

/** Rule 28: an approved record's read view mixes full-size inputs with read-only text in one grid (a suspicion, counted). */
export function readViewInputs(h: H, ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  // Only an approved record or one in view mode: a draft being edited (the document bar is up) is not measured.
  if (ctx.kind !== 'record' || ctx.mode !== 'view') return out;
  if (/:draft/.test(ctx.screen ?? '')) return out;
  if (h.scope.querySelector('[data-slot=doc-bar]')) return out;
  // A catalog record that edits live (no "Sửa" gate, owner rule 12-13) draws its controls on purpose.
  if (h.scope.querySelector('[data-slot=catalog-record][data-mode=edit]'))
    return out;
  const body =
    h.scope.querySelector<HTMLElement>(
      '[data-slot=record-main], [data-slot=document-main]',
    ) ?? h.scope;
  const inputs = Array.from(
    body.querySelectorAll<HTMLElement>('input, select, textarea'),
  ).filter((el) => {
    if (!h.visible(el)) return false;
    const t = (el as HTMLInputElement).type;
    if (t === 'checkbox' || t === 'radio' || t === 'hidden') return false;
    if (el.closest('[data-slot=doc-lines], [data-slot=data-table], table'))
      return false;
    const s = h.style(el);
    const r = el.getBoundingClientRect();
    return (
      r.height >= 32 &&
      s.borderTopStyle === 'solid' &&
      parseFloat(s.borderTopWidth) > 0
    );
  });
  const seen = new Set<Element>();
  for (const el of inputs) {
    const grid = el.parentElement?.parentElement ?? el.parentElement;
    if (!grid || seen.has(grid)) continue;
    // Read-only text in the same grid: a sibling cell with text and no control.
    const cells = Array.from(grid.children);
    const hasText = cells.some(
      (c) =>
        !c.querySelector('input, select, textarea') && h.text(c).length > 0,
    );
    if (!hasText) continue;
    seen.add(grid);
    out.push(
      h.make(
        '28',
        'readViewInputs',
        'Chế độ xem trộn ô nhập cỡ đầy với chữ chỉ đọc trong một lưới (luật 28)',
        el,
        { suspect: true },
      ),
    );
  }
  return out;
}

/** Rule 29: a box with overflow hidden or a line clamp cuts its own content vertically (the address under the party name). */
export function verticalCut(h: H, _ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  for (const el of h.all2('*')) {
    if (!h.inPage(el) || !h.visible(el)) continue;
    const s = h.style(el);
    const hidden = s.overflowY === 'hidden' || s.overflowY === 'clip';
    const clamp =
      s.webkitLineClamp !== undefined &&
      s.webkitLineClamp !== 'none' &&
      s.webkitLineClamp !== '';
    if (!hidden && !clamp) continue;
    if (['HTML', 'BODY', 'MAIN'].includes(el.tagName)) continue;
    // A diagram's pannable canvas (React Flow's wrapper) hides its overflow by design; see the same exception in checks/text.ts.
    if (el.matches('.react-flow')) continue;
    if (el.closest('[data-state=closed], [aria-hidden=true], .sr-only'))
      continue;
    if (el.scrollHeight <= el.clientHeight + 1) continue;
    if (el.clientHeight < 4) continue;
    if (!h.text(el)) continue;
    // A name held to two lines in a short frame, whole on hover (short-form.md, "Party card").
    if (clamp && h.wholeOnHover(el)) continue;
    if (h.onlyHitAreaCut(el)) continue;
    out.push(
      h.make(
        '29',
        'verticalCut',
        `Hộp cắt chữ theo chiều dọc (nội dung cao ${el.scrollHeight}px, hộp ${el.clientHeight}px)`,
        el,
        { suspect: !clamp },
      ),
    );
  }
  return h.collapse(out);
}

/**
 * Rule 30 (owner 2026-12-12, replacing the first-line alignment of 2026-12-06): every cell of a table row is centred on the
 * row's height, so a one-line cell sits in the middle beside a neighbour that takes two lines. A cell whose text block
 * is more than 4px off the middle of its cell is a defect (a `vertical-align: top` or `align-top` that was left).
 */
export function rowAlign(h: H, _ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const rows = h
    .all2('tr, [role=row], [data-doc-row]')
    // A line on a phone is a card in a short frame: its parts stand under each other, there is no row to be centred on.
    .filter((row) => h.inPage(row) && !row.matches('[data-short-card]'));
  /** The box of the cell's visible text, or null when it holds none. */
  const textBox = (cell: Element): { top: number; bottom: number } | null => {
    let top = Infinity;
    let bottom = -Infinity;
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent || !n.textContent.trim()) continue;
      const parent = n.parentElement;
      if (!parent || !h.visible(parent)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const rect of Array.from(range.getClientRects())) {
        if (rect.height < 4) continue;
        top = Math.min(top, rect.top);
        bottom = Math.max(bottom, rect.bottom);
      }
    }
    // The item cell of a short frame stacks the name over a description that is typed in (a box, no text node): both are its content.
    if (h.shortOf(cell))
      for (const box of Array.from(
        cell.querySelectorAll('[data-short-description]'),
      )) {
        const rect = box.getBoundingClientRect();
        if (rect.height < 4) continue;
        top = Math.min(top, rect.top);
        bottom = Math.max(bottom, rect.bottom);
      }
    return top === Infinity ? null : { top, bottom };
  };
  for (const row of rows) {
    const cells = Array.from(row.children).filter((c) => {
      const r = c.getBoundingClientRect();
      return r.width > 4 && r.height > 4;
    });
    if (cells.length < 2) continue;
    let worst: { cell: Element; off: number } | null = null;
    for (const cell of cells) {
      const box = textBox(cell);
      if (!box) continue;
      const rect = cell.getBoundingClientRect();
      const off = (box.top + box.bottom) / 2 - (rect.top + rect.bottom) / 2;
      if (Math.abs(off) > 4 && (!worst || Math.abs(off) > Math.abs(worst.off)))
        worst = { cell, off };
    }
    if (worst)
      out.push(
        h.make(
          '30',
          'rowAlign',
          `Chữ của ô lệch ${Math.round(Math.abs(worst.off))}px so với giữa chiều cao hàng (luật 30: căn giữa)`,
          worst.cell,
        ),
      );
  }
  return h.collapse(out);
}

/**
 * A line card that is read (`DocLines` at 390): each fact is "label at the start, value at the end of the same line"; a label with
 * no value, or a value that sits under its label, is the card the owner rejected on 2026-12-20 (components.md, "Thẻ dòng").
 * A card being edited holds inputs and is left out.
 */
export function cardFacts(h: H, _ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  for (const cell of h.all2('[data-doc-row] [data-doc-cell][data-card-role]')) {
    if (!h.inPage(cell) || !h.visible(cell)) continue;
    if (cell.querySelector('input, select, textarea, button, [role=combobox], [role=switch]')) continue;
    const parts = Array.from(cell.children) as HTMLElement[];
    const label = parts.find((el) => el.classList.contains('text-xs'));
    const value = parts.find((el) => el !== label);
    if (!label || !value) continue;
    const text = (value.textContent ?? '').trim();
    const hasIcon = value.querySelector('svg, img, button');
    if (!text && !hasIcon) {
      out.push(
        h.make('card', 'cardFacts', `Nhãn "${(label.textContent ?? '').trim()}" của thẻ không có giá trị`, cell),
      );
      continue;
    }
    const l = label.getBoundingClientRect();
    const v = value.getBoundingClientRect();
    if (v.top >= l.bottom - 2 && l.width > 0 && v.height > 0)
      out.push(
        h.make('card', 'cardFacts', `Giá trị nằm dưới nhãn "${(label.textContent ?? '').trim()}" thay vì cùng dòng ở bên phải`, cell),
      );
  }
  // The main figure of a read card (`data-card-main`, beside the name): never glued to the name (12px at least, 11 measured, between the name's
  // last text and the figure) and never wrapped on a second line.
  for (const main of h.all2('[data-doc-row] [data-card-main]')) {
    if (!h.inPage(main) || !h.visible(main)) continue;
    const name = main.closest('[data-doc-row]')?.querySelector('[data-doc-name]');
    if (!name) continue;
    // The gap is measured between the text of the name and the text of the figure (the boxes have padding of their own).
    const textRects = (box: Element): DOMRect[] => {
      const rects: DOMRect[] = [];
      const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!(node.textContent ?? '').trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        rects.push(...Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0));
      }
      return rects;
    };
    const figure = textRects(main);
    if (!figure.length) continue;
    const m = main.getBoundingClientRect();
    const figureLeft = Math.min(...figure.map((r) => r.left));
    const near = textRects(name).filter((r) => r.bottom > m.top && r.top < m.bottom);
    const gap = near.length ? figureLeft - Math.max(...near.map((r) => r.right)) : 99;
    if (gap < 11)
      out.push(
        h.make('card', 'cardFacts', `Số chính của thẻ cách tên chỉ ${Math.round(gap)}px (cần từ 12px)`, main),
      );
    const fontSize = parseFloat(getComputedStyle(main).fontSize) || 14;
    if (m.height > fontSize * 1.9)
      out.push(h.make('card', 'cardFacts', 'Số chính của thẻ bị xuống dòng', main));
  }
  return h.collapse(out);
}

/** Rule 31: a table heading with a 0 and nothing under it that says what to do. */
export function emptyTable(h: H, ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  if (ctx.kind !== 'record') return out;
  for (const box of h.all2('[data-slot=doc-lines], [data-slot=data-table]')) {
    if (!h.inPage(box) || !h.visible(box)) continue;
    const rows = box.querySelectorAll(
      '[data-doc-row], tbody tr, [role=row]:not(:first-child)',
    );
    if (rows.length > 0) continue;
    // The guidance: some line of text in the box that is not a column head or a button.
    const guidance = Array.from(box.querySelectorAll<HTMLElement>('*')).some(
      (el) =>
        !el.closest('th, thead, button, [role=columnheader]') &&
        h.ownText(el).length > 8 &&
        h.visible(el),
    );
    if (guidance) continue;
    // A heading with the number 0 next to or above the box.
    const section = box.parentElement;
    const heading = section
      ? Array.from(
          section.querySelectorAll<HTMLElement>(
            'h1,h2,h3,h4,h5,[data-slot*=title],[data-slot*=heading]',
          ),
        ).find((el) => /(^|[^\d.,])0($|[^\d.,])/.test(h.text(el)))
      : null;
    const zero =
      heading ??
      (section && /(^|[^\d.,])\(?0\)?\s*$/.test(h.text(section).slice(0, 80))
        ? section
        : null);
    if (!zero) continue;
    out.push(
      h.make(
        '31',
        'emptyTable',
        'Bảng trống chỉ có tiêu đề với số 0, không có dòng nào nói cách thêm dòng (luật 31)',
        box,
        { suspect: true },
      ),
    );
  }
  return h.collapse(out);
}

/** Rule 32: editable inputs look editable (white, dark text, one surface), disabled ones look locked (padlock). */
export function inputSurface(h: H, _ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const controls = h.all2('input, textarea, select').filter((el) => {
    const t = (el as HTMLInputElement).type;
    if (t === 'checkbox' || t === 'radio' || t === 'hidden' || t === 'file')
      return false;
    return h.inPage(el) && h.visible(el);
  });
  const surface = (el: Element): [number, number, number, number] => {
    let cur: Element | null = el;
    while (cur) {
      const c = h.rgba(h.style(cur).backgroundColor);
      if (c && c[3] > 0.05) return c;
      cur = cur.parentElement;
    }
    return [255, 255, 255, 1];
  };
  const lum = (c: number[]) =>
    (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
  const editable = controls.filter((el) => {
    const i = el as HTMLInputElement;
    return !i.disabled && !i.readOnly;
  });
  // One form: the nearest section or fold that holds several editable inputs. A surface that differs from its neighbours' is the odd one.
  const groups = new Map<Element, HTMLElement[]>();
  for (const el of editable) {
    // A line the form marks invalid (`data-invalid`) is tinted on purpose: its inputs are not the odd ones out.
    if (el.closest('[data-invalid]')) continue;
    const g =
      el.closest('form, [data-slot=doc-fold], section, [data-slot=card]') ??
      h.scope;
    groups.set(g, [...(groups.get(g) ?? []), el]);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const bgs = list.map((el) => lum(surface(el)));
    const sorted = [...bgs].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    list.forEach((el, i) => {
      if (Math.abs(bgs[i] - median) > 0.04)
        out.push(
          h.make(
            '32',
            'inputSurface',
            'Ô nhập có nền khác các ô nhập sửa được cạnh nó trong cùng form (luật 32: một mặt ô)',
            el,
          ),
        );
    });
  }
  for (const el of editable) {
    const i = el as HTMLInputElement;
    // A box without a placeholder has none to look like: its ::placeholder colour is only the inherited text colour.
    if (!i.value || !i.placeholder) continue;
    const color = h.rgba(h.style(el).color);
    const ph = h.rgba(getComputedStyle(el, '::placeholder').color);
    if (!color) continue;
    const dim =
      color[3] < 0.6 ||
      (ph !== null &&
        Math.abs(color[0] - ph[0]) +
          Math.abs(color[1] - ph[1]) +
          Math.abs(color[2] - ph[2]) <
          12 &&
        Math.abs(color[3] - ph[3]) < 0.05);
    if (dim)
      out.push(
        h.make(
          '32',
          'inputSurface',
          'Ô sửa được đã có giá trị mà chữ mờ như placeholder (luật 32: chữ đậm)',
          el,
        ),
      );
  }
  for (const el of controls) {
    const i = el as HTMLInputElement;
    if (!i.disabled && !i.readOnly) continue;
    // In the table of a short frame the grey ground is the sign of "read only", no padlock (short-form.md, "Tables"): `shortTable`
    // measures that ground.
    if (h.shortOf(el) && el.closest('[data-short-table] [role=cell]')) continue;
    const s = h.style(el);
    const drawn =
      parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle === 'solid';
    if (!drawn) continue;
    const scope =
      el.closest('[data-slot=field], label, div') ?? el.parentElement;
    const lock =
      scope?.querySelector('svg.lucide-lock, [data-slot=lock]') ?? null;
    if (!lock)
      out.push(
        h.make(
          '32',
          'inputSurface',
          'Ô khoá hoặc chỉ đọc vẽ như ô nhập mà không có ổ khoá (luật 32)',
          el,
          { suspect: true },
        ),
      );
  }
  return h.collapse(out);
}

/**
 * Rule 33: collects the first tab's name and the save and confirm buttons' labels. Not an error of one screen: the report counts the
 * distinct names per kind of screen and lists the ones that differ. Findings carry rule `33` and the name in `sample`.
 */
export function names(h: H, ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  if (ctx.kind !== 'record') return out;
  const first = h.scope.querySelector<HTMLElement>('[role=tab]');
  if (first)
    out.push(
      h.make('33', 'names', 'Tên tab đầu', first, {
        group: 'tab đầu',
        sample: h
          .text(first)
          .replace(/\s*\d+\s*$/, '')
          .trim(),
      }),
    );
  const saves = h
    .all('[data-slot=record-save], [data-slot=doc-bar-primary]')
    .filter((b) => h.visible(b));
  for (const b of saves)
    out.push(
      h.make('33', 'names', 'Nút lưu', b, {
        group: 'nút lưu',
        sample: h.text(b).trim(),
      }),
    );
  const confirms = h
    .all('[data-slot=record-header] button, [data-slot=doc-bar] button')
    .filter(
      (b) =>
        h.visible(b) &&
        /xác nhận|duyệt|confirm|submit/i.test(h.text(b)) &&
        !b.matches('[data-slot=record-save], [data-slot=doc-bar-primary]'),
    );
  for (const b of confirms)
    out.push(
      h.make('33', 'names', 'Nút xác nhận', b, {
        group: 'nút xác nhận',
        sample: h.text(b).trim(),
      }),
    );
  return out;
}
