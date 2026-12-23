/* global document */
import type { CheckContext, Finding, H } from './helpers.ts';

/** Rule 24: no folded card in the body of a record screen (the property column's groups and the dialogs are not the body). */
export function folds(h: H, ctx: CheckContext): Finding[] {
  if (ctx.kind !== 'record') return [];
  const FOLD =
    'details, [data-slot=collapsible], [data-slot=doc-fold], [data-slot=record-summary-fold]';
  const { main } = h.columns();
  const scope =
    main ?? h.scope.querySelector<HTMLElement>('[data-slot=document-body]');
  if (!scope) return [];
  const out: Finding[] = [];
  for (const el of h.all2(FOLD)) {
    if (!scope.contains(el)) continue;
    if (
      h.inNestedDialog(el) ||
      el.closest(
        '[data-slot=record-side], [data-slot=data-table], [data-slot=dropdown-menu-content]',
      )
    )
      continue;
    // A run of the same action in the Nhật ký tab ("nhiều lần cùng một việc", `record-activity.tsx`) is one line of the log that
    // opens to its rows, not a folded card of content (coordinator, wave 6a): it is a log compaction, not a group of fields.
    if (
      el.closest(
        '[data-slot=record-activity-repeat], [data-slot=record-activity-run]',
      )
    )
      continue;
    // The nested content of one fold is not another fold.
    if (el.parentElement?.closest(FOLD)) continue;
    out.push(h.make('24', 'folds', 'Thẻ gập trong thân màn hình', el));
  }
  return out;
}

/** Rule 24: a required field is never inside anything folded or hidden. */
export function requiredInFold(h: H, _ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const closed = (el: Element): Element | null => {
    for (
      let p: Element | null = el;
      p && p !== document.body;
      p = p.parentElement
    ) {
      // A tab that is not the active one is hidden on purpose.
      if (p.matches('[role=tabpanel], [data-slot=tabs-content]')) return null;
      if (p.matches('[hidden], [data-state=closed], [data-closed]')) return p;
      // A phone folds the secondary facts of a short frame behind "Thông tin khác": a required one may not be among them.
      if (
        p.matches('[data-short-form] [data-short-fact][data-secondary]') &&
        h.style(p).display === 'none'
      )
        return p;
      if (p.tagName === 'DETAILS' && !(p as HTMLDetailsElement).open) return p;
      const s = h.style(p);
      if (
        parseFloat(s.height) === 0 &&
        (s.overflow === 'hidden' || s.overflowY === 'hidden') &&
        p.children.length > 0
      )
        return p;
    }
    return null;
  };
  const required = new Set<HTMLElement>();
  for (const el of h.all('[aria-required=true], [required]')) required.add(el);
  for (const star of h.all(
    '[data-slot=doc-required], label span, label [aria-hidden=true]',
  )) {
    if (!star.matches('[data-slot=doc-required]') && h.text(star) !== '*')
      continue;
    const field = star.closest<HTMLElement>('[data-slot=doc-field]');
    const label = star.closest('label');
    const forId = label?.getAttribute('for');
    const target =
      (forId ? document.getElementById(forId) : null) ??
      field ??
      label?.parentElement ??
      star;
    required.add(target as HTMLElement);
  }
  for (const el of required) {
    if (!h.inPage(el)) continue;
    // A required field is never inside a fold at all, open or shut (owner 2026-12-06: "Bảng giá *" inside "Thông tin thêm").
    const fold =
      closed(el) ??
      el.closest(
        '[data-slot=doc-fold], [data-slot=collapsible], details, [data-slot=record-summary-fold]',
      );
    if (fold) {
      const name =
        h
          .text(el.closest('[data-slot=doc-field]') ?? el.parentElement ?? el)
          .slice(0, 40) || 'trường bắt buộc';
      out.push(
        h.make(
          '24',
          'requiredInFold',
          `Trường bắt buộc nằm trong thẻ gập (${fold.hasAttribute('data-closed') || fold.matches('[data-state=closed], [hidden]') ? 'đang đóng' : 'đang mở'}): "${name}"`,
          el,
          {
            other: {
              selector: h.label(fold),
              path: h.path(fold),
              rect: h.rect(fold),
            },
          },
        ),
      );
    }
  }
  return out;
}

/**
 * Rule 25, both editions (owner 2026-12-22): a record has NO "Tệp đính kèm", neither a tab nor a block; a file is sent with a comment.
 * Comments are a tab with a count, never a block of the body or of the property column. "Được giao" is a row of the "Người" group,
 * which ends the property column, or the left column of a short frame.
 */
