/* global document, getComputedStyle */
// Rules 35 and 36 of .agents/rules/record-layout.md (coordinator 2026-12-06): the tab strip that scrolls with a fade, and the narrow head.
// Serialised into the page: only `h`, `ctx` and page globals.
import type { CheckContext, Finding, H } from './helpers.ts';

/** Rule 35: no tab label half visible without a fade at that edge; the selected tab fully in view; the line under the strip not faded. */
export function tabStrip(h: H, _ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  for (const list of h.all2('[role=tablist], [data-slot=tabs-list]')) {
    if (!h.inPage(list) || !h.visible(list)) continue;
    const tabs = Array.from(
      list.querySelectorAll<HTMLElement>('[role=tab]'),
    ).filter((t) => h.visible(t));
    if (tabs.length === 0) continue;
    // The scrolling element: the nearest ancestor of the tabs that scrolls sideways. A deliberate strip marks itself
    // (`data-scroll-x`, as ScrollTabs does); otherwise the nearest `overflow-x: auto|scroll` ancestor whose content is
    // wider than its box. The walk starts at the first tab, so a wrapper between the list and the scroller (or the
    // chevron buttons beside it) can never be taken for the strip.
    let scroller: HTMLElement = list;
    for (
      let p: HTMLElement | null = tabs[0];
      p && p !== h.scope.parentElement;
      p = p.parentElement
    ) {
      const o = h.style(p).overflowX;
      const scrolls = o === 'auto' || o === 'scroll';
      if (scrolls && (p.dataset.scrollX || p.scrollWidth > p.clientWidth)) {
        scroller = p;
        break;
      }
    }
    // The strip's visible region is the scroller's CLIENT box (inside its border, without a scrollbar), not its
    // border box, and never wider than the scroller's own visible slice of the window.
    const box = scroller.getBoundingClientRect();
    const clientLeft = box.left + scroller.clientLeft;
    const view = {
      left: clientLeft,
      right: clientLeft + scroller.clientWidth,
      width: scroller.clientWidth,
    };
    const hiddenRight =
      scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1;
    const hiddenLeft = scroller.scrollLeft > 1;
    // A fade: a gradient mask on the scroller or an ancestor, or a pseudo or absolute element with a gradient near that edge.
    const holder = scroller.parentElement ?? scroller;
    const gradient = (v: string) => /gradient/.test(v);
    const edgeFade = (side: 'left' | 'right'): boolean => {
      const els = [
        scroller,
        holder,
        ...Array.from(holder.children),
        ...Array.from(scroller.children),
      ] as HTMLElement[];
      for (const el of els) {
        const s = h.style(el);
        const mask = s.maskImage || s.webkitMaskImage || '';
        if (gradient(mask)) return true;
        for (const pseudo of ['::before', '::after']) {
          const ps = getComputedStyle(el, pseudo);
          if (!gradient(ps.backgroundImage)) continue;
          const r = el.getBoundingClientRect();
          // The pseudo sits at the edge named by its inset, or the element itself is at the edge.
          const atRight =
            ps.right !== 'auto' &&
            parseFloat(ps.right) <= 1 &&
            ps.left === 'auto';
          const atLeft =
            ps.left !== 'auto' &&
            parseFloat(ps.left) <= 1 &&
            ps.right === 'auto';
          if (side === 'right' ? atRight : atLeft) return true;
          if (!atRight && !atLeft && r.width > 0) return true;
        }
        if (
          el !== scroller &&
          gradient(s.backgroundImage) &&
          (s.position === 'absolute' || s.position === 'sticky')
        ) {
          const r = el.getBoundingClientRect();
          const mid = r.left + r.width / 2;
          if (
            side === 'left'
              ? mid < view.left + view.width / 2
              : mid > view.left + view.width / 2
          )
            return true;
        }
      }
      return false;
    };
    if (hiddenRight && !edgeFade('right'))
      out.push(
        h.make(
          '35',
          'tabStrip',
          'Dải tab còn tab khuất bên phải mà mép phải không có lớp mờ (luật 35)',
          scroller,
        ),
      );
    if (hiddenLeft && !edgeFade('left'))
      out.push(
        h.make(
          '35',
          'tabStrip',
          'Dải tab đã cuộn đi mà mép trái không có lớp mờ (luật 35)',
          scroller,
        ),
      );
    for (const tab of tabs) {
      const r = tab.getBoundingClientRect();
      const overlaps = r.right > view.left && r.left < view.right;
      const cutLeft = r.left < view.left - 1;
      const cutRight = r.right > view.right + 1;
      if (overlaps && (cutLeft || cutRight)) {
        const side = cutLeft ? 'left' : 'right';
        if (!edgeFade(side))
          out.push(
            h.make(
              '35',
              'tabStrip',
              `Tab "${h.text(tab).slice(0, 20)}" bị cắt nửa ở mép ${cutLeft ? 'trái' : 'phải'} mà không có lớp mờ (luật 35)`,
              tab,
            ),
          );
      }
    }
    const selected = tabs.find(
      (t) => t.getAttribute('aria-selected') === 'true',
    );
    if (selected) {
      const r = selected.getBoundingClientRect();
      if (r.left < view.left - 1 || r.right > view.right + 1)
        out.push(
          h.make(
            '35',
            'tabStrip',
            'Tab đang chọn không nằm trọn trong khung nhìn của dải khi mở màn (luật 35)',
            selected,
          ),
        );
    }
    // The line under the strip does not fade: a mask on an element that draws a bottom border fades its line too.
    for (const el of [scroller, holder]) {
      const s = h.style(el);
      const mask = s.maskImage || s.webkitMaskImage || '';
      if (gradient(mask) && parseFloat(s.borderBottomWidth) >= 1)
        out.push(
          h.make(
            '35',
            'tabStrip',
            'Đường kẻ dưới dải tab bị mờ cùng lớp mờ của dải (luật 35: chỉ mờ chữ)',
            el,
          ),
        );
    }
  }
  return h.collapse(out);
}

