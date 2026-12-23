/* global document, getComputedStyle */
import type { CheckContext, Finding, H } from './helpers.ts';

// The checks of the defects the owner caught again and again (components.md, "Tự soát trước khi báo xong"). Each is serialised into
// the page, so it uses only `h`, `ctx` and the page's globals. Every message ends with the width it was measured at.

/** Rule 22: the placeholder of a picker or select ("Chọn đơn vị tính") is never cut, with or without a tooltip. */
export function placeholderCut(h: H, ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const triggers = h.all2(
    '[data-slot=catalog-picker], [data-slot=select-trigger], [role=combobox]',
  );
  for (const trigger of triggers) {
    if (!h.inPage(trigger)) continue;
    const empty = trigger.hasAttribute('data-placeholder') ||
      trigger.querySelector('[data-placeholder]') !== null;
    for (const el of h.all2('*', trigger)) {
      if (!h.ownText(el)) continue;
      const placeholder =
        empty ||
        el.closest('.text-muted-foreground') !== null ||
        el.hasAttribute('data-placeholder');
      if (!placeholder) continue;
      // The cut may be on the text's own box or on the box that holds it (CutText).
      let cut: Element | null = null;
      for (let p: Element | null = el; p && p !== trigger.parentElement; p = p.parentElement) {
        if (p.scrollWidth > p.clientWidth + 1 && p.clientWidth > 0) {
          const s = h.style(p);
          if (s.overflowX !== 'visible' || s.textOverflow === 'ellipsis') {
            cut = p;
            break;
          }
        }
      }
      if (!cut) continue;
      out.push(
        h.make(
          '22',
          'placeholderCut',
          `Chữ gợi ý "${h.ownText(el).slice(0, 40)}" bị cắt trong ô chọn (rộng ${cut.scrollWidth}px trong ô ${cut.clientWidth}px) ở ${ctx.width}px: rút còn "Chọn" hoặc cho ô rộng thêm`,
          cut,
        ),
      );
      break;
    }
  }
  return h.collapse(out);
}

/** Rule 22 and 34: nothing of a record's pane or of a picker sticks out of its right edge. */
export function paneOverflow(h: H, ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const containers = h.all2(
    '[data-slot=record-main], [data-slot=record-side], [data-short-left], [data-short-right], [data-slot=catalog-picker], [data-slot=select-trigger]',
  );
  for (const box of containers) {
    if (!h.inPage(box)) continue;
    const limit = box.getBoundingClientRect().right;
    const isTrigger = box.matches('[data-slot=catalog-picker], [data-slot=select-trigger]');
    let worst: { el: Element; over: number } | null = null;
    for (const el of h.all2('*', box)) {
      if (el instanceof SVGElement && el.closest('svg') !== el) continue;
      // A line table or a data table has its own frame that scrolls sideways: other checks measure it.
      if (el.closest('[data-radix-popper-content-wrapper], [role=listbox], [data-ui-audit-skip], [data-slot=doc-lines], [data-slot=data-table]')) continue;
      // Something inside a scroller of its own (a table that scrolls sideways) is meant to be wider than the pane.
      const scroller = h.scrollerOf(el);
      if (scroller && scroller !== box && box.contains(scroller)) continue;
      const position = h.style(el).position;
      if (position === 'fixed' || position === 'absolute') continue;
      const over = el.getBoundingClientRect().right - limit;
      if (over > 1 && (!worst || over > worst.over)) worst = { el, over };
    }
    if (worst)
      out.push(
        h.make(
          '34',
          'paneOverflow',
          `${isTrigger ? 'Ô chọn' : 'Ngăn bản ghi'}: một phần tử vượt mép phải ${Math.round(worst.over)}px ở ${ctx.width}px`,
          worst.el,
        ),
      );
  }
  return h.collapse(out);
}