export function filesAndComments(h: H, ctx: CheckContext): Finding[] {
  if (ctx.kind !== 'record') return [];
  const out: Finding[] = [];
  const { main, side } = h.columns();
  // The table row of a short money form may be choice tabs ("Hoá đơn", "Thu trước"): they are not the record's tabs.
  const NOT_TABS =
    '[data-slot=quick-tabs], [data-short-toolbar] [role=tablist]';
  const FILES = /^(Tệp đính kèm|Attachments|Files)/i;
  const COMMENTS = /^(Bình luận|Comments)/i;
  // The tab a panel belongs to: its own label.
  const panelLabel = (panel: Element | null) => {
    const id = panel?.getAttribute('aria-labelledby');
    return id ? h.text(document.getElementById(id) ?? panel!) : '';
  };
  for (const el of h.all2('[data-slot=record-attachments]'))
    out.push(
      h.make(
        '25',
        'files',
        `Khối "Tệp đính kèm" đã bỏ khỏi mọi bản ghi mà vẫn còn (ở ${side?.contains(el) ? 'cột phải' : 'thân'}): tệp đi theo bình luận`,
        el,
      ),
    );
  for (const el of h.all2('[data-slot=record-comments]')) {
    const panel = el.closest('[role=tabpanel]');
    if (!panel || !COMMENTS.test(panelLabel(panel)))
      out.push(
        h.make(
          '25',
          'files',
          `Khối "Bình luận" nằm ngoài tab của nó (ở ${side?.contains(el) ? 'cột phải' : 'thân'})`,
          el,
        ),
      );
  }
  for (const el of h.all2('[data-slot=record-assignments]')) {
    // The "Người" group (`record-people`) holds "Được giao" as one of its rows, in the main column of the new frame too.
    if (h.shortOf(el)) {
      if (!el.closest('[data-short-left]'))
        out.push(
          h.make(
            '25',
            'files',
            'Khối "Được giao" của bản ngắn phải nằm trong khối người ở cuối cột trái',
            el,
          ),
        );
      continue;
    }
    if (main?.contains(el) && !el.closest('[data-slot=record-people]')) {
      out.push(
        h.make(
          '25',
          'files',
          'Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải',
          el,
        ),
      );
    }
  }
  // The tabs of a record are in the fixed order: main, business tabs, linked documents, Bình luận, Nhật ký; each says its count.
  const list = h.all2('[role=tablist]').find((t) => !t.matches(NOT_TABS));
  const tabs = list
    ? Array.from(list.querySelectorAll<HTMLElement>('[role=tab]')).filter(
        h.visible,
      )
    : [];
  if (tabs.length > 0) {
    const names = tabs.map((t) => h.text(t));
    const idx = (re: RegExp) => names.findIndex((n) => re.test(n));
    const file = idx(FILES);
    const comment = idx(COMMENTS);
    const log = idx(/^(Nhật ký|Log|History)/i);
    const links = idx(/^(Chứng từ|Liên kết|Links|Linked documents)(\s*\d+)?$/i);
    // A first tab named "Chứng từ" is the main one, not the linked documents.
    const order = [links > 0 ? links : -1, comment, log].filter((i) => i >= 0);
    if (order.some((v, i) => i > 0 && v < order[i - 1])) {
      out.push(
        h.make('25', 'tabs', `Thứ tự tab sai: ${names.join(' | ')}`, tabs[0], {
          suspect: true,
        }),
      );
    }
    if (file >= 0)
      out.push(
        h.make(
          '25',
          'tabs',
          `Tab "${names[file]}" đã bỏ khỏi mọi bản ghi mà vẫn còn: tệp đi theo bình luận`,
          tabs[file],
        ),
      );
    if (comment < 0)
      out.push(
        h.make(
          '25',
          'tabs',
          `Thiếu tab "Bình luận" (các tab: ${names.join(', ')})`,
          tabs[0],
        ),
      );
    // Rule 5: the tabs that hold related records say their count ("Thanh toán 2").
    for (const t of tabs) {
      const name = h.text(t);
      if (
        /^(Thanh toán|Bút toán|Bình luận|Nhật ký|Lịch sử|Payments|Ledger|Comments|Log)$/i.test(
          name,
        )
      ) {
        out.push(
          h.make('5', 'tabs', `Tab "${name}" không nói số đếm`, t, {
            suspect: true,
          }),
        );
      }
    }
  }
  return out;
}