/** Rule 36: the narrow head keeps its code and chips on one line, moves ‹ › into the menu when it does not fit, keeps expand while the drawer can grow. */
export function narrowHead(h: H, _ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const head = h.scope.querySelector<HTMLElement>('[data-slot=record-header]');
  if (!head || !h.visible(head)) return out;
  const hr = head.getBoundingClientRect();
  const buttons = Array.from(
    head.querySelectorAll<HTMLElement>('button, a'),
  ).filter((b) => h.visible(b));
  // The main title and its status chips stand on one line from 480px of pane width. The title is measured, not the code: the code
  // is the small line above it ("Phiếu kho" over the voucher number, "Mặt hàng K2U-F1" over the item's name), so a chip beside the
  // title is on the title's line by design (coordinator 2026-12-16: the code line is not the line rule 36 means).
  const title = head.querySelector<HTMLElement>('h1');
  const chip = head.querySelector<HTMLElement>(
    '[data-slot=badge], [data-slot=status-badge], [data-slot=record-status]',
  );
  if (title && chip && hr.width >= 480 && h.visible(title) && h.visible(chip)) {
    // Centres, not tops: under a finger the chip is a 44px target beside a 28px title, and the row centres them.
    // A title on several lines keeps the chip after its last line: the chip is measured against that line.
    const last = (): DOMRect => {
      const lines = title.getClientRects();
      return lines.length ? lines[lines.length - 1] : title.getBoundingClientRect();
    };
    const mid = (r: DOMRect) => r.top + r.height / 2;
    const chipBox = chip.getBoundingClientRect();
    const titleBox = last();
    const top = Math.abs(titleBox.top - chipBox.top);
    const dy = Math.min(top, Math.abs(mid(titleBox) - mid(chipBox)));
    if (dy > 4)
      out.push(
        h.make(
          '36',
          'narrowHead',
          `Tiêu đề và chip trạng thái không nằm trên một dòng: lệch đỉnh ${Math.round(dy)}px (luật 36: từ 480px phải một dòng)`,
          chip,
        ),
      );
  }
  // The head does not fit: something sticks out of it, or two controls overlap.
  const sticks = buttons.filter((b) => {
    const r = b.getBoundingClientRect();
    return r.right > hr.right + 1 || r.left < hr.left - 1;
  });
  let overlap = false;
  for (let i = 0; i < buttons.length && !overlap; i += 1)
    for (let j = i + 1; j < buttons.length; j += 1) {
      const a = buttons[i].getBoundingClientRect();
      const b = buttons[j].getBoundingClientRect();
      if (
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2 &&
        !buttons[i].contains(buttons[j]) &&
        !buttons[j].contains(buttons[i])
      ) {
        overlap = true;
        break;
      }
    }
  const notFit =
    head.scrollWidth > head.clientWidth + 1 || sticks.length > 0 || overlap;
  const arrows = buttons.filter((b) =>
    /bản ghi (trước|sau)|bản (trước|sau)|previous|next/i.test(
      b.getAttribute('aria-label') ?? '',
    ),
  );
  if (notFit) {
    for (const a of arrows)
      out.push(
        h.make(
          '36',
          'narrowHead',
          'Đầu trang không vừa mà nút ‹ › vẫn nằm ngoài menu ⋯ (luật 36: chuyển vào "Bản trước", "Bản sau")',
          a,
        ),
      );
    for (const b of sticks)
      out.push(
        h.make(
          '36',
          'narrowHead',
          'Nút bị cắt hoặc tràn ra ngoài đầu trang (luật 36)',
          b,
        ),
      );
    if (overlap)
      out.push(
        h.make(
          '36',
          'narrowHead',
          'Hai nút ở đầu trang đè lên nhau (luật 36)',
          head,
        ),
      );
  }
  // Expand stays visible while the drawer can still grow: screen minus drawer wider than 240px.
  const dialog = head.closest<HTMLElement>('[role=dialog]');
  if (dialog) {
    const dw = dialog.getBoundingClientRect().width;
    if (
      dw < h.win.innerWidth - 8 &&
      h.win.innerWidth - dw > 240 &&
      !Array.from(
        dialog.querySelectorAll<HTMLElement>('[data-slot=drawer-expand]'),
      ).some((b) => h.visible(b))
    )
      out.push(
        h.make(
          '36',
          'narrowHead',
          `Nút mở rộng không thấy được khi ngăn còn nới được (màn ${h.win.innerWidth}px, ngăn ${Math.round(dw)}px; luật 36)`,
          head,
        ),
      );
  }
  // The facts line wraps whole pairs: never a grid of label-over-value cells, never a break inside a value.
  const facts = h.scope.querySelector<HTMLElement>(
    '[data-slot=record-facts], [data-slot=facts-line]',
  );
  if (facts && h.visible(facts)) {
    const cells = Array.from(facts.children).filter((c) => h.visible(c));
    const s = h.style(facts);
    const stacked = cells.filter((c) => {
      const kids = Array.from(c.children).filter((k) => h.visible(k));
      return (
        kids.length >= 2 &&
        kids[1].getBoundingClientRect().top >=
          kids[0].getBoundingClientRect().bottom - 1
      );
    });
    if (s.display.includes('grid') && stacked.length >= 2)
      out.push(
        h.make(
          '36',
          'narrowHead',
          'Dòng dữ kiện thành lưới nhãn trên giá trị (luật 36: các cặp nhãn giá trị xuống dòng nguyên cặp)',
          facts,
        ),
      );
    else if (stacked.length >= 2)
      out.push(
        h.make(
          '36',
          'narrowHead',
          'Dòng dữ kiện xếp nhãn trên giá trị (luật 36)',
          facts,
        ),
      );
    for (const c of cells) {
      const range = document.createRange();
      range.selectNodeContents(c);
      // A label (14px) and its value (15px) sit on one baseline, so their boxes differ by a pixel or two; a wrapped
      // pair differs by a whole line. Compare the spread of the tops, not rounded buckets (a bucket edge split one line).
      const rectTops = Array.from(range.getClientRects()).map((r) => r.top);
      const tops = new Set(
        Math.max(...rectTops) - Math.min(...rectTops) > 8 ? [0, 1] : [0],
      );
      const row = cells.filter(
        (o) =>
          o !== c &&
          Math.abs(
            o.getBoundingClientRect().top - c.getBoundingClientRect().top,
          ) < 6,
      );
      if (tops.size > 1 && row.length > 0)
        out.push(
          h.make(
            '36',
            'narrowHead',
            'Một cặp của dòng dữ kiện xuống dòng giữa chừng (luật 36: xuống dòng nguyên cặp)',
            c,
          ),
        );
    }
  }
  return h.collapse(out);
}
