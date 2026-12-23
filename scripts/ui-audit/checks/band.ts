/* global document */
// Rule 37 of .agents/rules/record-layout.md (owner 2026-12-07): the band of a draft between the head and the tab strip is short.
// Serialised into the page: only `h`, `ctx` and page globals.
import type { CheckContext, Finding, H } from './helpers.ts';

/**
 * From 64rem (1024px) of the record's width, the band from the bottom of the head to the top of the tab strip is one row of
 * fields (at most 80px), or two rows when the type has more than four required fields (at most 144px). A free-text field in the
 * band is one line when empty. Only a draft being edited is measured.
 */
export function bandHeight(h: H, ctx: CheckContext): Finding[] {
  if (ctx.kind !== 'record' || ctx.mode !== 'edit') return [];
  const page = h.scope.querySelector<HTMLElement>('[data-slot=record-page]');
  const head = h.scope.querySelector<HTMLElement>('[data-slot=record-header]');
  if (!page || !head || !h.visible(head)) return [];
  // A short frame has no band at all: `shortLayout` (short.ts) reports a box above its tabs.
  if (h.shortFrame) return [];
  if (page.getBoundingClientRect().width < 1024) return [];
  const tabs = h
    .all2('[role=tablist]')
    .filter((t) => h.visible(t) && page.contains(t))[0];
  if (!tabs) return [];
  const top = head.getBoundingClientRect().bottom;
  const bottom = tabs.getBoundingClientRect().top;
  const controls = h
    .all2(
      'input, textarea, [data-slot=select-trigger], [data-slot=date-picker], [data-slot=catalog-picker]',
    )
    .filter((c) => {
      if (!h.visible(c) || !page.contains(c)) return false;
      const r = c.getBoundingClientRect();
      return r.top >= top - 1 && r.bottom <= bottom + 1;
    });
  const out: Finding[] = [];
  const rows = new Set(
    controls.map((c) => Math.round(c.getBoundingClientRect().top / 12)),
  ).size;
  const height = Math.round(bottom - top);
  const limit = rows > 1 ? 144 : 80;
  if (rows > 2)
    out.push(
      h.make(
        '37',
        'bandHeight',
        `Dải trên tab có ${rows} hàng ô, tối đa hai hàng (luật 37)`,
        tabs,
      ),
    );
  else if (controls.length > 0 && height > limit)
    out.push(
      h.make(
        '37',
        'bandHeight',
        `Dải trên tab cao ${height}px với ${rows} hàng ô, tối đa ${limit}px (luật 37)`,
        tabs,
      ),
    );
  for (const c of controls) {
    if (c.tagName !== 'TEXTAREA') continue;
    const area = c as HTMLTextAreaElement;
    if (!area.value && c.getBoundingClientRect().height > (ctx.touch ? 48 : 40))
      out.push(
        h.make(
          '37',
          'bandHeight',
          `Ô chữ tự do trong dải cao ${Math.round(c.getBoundingClientRect().height)}px khi trống, phải một dòng 32px (luật 37)`,
          c,
        ),
      );
  }
  return out;
}
