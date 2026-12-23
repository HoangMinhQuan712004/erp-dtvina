/* global document, getComputedStyle */
import type { CheckContext, Finding, H } from './helpers.ts';

/**
 * Density rule (`.agents/rules/components.md`, "Mật độ"): a button, an input or a select is 32px high (28 a small button in a line,
 * 24 an extra small one), 44px under a finger. Never 36 or 40 with a mouse. An error, not a suspicion.
 * Left out: a check, radio or switch (their own sizes), a tab (rule 35), a control that holds more than one line of text (a card-like
 * button or a textarea), and a box taller than 60px that is not a field.
 * In a short frame (short-form.md, "Sizes") a button is 40px with a mouse as well. A box that has no frame of its own there (in a fact
 * row, the party card, a cell of the table) is as tall as the row it stands in, which `shortLayout` and `shortTable` measure.
 */
export function controlHeights(h: H, ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  // The compact preset tightens `--spacing` (0.225rem against 0.25rem), so Tailwind's `h-7`, `size-6`... come out at 25.2 and
  // 21.6px there: the scale 32/28/24 shrinks with it (the same way `bodyFont` takes 13px for 14px). Under touch the compact preset
  // takes the default scale back (client/styles.css, "pointer: coarse"), so 44px stays 44px.
  const spacing = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--spacing'),
  );
  const scale = spacing > 0 ? (spacing * 16) / 4 : 1;
  const allowed = ctx.touch
    ? [44]
    : scale < 0.99
      ? [32, 28, 24, 32 * scale, 28 * scale, 24 * scale]
      : [32, 28, 24];
  const press =
    'button, [role=button], input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]), select, [role=combobox], [data-slot=select-trigger]';
  const seen = new Set<Element>();
  for (const el of h.all2(press)) {
    if (!h.inPage(el) || seen.has(el)) continue;
    // The inner input of a framed shell (picker, input group) is the shell's business: measure the outermost control only.
    const outer = el.parentElement?.closest(press);
    if (outer && outer !== el) continue;
    seen.add(el);
    if (el.closest('[role=tab], [role=tablist], [data-slot=tabs-trigger]'))
      continue;
    if (el.matches('[role=switch], [role=checkbox], [role=radio]')) continue;
    // The sort arrow of a column head draws its own 16px glyph and is the head's business (rule 22); a pager dot is a mark, not a button.
    if (el.matches('[data-slot=data-table-sort]')) continue;
    {
      const box = el.getBoundingClientRect();
      if (box.height < 12 && box.width < 32) continue;
    }
    // An error link of the strip says a whole sentence and wraps: a text link, not a control of the scale.
    if (el.closest('[data-slot=doc-error-strip]')) continue;
    // A row's own picker (the line table's name column) may grow with its name (rule 23).
    if (el.closest('[data-doc-role="name"], [data-doc-name]')) continue;
    // So may a bare picker in any other cell of a table (a supplier beside the item): it shows the name whole.
    if (
      el.matches('[data-bare]') &&
      el.closest('[role=cell], td, [data-doc-cell]')
    )
      continue;
    // A long value that wraps under its label (an address, OptionalRow `wrap`) is as tall as its lines, rule 22: never cut it.
    if (el.matches('[data-wrap-value]')) continue;
    const short = h.shortOf(el) !== null;
    if (
      short &&
      el.closest(
        '[data-short-fact], [data-short-party-name], [data-short-amount-box], [data-short-item], [data-short-choice], [data-short-more], [data-short-table] [role=cell]',
      )
    )
      continue;
    const heights = short && !ctx.touch ? [40, ...allowed] : allowed;
    const r = el.getBoundingClientRect();
    const s = h.style(el);
    const line = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.4;
    // More than one line of text inside: a card-like button, not a control of the scale.
    if (r.height > line * 2.4 + 8) continue;
    // A list row that is a button (title and a line under it): it is as tall as its lines, not a control of the scale.
    if (
      el.tagName === 'BUTTON' &&
      /\n/.test((el as HTMLElement).innerText ?? '')
    )
      continue;
    if (heights.some((a) => Math.abs(r.height - a) <= 1)) continue;
    // An icon-only square that is bigger than the scale is still a control: it is reported like the others.
    out.push(
      h.make(
        'density',
        'controlHeights',
        `${ctx.touch ? 'Chạm' : 'Chuột'}: điều khiển cao ${Math.round(r.height)}px, phải là ${heights.map((a) => Math.round(a * 10) / 10).join('/')}px`,
        el,
      ),
    );
  }
  return h.collapse(out);
}

/**
 * Density rule: the inner margin of a drawer or dialog is 16px, 24px only when it is 64rem wide or more. Measured as the distance
 * from the panel's left edge to the leftmost text or control inside it. An error, not a suspicion.
 * What stands in a short frame is left out: its two columns have their own padding (22px and 24px), measured by `shortLayout`.
 */
export function drawerPadding(h: H, _ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const panels = Array.from(
    document.querySelectorAll<HTMLElement>(
      '[role=dialog][data-slot=sheet-content], [role=dialog][data-slot=route-overlay], [role=dialog][data-slot=dialog-content]',
    ),
  ).filter((d) => h.visible(d));
  for (const panel of panels) {
    const pr = panel.getBoundingClientRect();
    let min = Infinity;
    let at: Element = panel;
    for (const el of Array.from(panel.querySelectorAll<HTMLElement>('*'))) {
      if (!h.visible(el) || el.closest('[role=tablist]') || h.shortOf(el))
        continue;
      const own = h.ownText(el);
      const field = el.matches(
        'input, textarea, select, button, [role=combobox]',
      );
      if (!own && !field) continue;
      // The close button sits in the corner by design.
      if (el.closest('[data-slot=sheet-close], [data-slot=dialog-close]'))
        continue;
      const left = el.getBoundingClientRect().left - pr.left;
      if (left < min) {
        min = left;
        at = el;
      }
    }
    if (!Number.isFinite(min)) continue;
    const wide = pr.width >= 1024;
    const okay = wide ? [16, 24] : [16];
    const wrong = !okay.some((a) => Math.abs(min - a) <= 1);
    if (wrong)
      out.push(
        h.make(
          'density',
          'drawerPadding',
          `Lề trong của ${panel.getAttribute('data-slot') ?? 'ngăn'} là ${Math.round(min)}px, phải là ${okay.join(' hoặc ')}px`,
          at,
        ),
      );
  }
  return out;
}

/** Body text of the page is 14px (rule "Mật độ"): the page's own default must be 14, not 16 or 17. */
export function bodyFont(h: H, _ctx: CheckContext): Finding[] {
  const size = parseFloat(getComputedStyle(document.body).fontSize);
  // 14px in the default theme, 13px in the compact one.
  if (Math.abs(size - 14) <= 0.1 || Math.abs(size - 13) <= 0.1) return [];
  return [
    h.make(
      'density',
      'bodyFont',
      `Chữ mặc định của trang (body) là ${size}px, phải là 14px (13px ở theme gọn)`,
      document.body,
    ),
  ];
}
