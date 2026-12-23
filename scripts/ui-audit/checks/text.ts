/* global document, getComputedStyle */
import type { CheckContext, Finding, H } from './helpers.ts';

/** Rule 22: no text is cut. A box that hides its overflow (`text-overflow: ellipsis`, a line clamp, `overflow: hidden`) while its content is wider or taller than it. */
export function clip(h: H, _ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  for (const el of h.all2('*')) {
    if (!h.inPage(el) || el instanceof SVGElement) continue;
    if (!h.text(el)) continue;
    // A diagram's pannable canvas (React Flow's wrapper, `role=application`) hides its overflow by design: the panes inside
    // are wider than the frame (coordinator 2026-12-14, Trạng thái tab). The labels and cards inside it are still checked one by one.
    if (el.matches('.react-flow')) continue;
    const s = h.style(el);
    const ellipsis = s.textOverflow === 'ellipsis';
    const clampValue = s.getPropertyValue('-webkit-line-clamp');
    const clamp = clampValue !== '' && clampValue !== 'none';
    const hidesX = s.overflowX === 'hidden' || s.overflowX === 'clip';
    const hidesY = s.overflowY === 'hidden' || s.overflowY === 'clip';
    if (!ellipsis && !clamp && !hidesX && !hidesY) continue;
    const cutX = (ellipsis || hidesX) && el.scrollWidth > el.clientWidth + 1;
    // A box that merely clips its height (the page's `main`, a panel) is not a cut name: only a line clamp, or a small box, counts.
    const cutY =
      (clamp || (hidesY && el.clientHeight <= 120)) &&
      el.scrollHeight > el.clientHeight + 1;
    if (!cutX && !cutY) continue;
    // A box that animates open or shut, or a sr-only box, is not a cut name.
    if (el.clientHeight < 2 || el.clientWidth < 2) continue;
    if (!cutX && h.onlyHitAreaCut(el)) continue;
    // Rule 22 (coordinator 2026-12-06): a text cut by `CutText` WITH "…" AND a tooltip with the whole text is allowed in four places: a name in
    // a picker, a tab, a property group's label, a long unit in a card. Never allowed: a cut with no "…", a "…" with no tooltip, a name in a
    // table's name column, an amount, a document code or a date.
    const own = h.text(el);
    const hasEllipsis = ellipsis || clamp;
    const cutText = el.closest('[data-slot=cut-text], [data-cut-text]');
    let titled = false;
    for (
      let p: Element | null = el, i = 0;
      p && i < 4;
      p = p.parentElement, i += 1
    )
      if ((p.getAttribute('title') ?? '').trim()) titled = true;
    const money =
      /^[-+]?[\d.,\s]+\s*(đ|₫|vnd|usd|\$)?$/i.test(own) && /\d/.test(own);
    const code = /^[A-Z]{2,6}[-/]\d{2,4}([-/]\d+)+$/i.test(own);
    const date = /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(own);
    const inPicker = el.closest(
      '[role=combobox], [data-slot=select-trigger], [data-slot=catalog-picker], [data-slot=allow-empty], [data-slot=select-value]',
    );
    const inTab = el.closest('[role=tab]');
    const inGroupLabel =
      el.closest(
        'label, [data-slot=property-group-title], [data-slot=property-group-label]',
      ) && el.closest('[data-slot=property-group]');
    const inCard = el.closest(
      '[data-slot=card], [data-slot=doc-line-card], [data-slot=line-card]',
    );
    const inNameCell =
      el.closest('td, [role=cell], [data-doc-col]') && !inPicker && !inCard;
    // Rule 22 (2026-12-08): a field's label line (the party's tax id and address, `doc-field-sub`) and a record's purpose line
    // (rule 38) may be cut with CutText too.
    const inFieldSub = el.closest(
      '[data-slot=doc-field-sub], [data-slot=record-purpose], [data-slot=breadcrumb-caption], [data-slot=breadcrumb-page]',
    );
    const where = inPicker || inTab || inGroupLabel || inCard || inFieldSub;
    // A short frame (short-form.md, "Facts", "Item cell"): a name, a value or a description is one line, cut, and whole on hover, in
    // the table's name column too. A figure, a code or a date is never cut there either.
    const shortWhole = hasEllipsis && h.wholeOnHover(el);
    const report = (msg: string, suspect = false) =>
      out.push(h.make('22', 'clip', msg, el, suspect ? { suspect: true } : {}));
    const what = cutX
      ? `rộng ${el.scrollWidth}px trong ô ${el.clientWidth}px`
      : `cao ${el.scrollHeight}px trong ô ${el.clientHeight}px`;
    const quote = `"${own.slice(0, 40)}"`;
    if (money || code || date)
      report(`Số tiền, mã chứng từ hoặc ngày bị cắt (${what}): ${quote}`);
    else if (shortWhole) continue;
    else if (!hasEllipsis)
      report(`Chữ bị cắt cụt không có "…" (${what}): ${quote}`);
    else if (!cutText && !titled)
      report(`"…" không có tooltip hiện đủ chữ (${what}): ${quote}`);
    else if (inNameCell)
      report(
        `Tên ở cột tên của bảng bị cắt, phải xuống dòng hoặc đủ chỗ (${what}): ${quote}`,
      );
    else if (!cutText)
      report(
        `Chỉ có title, không hiện khi chạm; dùng CutText (${what}): ${quote}`,
        true,
      );
    else if (!where)
      report(
        `Cắt có CutText nhưng không ở chỗ được phép (ô chọn, tab, nhãn nhóm thuộc tính, thẻ, dòng gợi ý của nhãn, dòng mục đích) (${what}): ${quote}`,
        true,
      );
  }
  // A literal "…" or "..." the code put in itself: a name cut by JavaScript instead of CSS (the picker's "E2E 1440 1796183439 775 mặt…").
  const walker = document.createTreeWalker(h.scope, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const parent = n.parentElement;
    const value = (n.textContent ?? '').trim();
    if (!parent || value.length < 4 || !/(…|\.\.\.)$/.test(value)) continue;
    if (!h.visible(parent) || !h.inPage(parent)) continue;
    if (parent.closest('input, textarea, [role=tooltip], [data-slot=toaster]'))
      continue;
    if (/^\.\.\.$/.test(value)) continue;
    // A placeholder or a loading text ("Đang tải…", "Tìm…") is not a cut name: only a word cut in the middle counts.
    if (/^(Đang|Tìm|Loading|Search|Chọn|Select|Gõ|Nhập)/i.test(value)) continue;
    out.push(
      h.make(
        '22',
        'clip',
        `Chữ có "…" do mã tự cắt: "${value.slice(0, 40)}"`,
        parent,
        { suspect: true },
      ),
    );
  }
  return h.collapse(out);
}