/** Rule 3 of the list: a figure is drawn in the plain text colour; only a status word is coloured. */
export function numberColour(h: H, ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  // A cell of a table or a card whose text is a figure only (a constant outside would not travel into the page).
  const FIGURE = /^[-+−]?\d[\d.,\s]*\s?(%|đ|₫|VND|USD|\$)?$/u;
  const plain = new Set<string>([h.style(document.body).color]);
  const probe = document.createElement('span');
  probe.className = 'text-muted-foreground';
  probe.textContent = ' ';
  document.body.append(probe);
  plain.add(getComputedStyle(probe).color);
  probe.remove();
  const figures = h
    .all2(
      'td *, [role=cell] *, [data-doc-cell] *, [data-card-role] *, td, [role=cell]',
    )
    .filter(
      (el) =>
        h.inPage(el) &&
        el.children.length === 0 &&
        FIGURE.test(h.text(el)) &&
        !el.closest(
          'a, button, [data-slot=badge], [data-slot=status-badge], [data-slot=progress]',
        ),
    );
  // The plain colour of a figure is the one most figures of the screen have (the table text colour); a figure in any other
  // colour, besides the body and muted text colours, is coloured.
  const count = new Map<string, number>();
  for (const el of figures) {
    const colour = h.style(el).color;
    count.set(colour, (count.get(colour) ?? 0) + 1);
  }
  let common = '';
  let most = 0;
  for (const [colour, n] of count)
    if (n > most) {
      common = colour;
      most = n;
    }
  plain.add(common);
  for (const el of figures) {
    const colour = h.style(el).color;
    if (plain.has(colour)) continue;
    out.push(
      h.make(
        '3',
        'numberColour',
        `Số "${h.text(el).slice(0, 20)}" có màu ${colour}, khác màu chữ thường ở ${ctx.width}px (chỉ chữ trạng thái được có màu)`,
        el,
      ),
    );
  }
  return h.collapse(out);
}

/** Rule 22b: a quantity, price, percent or amount cell holds a figure and nothing else ("Không có" has no place in it). */
export function numberText(h: H, ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  // A cell of a table or a card whose text is a figure only (a constant outside would not travel into the page).
  const FIGURE = /^[-+−]?\d[\d.,\s]*\s?(%|đ|₫|VND|USD|\$)?$/u;
  const cells = h.all2(
    '[data-doc-role=quantity], [data-doc-role=rate], [data-doc-role=percent], [data-doc-role=amount], [data-card-role=quantity], [data-card-role=rate], [data-card-role=percent], [data-card-role=amount]',
  );
  for (const cell of cells) {
    if (!h.inPage(cell)) continue;
    if (cell.querySelector('input, select, textarea, [role=combobox]')) continue;
    const inCard = cell.hasAttribute('data-card-role');
    // A card's cell holds its label and its value: the value is the last box.
    const valueBox = inCard && cell.children.length > 1 ? cell.lastElementChild : cell;
    const own = h.text(valueBox ?? cell);
    if (!own || own === '-' || own === '—') continue;
    // A card joins the unit to its quantity ("2.000 Cái"); a table has the unit in a column of its own.
    const allowed = inCard
      // The unit is a name of up to four words and may carry digits ("Cái c5d91" is a unit made by a test).
      ? /^[-+−]?\d[\d.,\s]*\s?(%|đ|₫|VND|USD|\$|[^\d\s]\S{0,15}(\s\S{1,15}){0,3})?$/u
      : FIGURE;
    if (allowed.test(own)) continue;
    out.push(
      h.make(
        '22b',
        'numberText',
        `Ô số chứa chữ "${own.slice(0, 30)}" ở ${ctx.width}px: ô số chỉ chứa số${inCard ? ' và đơn vị' : ''}`,
        cell,
      ),
    );
  }
  return h.collapse(out);
}

/** A group made only of switches fills its rows: a lone quarter-wide switch leaves the rest of the row empty; its label stays on one line. */
export function switchGap(h: H, ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  for (const grid of h.all2('[data-slot=catalog-grid]')) {
    if (!h.inPage(grid)) continue;
    const cells = Array.from(grid.children).filter(
      (c): c is HTMLElement => c instanceof HTMLElement && h.visible(c),
    );
    if (!cells.length) continue;
    const switches = cells.filter((c) => c.querySelector('[data-slot=switch-cell]'));
    if (switches.length !== cells.length) continue;
    const width = grid.getBoundingClientRect().width;
    const rows = new Map<number, HTMLElement[]>();
    for (const cell of cells) {
      const top = Math.round(cell.getBoundingClientRect().top / 4);
      rows.set(top, [...(rows.get(top) ?? []), cell]);
    }
    for (const row of rows.values()) {
      const used = row.reduce((sum, c) => sum + c.getBoundingClientRect().width, 0);
      if (width > 0 && used < width * 0.6)
        out.push(
          h.make(
            '24',
            'switchGap',
            `Nhóm toàn công tắc: một hàng chỉ chiếm ${Math.round((used / width) * 100)}% bề rộng, phần còn lại trống, ở ${ctx.width}px`,
            row[0]!,
          ),
        );
    }
    for (const cell of switches) {
      const label = cell.querySelector<HTMLElement>('[data-slot=switch-cell] > span');
      if (label && label.getBoundingClientRect().height > 28)
        out.push(
          h.make(
            '22',
            'switchGap',
            `Nhãn công tắc "${h.text(label).slice(0, 30)}" bị bẻ thành nhiều dòng ở ${ctx.width}px`,
            label,
          ),
        );
    }
  }
  return h.collapse(out);
}
