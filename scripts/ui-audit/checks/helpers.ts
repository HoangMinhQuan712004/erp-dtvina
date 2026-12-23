/* global document, getComputedStyle, window, CSS */
// Helpers shared by every check. A check runs inside the page (`page.evaluate`), so it cannot import anything: the runner
// injects `(${helpers})()` and passes the result as the first argument of the check. Keep this function self-contained.

export type Rect = { x: number; y: number; w: number; h: number };
export type Finding = {
  /** Rule number of .agents/rules/record-layout.md, or a short key (`10b`, `touch`, `scroll`, `page`). */
  rule: string;
  check: string;
  /** What is wrong, short, Vietnamese. */
  msg: string;
  /** Short readable selector for the report. */
  selector: string;
  /** Exact path (nth-child chain) so the annotator can find the element again. */
  path: string;
  /** Viewport rectangle at the time of measuring. */
  rect: Rect;
  /** Number of equal findings merged into this one (a defect repeated on every row of a table). */
  count?: number;
  /** A heuristic that can be wrong: shown as "nghi" in the report. */
  suspect?: boolean;
  /** Group key for a report table that decides by group (the font sizes: `17px | record-header/h1`). */
  group?: string;
  /** A piece of the text the finding is about. */
  sample?: string;
  /** Second position for the "number printed twice" check. */
  other?: { selector: string; path: string; rect: Rect };
  /** Where it was measured (filled by the runner). */
  where?: string;
};
export type CheckContext = {
  kind: 'list' | 'record' | 'other';
  mode: 'view' | 'edit';
  tab: string;
  width: number;
  touch: boolean;
  theme: 'light' | 'dark';
  /** Pixel width of the pane at which the two-column frame applies. */
  paneRem: number;
  /** The audit screen id (`rec:salesInvoice:draft`). */
  screen?: string;
};