/** Rule 20: computed font size outside the scale 12, 13, 14, 15, 16, 20, 28 (28 is the overview's focus figure, `text-28`; 11 allowed for the small labels that have their own rule). */
export function fontSizes(h: H, _ctx: CheckContext): Finding[] {
  const scale = new Set([11, 12, 13, 14, 15, 16, 20, 28]);
  const grouped = new Map<string, Finding>();
  for (const el of h.all2('*')) {
    if (!h.inPage(el) || el instanceof SVGElement) continue;
    if (!h.ownText(el)) continue;
    // The flow editor (`.react-flow`) used to be skipped here, which let its 17px text through (owner 2026-12-13, "to đùng"): it is measured now.
    if (el.closest('input, textarea, [data-slot=chart]')) continue;
    const size = parseFloat(h.style(el).fontSize);
    if (scale.has(Math.round(size * 10) / 10)) continue;
    // Rule 20 exception: the unread count on the bell is 10px inside its 16px bubble (coordinator 2026-12-06); 10px anywhere else is still reported.
    if (
      Math.round(size * 10) / 10 === 10 &&
      el.matches('button[data-slot=popover-trigger] > span.absolute')
    )
      continue;
    // The kind of element: the nearest component (its data-slot) and the tag, so "24px, record-header/h1" and "24px, doc-totals-head/span" differ.
    const slot = el.closest('[data-slot]')?.getAttribute('data-slot') ?? 'none';
    const group = `${size}px | ${slot}/${el.tagName.toLowerCase()}`;
    const found = grouped.get(group);
    if (found) {
      found.count = (found.count ?? 1) + 1;
      continue;
    }
    grouped.set(group, {
      ...h.make(
        '20',
        'font',
        `Cỡ chữ ${size}px nằm ngoài thang 12/13/14/15/16/20/28 (${slot}/${el.tagName.toLowerCase()})`,
        el,
      ),
      count: 1,
      group,
      sample: h.ownText(el).slice(0, 40),
    });
  }
  return Array.from(grouped.values());
}

