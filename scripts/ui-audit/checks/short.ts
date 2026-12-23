/* global document, innerHeight, innerWidth */
// The short frame of a project with `fullEntry` off (`.agents/rules/short-form.md`, owner 2026-12-22): the numbers he approved. An entry
// frame carries `data-short-form`, a view frame `data-short-form="view"`; without the mark nothing here is measured, and the full
// edition keeps its own rules. Serialised into the page: only `h`, `ctx` and page globals.
import type { CheckContext, Finding, H } from './helpers.ts';

/** The frame: the columns by the width of the pane, 46px facts, 62px choices, the 84px totals strip, the foot on the drawer's bottom. */
export function shortLayout(h: H, ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const report = (msg: string, el: Element) =>
    out.push(h.make('short', 'shortLayout', msg, el));
  const off = (value: number, want: number, play = 1.5) =>
    Math.abs(value - want) > play;
  for (const frame of h.all2('[data-short-form]')) {
    const view = frame.getAttribute('data-short-form') === 'view';
    const pane = frame.clientWidth;
    const left = frame.querySelector<HTMLElement>('[data-short-left]');
    const right = frame.querySelector<HTMLElement>('[data-short-right]');
    if (left && right && h.visible(left) && h.visible(right)) {
      const l = left.getBoundingClientRect();
      const r = right.getBoundingClientRect();
      if (pane >= 900) {
        const want = pane >= 1180 ? 372 : 300;
        if (r.left < l.right - 2)
          report(
            `Cột thông tin không đứng bên trái cột chính (ngăn rộng ${pane}px, luật: hai cột từ 900px)`,
            left,
          );
        if (off(l.width, want))
          report(
            `Cột trái rộng ${Math.round(l.width)}px, luật ${want}px khi ngăn rộng ${pane}px`,
            left,
          );
        const blocks = (box: HTMLElement) =>
          Array.from(box.children).filter(h.visible) as HTMLElement[];
        const edges: [HTMLElement, number][] = [[right, 24]];
        if (pane >= 1180) edges.push([left, 22]);
        for (const [box, padding] of edges) {
          const list = blocks(box);
          if (list.length === 0) continue;
          const pad =
            Math.min(...list.map((b) => b.getBoundingClientRect().left)) -
            box.getBoundingClientRect().left;
          if (off(pad, padding))
            report(
              `Lề ${box === left ? 'cột trái' : 'cột phải'} ${Math.round(pad)}px, luật ${padding}px`,
              box,
            );
          for (let i = 1; i < list.length; i += 1) {
            const gap =
              list[i].getBoundingClientRect().top -
              list[i - 1].getBoundingClientRect().bottom;
            if (gap > -1 && off(gap, 16))
              report(
                `Hai khối ở ${box === left ? 'cột trái' : 'cột phải'} cách nhau ${Math.round(gap)}px, luật 16px`,
                list[i],
              );
          }
        }
      } else if (r.top < l.bottom - 2)
        report(
          `Ngăn rộng ${pane}px (dưới 900px) thì cột thông tin phải nằm trên bảng`,
          left,
        );
    }
    for (const box of [
      ...h.all2('[data-short-columns], [data-short-left]', frame),
      ...(right ? [right] : []),
    ])
      if (box.scrollWidth > box.clientWidth + 1)
        report(
          `Khung bản ngắn tràn ngang ${box.scrollWidth - box.clientWidth}px ngoài bảng ở ${ctx.width}px`,
          box,
        );

    for (const fact of h.all2('[data-short-fact]', frame)) {
      const value = fact.querySelector('[data-short-fact-value]');
      if (value && /^[-–—]$/.test(h.text(value)))
        report(
          'Dòng thông tin trống để dấu gạch, phải ghi chữ mờ nói điều đang áp dụng',
          fact,
        );
      // A row with its error under it is taller for that sentence.
      if (fact.querySelector('[data-short-error]')) continue;
      const height = fact.getBoundingClientRect().height;
      if (off(height, 46))
        report(`Dòng thông tin cao ${Math.round(height)}px, luật 46px`, fact);
    }

    for (const list of h.all2('[data-short-choice-list]', frame)) {
      // A phone draws the stacked choice (the purpose of a material request) as one segmented row.
      if (pane < 640 && list.closest('[data-short-choices=stacked]')) continue;
      const cards = Array.from(
        list.querySelectorAll<HTMLElement>('[data-short-choice]'),
      ).filter(h.visible);
      for (const card of cards) {
        const height = card.getBoundingClientRect().height;
        if (off(height, 62))
          report(`Thẻ lựa chọn cao ${Math.round(height)}px, luật 62px`, card);
      }
      const widths = cards.map((c) => c.getBoundingClientRect().width);
      if (Math.max(...widths) - Math.min(...widths) > 1.5)
        report(
          `Các thẻ lựa chọn rộng không đều: ${Math.round(Math.min(...widths))} đến ${Math.round(Math.max(...widths))}px`,
          list,
        );
    }

    // Under 640px of pane the strip is the phone's own foot of figures.
    if (pane >= 640)
      for (const strip of h.all2('[data-short-totals]', frame)) {
        const height = strip.getBoundingClientRect().height;
        if (off(height, 84))
          report(`Dải tổng cao ${Math.round(height)}px, luật 84px`, strip);
      }
    if (pane >= 1180 && !ctx.touch)
      for (const row of h.all2('[data-short-toolbar]', frame)) {
        const height = row.getBoundingClientRect().height;
        if (off(height, 40))
          report(
            `Hàng tiêu đề của bảng cao ${Math.round(height)}px, luật 40px`,
            row,
          );
      }

    const bar = h.all2('[data-slot=doc-bar]', frame)[0];
    if (bar) {
      const drawer = frame.closest('[role=dialog]');
      const bottom = Math.min(
        innerHeight,
        drawer ? drawer.getBoundingClientRect().bottom : innerHeight,
      );
      const gap = bottom - bar.getBoundingClientRect().bottom;
      if (Math.abs(gap) > 2)
        report(
          `Chân ngăn lệch đáy ngăn ${Math.round(gap)}px ở ${ctx.width}px (tối đa 2px)`,
          bar,
        );
      if (view && !bar.querySelector('[data-slot=doc-bar-edited]'))
        report('Màn chỉ xem có chân ngăn khi chưa sửa gì', bar);
    } else if (!view) report('Form nhập không có chân ngăn ngay khi mở', frame);

    // The view's head belongs to its frame; a draft has the record page's head over the entry frame.
    const head = h.scope.querySelector<HTMLElement>(
      '[data-slot=record-header]',
    );
    if (head) {
      const chips = h.all2('[data-slot=badge][data-dot]', head);
      if (chips.length > 1)
        report(
          `Đầu ngăn có ${chips.length} nhãn trạng thái (${chips.map((c) => h.text(c)).join(', ')}), luật: một nhãn; giao, hoá đơn, tiền nằm ở dải tiến trình`,
          chips[1],
        );
    }
    const above = h
      .all2(
        '[data-slot=record-above] input, [data-slot=record-above] textarea, [data-slot=record-above] [role=combobox]',
      )
      .find((el) => !frame.contains(el));
    if (above)
      report(
        'Bản ngắn không có dải ô trên hàng thẻ: ô này thuộc cột trái',
        above,
      );
  }
  if (h.shortFrame && document.documentElement.scrollWidth > innerWidth + 1)
    report(
      `Trang tràn ngang ${document.documentElement.scrollWidth - innerWidth}px ở ${ctx.width}px`,
      h.shortFrame,
    );
  return h.collapse(out);
}