export function helpers() {
  const win = window;
  // A record opens as a drawer over its list: its checks look inside the drawer only, so the list behind it is not counted twice.
  const dialogs = Array.from(
    document.querySelectorAll<HTMLElement>('[role=dialog]'),
  ).filter((d) =>
    d.querySelector(
      '[data-slot=record-page], [data-slot=document-frame], [data-short-form]',
    ),
  );
  const scope: HTMLElement = dialogs[dialogs.length - 1] ?? document.body;
  const all = (selector: string, root: ParentNode = scope): HTMLElement[] =>
    Array.from(root.querySelectorAll<HTMLElement>(selector));
  const style = (el: Element) => getComputedStyle(el);
  const visible = (el: Element): boolean => {
    if (el.closest('[data-ui-audit-skip]')) return false;
    const s = style(el);
    if (s.visibility === 'hidden' || s.display === 'none') return false;
    if (Number(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    // `sr-only` and other clipped boxes.
    if (
      s.getPropertyValue('clip') === 'rect(0px, 0px, 0px, 0px)' ||
      s.clipPath === 'inset(50%)'
    )
      return false;
    return el.getClientRects().length > 0;
  };
  const rect = (el: Element): Rect => {
    const r = el.getBoundingClientRect();
    return {
      x: Math.round(r.x),
      y: Math.round(r.y),
      w: Math.round(r.width),
      h: Math.round(r.height),
    };
  };
  const text = (el: Element) =>
    (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const ownText = (el: Element) =>
    Array.from(el.childNodes)
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent ?? '')
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
  const path = (el: Element): string => {
    const parts: string[] = [];
    for (
      let e: Element | null = el;
      e && e !== document.documentElement;
      e = e.parentElement
    ) {
      const parent: Element | null = e.parentElement;
      if (!parent) break;
      const index = Array.from(parent.children).indexOf(e) + 1;
      parts.unshift(`${e.tagName.toLowerCase()}:nth-child(${index})`);
    }
    return `html > ${parts.join(' > ')}`;
  };
  /** A short selector (and, with `key`, a version with no positions so equal defects on sibling rows group together). */
  const label = (el: Element): string => {
    const parts: string[] = [];
    let e: Element | null = el;
    for (let depth = 0; e && e !== document.body && depth < 4; depth += 1) {
      const slot = e.getAttribute('data-slot');
      const role = e.getAttribute('role');
      const classes = Array.from(e.classList)
        .filter((c) => /^[a-z][a-z0-9-]*$/i.test(c) && c.length < 18)
        .slice(0, 1)
        .map((c) => `.${c}`)
        .join('');
      const own = `${e.tagName.toLowerCase()}${slot ? `[data-slot=${slot}]` : ''}${role && !slot ? `[role=${role}]` : ''}${slot || role ? '' : classes}`;
      parts.unshift(own);
      if (slot) break;
      e = e.parentElement;
    }
    return parts.join(' > ');
  };
  /** Inside a dialog that opened over the record (not the drawer that is the record itself). */
  const inNestedDialog = (el: Element): boolean => {
    const d = el.closest('[role=dialog]');
    return !!d && d !== scope;
  };
  const all2 = (selector: string, root: ParentNode = scope): HTMLElement[] =>
    all(selector, root).filter(visible);
  const scrollerOf = (el: Element): HTMLElement | null => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const s = style(p);
      if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) return p;
    }
    return null;
  };
  /** Merge findings that name the same defect at the same place of different rows: same rule, check, message and short selector. */
  const collapse = (list: Finding[]): Finding[] => {
    const groups = new Map<string, Finding>();
    for (const f of list) {
      const key = `${f.rule}|${f.check}|${f.msg.replace(/\d+/g, '#')}|${f.selector}`;
      const g = groups.get(key);
      if (g) g.count = (g.count ?? 1) + 1;
      else groups.set(key, { ...f, count: f.count ?? 1 });
    }
    return Array.from(groups.values());
  };
  const make = (
    rule: string,
    check: string,
    msg: string,
    el: Element,
    extra: Partial<Finding> = {},
  ): Finding => ({
    rule,
    check,
    msg,
    selector: label(el),
    path: path(el),
    rect: rect(el),
    ...extra,
  });
  /** Elements that belong to the open record or list, not to the shell around it (sidebar, header, toasts). */
  const inPage = (el: Element): boolean =>
    scope.contains(el) &&
    !el.closest(
      '[data-slot=sidebar], [data-sidebar], [data-slot=toaster], [data-sonner-toaster], [data-ui-audit-skip], [data-slot=app-header]',
    );
  /** The scrolling regions of a record: left body and right column. */
  const columns = () => ({
    main: scope.querySelector<HTMLElement>('[data-slot=record-main]'),
    side: scope.querySelector<HTMLElement>('[data-slot=record-side]'),
  });
  /**
   * The short frame (`.agents/rules/short-form.md`) the element stands in, or null: `data-short-form` on the entry frame,
   * `data-short-form="view"` on the view frame. Every exception of the short edition is asked through this, so a screen of the
   * full edition is never measured more loosely.
   */
  const shortOf = (el: Element) => el.closest<HTMLElement>('[data-short-form]');
  const shortFrame = scope.querySelector<HTMLElement>('[data-short-form]');
  /** In a short frame: a text cut on purpose whose whole text shows on hover (a `title` that holds it, or `CutText`). */
  const wholeOnHover = (el: Element): boolean => {
    const frame = shortOf(el);
    if (!frame) return false;
    if (el.closest('[data-slot=cut-text], [data-cut-text]')) return true;
    const own = text(el);
    for (let p: Element | null = el; p && p !== frame; p = p.parentElement) {
      const title = (p.getAttribute('title') ?? '').replace(/\s+/g, ' ').trim();
      if (title && title.includes(own)) return true;
    }
    return false;
  };
  /**
   * The table head of a short frame is 40px and its gear takes a finger's 44px: the button's empty rim is what overflows. True when every
   * letter of the head still stands inside it.
   */
  const onlyHitAreaCut = (el: Element): boolean => {
    if (!shortOf(el) || !el.matches('[data-slot=doc-lines-head]')) return false;
    const box = el.getBoundingClientRect();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.height > 0 && (r.top < box.top - 1 || r.bottom > box.bottom + 1))
        return false;
    }
    return true;
  };
  const rootColors = () => {
    // Every custom property declared by the loaded stylesheets, read as the running theme resolves it.
    const names = new Set<string>();
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      const walk = (list: CSSRuleList) => {
        for (const rule of Array.from(list)) {
          const r = rule as CSSStyleRule & { cssRules?: CSSRuleList };
          if (r.style) {
            for (const name of Array.from(r.style)) {
              if (name.startsWith('--')) names.add(name);
            }
          }
          if (r.cssRules) walk(r.cssRules);
        }
      };
      walk(rules);
    }
    return Array.from(names);
  };
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  /** A CSS colour as [r, g, b, a] (any syntax the browser understands), or null. */
  const rgba = (value: string): [number, number, number, number] | null => {
    if (!g || !value || value === 'transparent') return null;
    g.clearRect(0, 0, 1, 1);
    g.fillStyle = '#000';
    g.fillStyle = value;
    g.fillRect(0, 0, 1, 1);
    const d = g.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  return {
    win,
    scope,
    inNestedDialog,
    all,
    all2,
    style,
    visible,
    rect,
    text,
    ownText,
    path,
    label,
    scrollerOf,
    collapse,
    make,
    inPage,
    columns,
    shortOf,
    shortFrame,
    wholeOnHover,
    onlyHitAreaCut,
    rootColors,
    rgba,
    CSS,
  };
}

export type H = ReturnType<typeof helpers>;
