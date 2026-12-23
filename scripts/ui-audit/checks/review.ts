/* global document, NodeFilter */
// Four things a person sees at once and the other checks missed (coordinator's review of wave 5a, 2026-12-07).
// Serialised into the page: only `h`, `ctx` and page globals.
import type { CheckContext, Finding, H } from './helpers.ts';

/** A stored date and time printed raw (`2026-12-07T07:00:00.000`): every date in the app is written `dd/mm/yyyy` (rule 33). */
export function isoDateTime(h: H, ctx: CheckContext): Finding[] {
  void ctx;
  const out: Finding[] = [];
  const walker = document.createTreeWalker(h.scope, NodeFilter.SHOW_TEXT);
  const pattern = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? '';
    const el = node.parentElement;
    if (!el || !pattern.test(text) || !h.visible(el)) continue;
    if (el.closest('script, style, [data-ui-audit-skip]')) continue;
    out.push(
      h.make(
        '33',
        'isoDateTime',
        `Ngày giờ in nguyên dạng lưu "${text.trim().slice(0, 40)}", phải viết dd/mm/yyyy hh:mm (luật 33)`,
        el,
      ),
    );
  }
  return out;
}

/** The selected tab draws something: a panel under 40px tall with no sentence is a blank body (rule 31). */
export function blankTabBody(h: H, ctx: CheckContext): Finding[] {
  if (ctx.kind !== 'record') return [];
  const panel = h
    .all2('[role=tabpanel]')
    .find((p) => h.visible(p) && p.getAttribute('data-state') !== 'inactive');
  if (!panel) return [];
  const height = panel.getBoundingClientRect().height;
  if (height >= 40) return [];
  if ((panel.textContent ?? '').trim() !== '') return [];
  return [
    h.make(
      '31',
      'blankTabBody',
      `Tab đang chọn trống, thân cao ${Math.round(height)}px mà không có câu "chưa có …" (luật 31)`,
      panel,
    ),
  ];
}

/** A document's own status is a chip in the header (rule 1), never a chip floating in the body (rule 17). */
export function chipInBody(h: H, ctx: CheckContext): Finding[] {
  if (ctx.kind !== 'record') return [];
  const main = h.scope.querySelector<HTMLElement>(
    '[data-slot=record-main], [data-short-form=view] [data-short-right]',
  );
  if (!main) return [];
  const head = h.scope.querySelector<HTMLElement>('[data-slot=record-header]');
  const said = (text: string): boolean =>
    Boolean(head) &&
    h
      .all2('[data-slot=badge][data-dot]', head as HTMLElement)
      .some((c) => (c.textContent ?? '').trim() === text);
  return (
    h
      .all2('[data-slot=badge][data-dot]', main)
      .filter(
        (b) =>
          h.visible(b) &&
          !b.closest(
            '[data-slot=record-header], table, [role=table], [role=grid], [data-slot=data-table], [data-slot=doc-lines], [data-slot=record-tab-strip], [data-slot=record-comments], [data-slot=record-log]',
          ),
      )
      // The status of ANOTHER document in a list of links (the quotes an inquiry gathered, the payments of an invoice): the chip stands
      // beside the number that opens that document, in the same row, and is not the record's own status.
      .filter(
        (b) =>
          !(
            b.parentElement?.querySelector('a[href]') ||
            b.parentElement?.parentElement?.querySelector('a[href]')
          ),
      )
      // A chip that is the value of a labelled row ("Trạng thái: Đang chạy") is a fact, not a floating second status; it is wrong
      // only when the header already says the same word (rule 17).
      .filter((b) => !b.closest('dd') || said((b.textContent ?? '').trim()))
      .map((b) =>
        h.make(
          '17',
          'chipInBody',
          `Chip trạng thái "${(b.textContent ?? '').trim()}" nằm trong thân, phải ở đầu trang cạnh tên (luật 1, 17)`,
          b,
        ),
      )
  );
}

/** The band, the facts line, the tabs and the body share one left margin (2px of play). */
export function leftMargin(h: H, ctx: CheckContext): Finding[] {
  if (ctx.kind !== 'record') return [];
  const strip = h.scope.querySelector<HTMLElement>(
    '[data-slot=record-tab-strip]',
  );
  if (!strip || !h.visible(strip)) return [];
  const edge = strip.getBoundingClientRect().left;
  const out: Finding[] = [];
  for (const el of h.all2('[data-slot=doc-facts], [data-slot=doc-grid]')) {
    if (!h.visible(el) || el.closest('table, [data-slot=doc-lines]')) continue;
    // Only the band and the facts line above the tabs.
    if (el.getBoundingClientRect().top > strip.getBoundingClientRect().top)
      continue;
    const left = el.getBoundingClientRect().left;
    if (Math.abs(left - edge) > 2)
      out.push(
        h.make(
          '16',
          'leftMargin',
          `Dải/dòng dữ kiện bắt đầu ở x=${Math.round(left)}, dải tab ở x=${Math.round(edge)}: phải cùng một lề trái`,
          el,
        ),
      );
  }
  return out;
}