/** Rule 21: a text, background or border colour that is not the value of any custom property of the running theme. */
export function colours(h: H, _ctx: CheckContext): Finding[] {
  const names = h.rootColors();
  const rootStyle = getComputedStyle(document.documentElement);
  const frameStyle = h.shortFrame ? h.style(h.shortFrame) : null;
  const tokens = new Set<string>();
  const key = (c: [number, number, number, number]) =>
    `${c[0]},${c[1]},${c[2]}`;
  for (const name of names) {
    const raw = rootStyle.getPropertyValue(name).trim();
    if (!raw) continue;
    const c = h.rgba(raw);
    if (c && c[3] > 0.99) tokens.add(key(c));
  }
  // The short frame declares tokens of its own (`--short-quiet`) and tints a hovered cell, the chosen card and the totals strip with
  // 5% of the primary colour; both are derived from the theme's tokens.
  if (frameStyle) {
    const mix = `color-mix(in oklab, ${rootStyle.getPropertyValue('--primary')} 5%, ${rootStyle.getPropertyValue('--card')})`;
    for (const raw of [
      mix,
      ...names
        .filter((name) => name.startsWith('--short-'))
        .map((name) => frameStyle.getPropertyValue(name).trim()),
    ]) {
      const c = raw ? h.rgba(raw) : null;
      if (c && c[3] > 0.99) tokens.add(key(c));
    }
  }
  const rounded = (c: [number, number, number, number]) => {
    for (const r of [-1, 0, 1])
      for (const g of [-1, 0, 1])
        for (const b of [-1, 0, 1])
          if (tokens.has(`${c[0] + r},${c[1] + g},${c[2] + b}`)) return true;
    return false;
  };
  // The app's own bright status colours have their own table (docs/design/table.md item 4): chips are skipped, not listed here.
  const skip =
    '[data-slot=badge], [data-slot=status-badge], [data-dot], [data-tone], [data-slot=chip], img, svg, canvas, .react-flow, [data-slot=avatar]';
  const out: Finding[] = [];
  const seen = new Map<string, Finding>();
  const note = (el: Element, prop: string, value: string) => {
    const c = h.rgba(value);
    if (!c || c[3] < 0.99) return;
    if (tokens.has(key(c))) return;
    // A mixed token (`--tone-blue-border`) reads one step of 255 apart as a declared mix and as a computed colour: a rounding, not a colour.
    if (h.shortOf(el) && rounded(c)) return;
    if (key(c) === '255,255,255' || key(c) === '0,0,0') {
      // White and black appear as fixed values (button label on a primary fill); a token almost always names them too.
      if (tokens.has('255,255,255') || tokens.has('0,0,0')) return;
    }
    const id = `${prop}|${key(c)}`;
    const found = seen.get(id);
    if (found) {
      found.count = (found.count ?? 1) + 1;
      return;
    }
    const f = h.make(
      '21',
      'colour',
      `${prop === 'color' ? 'Màu chữ' : prop === 'bg' ? 'Màu nền' : 'Màu viền'} rgb(${key(c)}) không có trong token của theme`,
      el,
      { suspect: true, count: 1 },
    );
    seen.set(id, f);
    out.push(f);
  };
  for (const el of h.all2('*')) {
    if (!h.inPage(el) || el.closest(skip)) continue;
    const s = h.style(el);
    if (h.ownText(el) && !(el instanceof SVGElement))
      note(el, 'color', s.color);
    note(el, 'bg', s.backgroundColor);
    if (parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none')
      note(el, 'border', s.borderTopColor);
    if (parseFloat(s.borderLeftWidth) > 0 && s.borderLeftStyle !== 'none')
      note(el, 'border', s.borderLeftColor);
  }
  return out;
}

/** Rule 16: a paragraph (text on more than one line) is left-aligned; only a one-line value is right-aligned. */
export function rightAlignedParagraph(h: H, _ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  for (const el of h.all2('*')) {
    if (!h.inPage(el) || !h.ownText(el)) continue;
    const s = h.style(el);
    if (s.textAlign !== 'right' && s.textAlign !== 'end') continue;
    if (
      el.closest(
        'table, [role=grid], [data-slot=doc-lines], [data-slot=doc-lines-head-grid], [data-slot=data-table], input, textarea',
      )
    )
      continue;
    const line = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.4;
    if (el.getBoundingClientRect().height < line * 1.7) continue;
    out.push(
      h.make(
        '16',
        'align',
        'Đoạn chữ nhiều dòng căn phải (luật: căn trái dưới nhãn)',
        el,
        {
          suspect: true,
        },
      ),
    );
  }
  return h.collapse(out);
}
