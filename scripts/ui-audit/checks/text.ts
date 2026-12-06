/* global document, getComputedStyle */
import type { CheckContext, Finding, H } from './helpers.ts';

/** Rule 22: no text is cut. A box that hides its overflow (`text-overflow: ellipsis`, a line clamp, `overflow: hidden`) while its content is wider or taller than it. */
export function clip(h: H, _ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  for (const el of h.all2('*')) {
    if (!h.inPage(el) || el instanceof SVGElement) continue;
    if (!h.text(el)) continue;
    // `CutText` is the sanctioned cut: the whole text is in its tooltip (hover, or a half-second press under a finger).
    if (el.matches('[data-slot=cut-text]')) continue;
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
    // Only the innermost element that cuts is named: its ancestor that also hides overflow holds the same text.
    out.push(
      h.make(
        '22',
        'clip',
        cutX
          ? `Chữ bị cắt ngang (rộng ${el.scrollWidth}px trong ô ${el.clientWidth}px): "${h.text(el).slice(0, 40)}"`
          : `Chữ bị cắt dọc (cao ${el.scrollHeight}px trong ô ${el.clientHeight}px): "${h.text(el).slice(0, 40)}"`,
        el,
      ),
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

/** Rule 20: computed font size outside the scale 12, 13, 14, 15, 16, 20 (11 allowed for the small labels that have their own rule). */
export function fontSizes(h: H, _ctx: CheckContext): Finding[] {
  const scale = new Set([11, 12, 13, 14, 15, 16, 20]);
  const grouped = new Map<string, Finding>();
  for (const el of h.all2('*')) {
    if (!h.inPage(el) || el instanceof SVGElement) continue;
    if (!h.ownText(el)) continue;
    if (el.closest('input, textarea, [data-slot=chart], .react-flow')) continue;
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
        `Cỡ chữ ${size}px nằm ngoài thang 12/13/14/15/16/20 (${slot}/${el.tagName.toLowerCase()})`,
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
  const tokens = new Set<string>();
  const key = (c: [number, number, number, number]) =>
    `${c[0]},${c[1]},${c[2]}`;
  for (const name of names) {
    const raw = rootStyle.getPropertyValue(name).trim();
    if (!raw) continue;
    const c = h.rgba(raw);
    if (c && c[3] > 0.99) tokens.add(key(c));
  }
  // The app's own bright status colours have their own table (docs/design/table.md item 4): chips are skipped, not listed here.
  const skip =
    '[data-slot=badge], [data-slot=status-badge], [data-dot], [data-tone], [data-slot=chip], img, svg, canvas, .react-flow, [data-slot=avatar]';
  const out: Finding[] = [];
  const seen = new Map<string, Finding>();
  const note = (el: Element, prop: string, value: string) => {
    const c = h.rgba(value);
    if (!c || c[3] < 0.99) return;
    if (tokens.has(key(c))) return;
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
        'table, [role=grid], [data-slot=doc-lines], [data-slot=data-table], input, textarea',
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