/** The tables of the frame: head 40, rows 62, no box and no shadow in a cell, the ground that says what can be edited. */
export function shortTable(h: H, _ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const report = (msg: string, el: Element) =>
    out.push(h.make('short', 'shortTable', msg, el));
  const surface = (el: Element): string => {
    for (let p: Element | null = el; p; p = p.parentElement) {
      const c = h.rgba(h.style(p).backgroundColor);
      if (c && c[3] > 0.05) return c.slice(0, 3).join(',');
    }
    return '255,255,255';
  };
  const CONTROL =
    'input:not([type=checkbox]):not([type=hidden]), textarea, select, [role=combobox], button[aria-haspopup], [data-slot=input-group]';
  // A frame of 2px inside the cell is the one being typed in, or the wrong one; any other shadow is a shadow.
  const shadowed = (el: Element): boolean =>
    [
      h.style(el),
      getComputedStyle(el, '::before'),
      getComputedStyle(el, '::after'),
    ].some(
      (s, i) =>
        (i === 0 || s.content !== 'none') &&
        s.boxShadow !== 'none' &&
        !/inset/.test(s.boxShadow),
    );

  for (const shell of h.all2('[data-short-form] [data-slot=doc-lines-shell]')) {
    if (h.inNestedDialog(shell)) continue;
    const body = shell.querySelector('[data-slot=doc-lines]');
    if (body?.getAttribute('data-layout') !== 'table') continue;
    const heads = h.all2('[role=columnheader]', shell);
    const head = heads[0]?.getBoundingClientRect().height ?? 40;
    if (Math.abs(head - 40) > 1.5)
      report(
        `Đầu bảng của bản ngắn cao ${Math.round(head)}px, luật 40px`,
        heads[0],
      );
    const rows = h
      .all('[data-doc-row]', shell)
      .map((row) =>
        (Array.from(row.children) as HTMLElement[]).filter(h.visible),
      )
      .filter((cells) => cells.length > 1);
    for (const cells of rows) {
      const height = cells[0].getBoundingClientRect().height;
      if (Math.abs(height - 62) > 1.5) {
        report(
          `Dòng của bảng bản ngắn cao ${Math.round(height)}px, luật 62px`,
          cells[0],
        );
        break;
      }
    }
    for (const el of [...heads, ...rows.flat()])
      if (shadowed(el)) {
        report('Cột đứng yên có bóng ở mép, bản ngắn không có bóng', el);
        break;
      }
    const first = rows[0];
    if (first) {
      const standing: [HTMLElement | undefined, string][] = [
        [first[0], '#'],
        [first.find((c) => c.matches('[data-doc-role=name]')), 'Mặt hàng'],
        [first[first.length - 1], 'nút cuối'],
      ];
      for (const [el, name] of standing)
        if (el && h.style(el).position !== 'sticky')
          report(`Cột "${name}" không đứng yên khi cuộn ngang`, el);
    }
    const quiet = (cell: Element) =>
      cell.matches(':hover, :focus-within') || cell.closest('[data-invalid]');
    const cells = rows
      .flat()
      .filter(
        (c) =>
          c.matches('[data-doc-cell]:not([data-doc-role=name])') && !quiet(c),
      );
    const editable = (cell: Element) =>
      Array.from(
        cell.querySelectorAll<HTMLInputElement>(
          'input, textarea, select, [role=combobox], button',
        ),
      ).some((c) => !c.disabled && !c.readOnly);
    const open = cells.filter(editable);
    const white = open[0] ? surface(open[0]) : '';
    const odd = open.find((c) => surface(c) !== white);
    if (odd) report('Hai ô sửa được trong một bảng có nền khác nhau', odd);
    const shut = cells.find((c) => !editable(c) && surface(c) === white);
    if (white && shut)
      report(
        'Ô chỉ xem hoặc máy tính có cùng nền với ô sửa được, phải nền xám nhạt',
        shut,
      );
    for (const cell of cells) {
      const boxed = Array.from(
        cell.querySelectorAll<HTMLElement>(CONTROL),
      ).find((c) => {
        if (!h.visible(c)) return false;
        const s = h.style(c);
        return parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== 'none';
      });
      if (!boxed) continue;
      report(
        'Ô nhập trong bảng bản ngắn có khung riêng, cả ô mới là khung',
        boxed,
      );
      break;
    }
  }

  // A table that is read: one ground throughout, and no shadow either.
  for (const table of h.all2(
    '[data-short-form=view] [data-slot=data-table] table',
  )) {
    for (const cell of h.all2('th, td', table))
      if (shadowed(cell)) {
        report('Cột đứng yên có bóng ở mép, bản ngắn không có bóng', cell);
        break;
      }
    for (const row of h.all2('tbody > tr', table)) {
      if (row.matches(':hover, [data-state=selected]')) continue;
      const cells = h.all2('td', row);
      const odd = cells.find((c) => surface(c) !== surface(cells[0]));
      if (!odd) continue;
      report('Bảng chỉ đọc có ô nền khác, phải nền trắng cả bảng', odd);
      break;
    }
  }

  for (const item of h.all2('[data-short-form] [data-short-item]')) {
    const picture = item.firstElementChild;
    if (!picture || picture.matches('[data-short-item-text]')) {
      report('Ô mặt hàng không có ảnh', item);
      continue;
    }
    const r = picture.getBoundingClientRect();
    if (Math.abs(r.width - 42) > 1.5 || Math.abs(r.height - 42) > 1.5)
      report(
        `Ảnh mặt hàng ${Math.round(r.width)}×${Math.round(r.height)}px, luật 42px`,
        picture,
      );
  }
  return h.collapse(out);
}