/**
 * Rule 17: the same figure (4 digits or more) or date printed in two places that are not column heads, inputs or two lines of tables.
 * The progress strip of a short frame (`data-short-progress`) may repeat a figure of the table or of the totals strip.
 */
export function printedTwice(h: H, _ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const re = /(\d{1,3}(?:[.,\s]\d{3})+|\d{4,}|\d{1,2}\/\d{1,2}\/\d{4})/g;
  const found = new Map<string, { el: HTMLElement; text: string }[]>();
  const { main, side } = h.columns();
  const scopes = [main, side].filter(Boolean) as HTMLElement[];
  if (scopes.length === 0) {
    const body = h.scope.querySelector<HTMLElement>(
      '[data-slot=document-frame], [data-slot=record-page], [data-short-form]',
    );
    if (body) scopes.push(body);
  }
  const walker = (scope: HTMLElement) => {
    const w = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const el = n.parentElement;
      if (!el || !h.visible(el)) continue;
      // "Diễn giải tự động" (autoRemark, a journal's remark) is a sentence the server joins from the band's own fields: a date or an
      // amount repeated there is correct, so the row is skipped by its field name.
      if (
        el.closest(
          'th, thead, [role=columnheader], input, textarea, [data-slot=date-picker], [data-slot=catalog-picker], [data-slot=select-trigger], [data-slot=input-group], [data-slot=date-range-field], table, [role=grid], [role=row], [data-slot=doc-lines], [data-slot=data-table], [data-slot=record-activity], [data-slot=record-comments-list], [role=tablist], [data-slot=record-header], [data-slot=record-code], [data-slot=doc-bar], [data-slot=doc-detail-slot], [data-slot=doc-line-details], [data-doc-field=autoRemark], [data-doc-field=remark], [data-short-form] [data-short-progress]',
        )
      )
        continue;
      const value = n.textContent ?? '';
      for (const m of value.match(re) ?? []) {
        const key = m.replace(/[\s.,]/g, '');
        if (key.length < 4 && !m.includes('/')) continue;
        // A code ("HDB-2026-01030") or a year is not a figure.
        if (/^(19|20)\d{2}$/.test(key)) continue;
        const list = found.get(m) ?? [];
        list.push({ el, text: value.trim().slice(0, 50) });
        found.set(m, list);
      }
    }
  };
  for (const s of scopes) walker(s);
  for (const [value, list] of found) {
    if (list.length < 2) continue;
    // The same element twice (a figure inside a sentence listed twice) is one place.
    const distinct = list.filter(
      (x, i) => list.findIndex((y) => y.el === x.el) === i,
    );
    if (distinct.length < 2) continue;
    // The same figure on two different rows of a list (ledger lines, activity rows) is valid: only a place outside repeated rows counts.
    const rowOf = (el: Element) =>
      el.closest(
        'li, tr, [role=row], [data-doc-row], [data-slot=record-activity-row]',
      );
    const outside = distinct.filter((x) => !rowOf(x.el));
    const rows = new Set(distinct.map((x) => rowOf(x.el)).filter(Boolean));
    if (outside.length === 0 && rows.size >= 1) continue;
    if (outside.length < 2 && rows.size >= 2 && outside.length === 0) continue;
    const [a, b] = distinct;
    out.push(
      h.make(
        '17',
        'printedTwice',
        `Số/ngày "${value}" in ${distinct.length} lần (nghi trùng): "${a.text}" và "${b.text}"`,
        a.el,
        {
          suspect: true,
          other: {
            selector: h.label(b.el),
            path: h.path(b.el),
            rect: h.rect(b.el),
          },
        },
      ),
    );
  }
  return out;
}

/** Rules 1, 17 and 18: the head says each fact once and a switch that is off is not drawn on a read view. */
export function headAndDuplicates(h: H, ctx: CheckContext): Finding[] {
  if (ctx.kind !== 'record') return [];
  const out: Finding[] = [];
  const head = h.scope.querySelector<HTMLElement>('[data-slot=record-header]');
  if (head) {
    const chips = h
      .all2('[data-slot=badge], [data-slot=status-badge], [data-dot]', head)
      .map((c) => ({ c, t: h.text(c) }));
    const overdue = chips.find((x) => /^(Quá hạn|Overdue)/i.test(x.t));
    const pay = chips.find((x) =>
      /^(Trả một phần|Chưa trả|Đã trả|Partly paid|Unpaid|Paid)/i.test(x.t),
    );
    if (overdue && pay) {
      out.push(
        h.make(
          '1',
          'head',
          `Hai chip cho một chiều trả tiền: "${pay.t}" và "${overdue.t}" (luật 1: chỉ một chip, quá hạn thì chip đó là "Quá hạn")`,
          overdue.c,
        ),
      );
    }
    const unsaved = head.querySelector<HTMLElement>(
      '[data-slot=record-unsaved]',
    );
    const edited = h.scope.querySelector<HTMLElement>(
      '[data-slot=doc-bar-edited]',
    );
    if (unsaved && h.visible(unsaved) && edited && h.visible(edited)) {
      out.push(
        h.make(
          '17',
          'head',
          'Chip "Chưa lưu" ở đầu trang trùng với "Đã sửa … chưa lưu" ở thanh dưới',
          unsaved,
          {
            other: {
              selector: h.label(edited),
              path: h.path(edited),
              rect: h.rect(edited),
            },
          },
        ),
      );
    }
    const save = head.querySelector<HTMLElement>('[data-slot=record-save]');
    const primary = h.scope.querySelector<HTMLElement>(
      '[data-slot=doc-bar-primary]',
    );
    if (save && h.visible(save) && primary && h.visible(primary)) {
      out.push(
        h.make(
          '17',
          'head',
          'Nút "Lưu" ở đầu trang trùng với nút Lưu ở thanh dưới (một chỗ một nút chính)',
          save,
          {
            other: {
              selector: h.label(primary),
              path: h.path(primary),
              rect: h.rect(primary),
            },
          },
        ),
      );
    }
  }
  // A switch that is off on a read view means nothing in this state (its depends_on is false).
  // A catalog record that edits live draws its switches on purpose, off included (no "Sửa" gate, owner rule 12-13).
  if (
    ctx.mode === 'view' &&
    !h.scope.querySelector('[data-slot=catalog-record][data-mode=edit]')
  ) {
    for (const sw of h.all2(
      '[role=switch][aria-checked=false], [role=switch][data-state=unchecked]',
    )) {
      if (
        !h.inPage(sw) ||
        h.inNestedDialog(sw) ||
        sw.closest('[data-slot=dropdown-menu-content]')
      )
        continue;
      out.push(
        h.make(
          '18',
          'switchOff',
          'Công tắc đang tắt vẫn được vẽ ở màn xem',
          sw,
        ),
      );
    }
  }
  // Rule 10: the property column holds no cards.
  const { side } = h.columns();
  if (side) {
    for (const card of h.all2('[data-slot=card]', side)) {
      out.push(
        h.make('10', 'sideCard', 'Thẻ (card) trong cột thuộc tính', card),
      );
    }
  }
  return out;
}

/** Edit mode: an editing row carries nothing under its inputs (no sub-line, no group text) and the row has no strip under it. */
export function editRows(h: H, ctx: CheckContext): Finding[] {
  if (ctx.mode !== 'edit') return [];
  const out: Finding[] = [];
  for (const sub of h.all2('[data-slot=doc-lines] [data-slot=doc-subline]')) {
    // The item cell of a short frame has one quiet line under the name ("Thêm mô tả"); no other cell has.
    if (h.shortOf(sub) && sub.closest('[data-short-item]')) continue;
    out.push(
      h.make(
        '23',
        'editRows',
        'Dòng đang soạn có chữ phụ dưới ô nhập (line-details.md: chỉ lỗi)',
        sub,
      ),
    );
  }
  // Rows of one table have equal height when their content is the same kind.
  for (const table of h.all2('[data-slot=doc-lines][data-layout=table]')) {
    const rows = Array.from(
      table.querySelectorAll<HTMLElement>('[data-doc-row]'),
    ).filter(h.visible);
    if (rows.length < 2) continue;
    const heights = rows.map((r) => r.getBoundingClientRect().height);
    if (Math.max(...heights) - Math.min(...heights) > 1.5) {
      out.push(
        h.make(
          '22',
          'editRows',
          `Các dòng của bảng soạn cao không đều: ${Math.min(...heights).toFixed(0)} đến ${Math.max(...heights).toFixed(0)}px`,
          table,
          { suspect: true },
        ),
      );
    }
  }
  return out;
}
