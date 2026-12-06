// Runs in the page: returns a list of issue strings for one lines container.
(arg) => {
  const root = document.querySelector(`[data-sweep="${arg.mark}"]`);
  const touch = arg.touch;
  const issues = [];
  const rect = (e) => e.getBoundingClientRect();
  const name = (e) => (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 40);
  const R = rect(root);
  if (root.scrollWidth > root.clientWidth + 1) issues.push(`table scrolls sideways (${root.scrollWidth}>${root.clientWidth})`);
  if (document.documentElement.scrollWidth > window.innerWidth + 1) issues.push(`page scrolls sideways (${document.documentElement.scrollWidth}>${window.innerWidth})`);
  const all = [...root.querySelectorAll('*')];
  for (const e of all) {
    const cs = getComputedStyle(e);
    if (e.children.length === 0 && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1 && (cs.textOverflow === 'ellipsis' || cs.overflowX === 'hidden' || cs.overflowX === 'clip') && !e.closest('[aria-hidden=true]') && !e.closest('.sr-only'))
      issues.push(`text cut: "${e.textContent.trim().slice(0, 40)}" (${e.scrollWidth}>${e.clientWidth})`);
    if (e.tagName === 'INPUT' && e.clientWidth > 4 && e.value && e.scrollWidth > e.clientWidth + 1 && e.type !== 'checkbox' && e.type !== 'hidden')
      issues.push(`input value cut: "${e.value.slice(0, 30)}" (${e.scrollWidth}>${e.clientWidth})`);
  }
  const visible = (e) => { const r = rect(e); const cs = getComputedStyle(e); return r.width > 4 && r.height > 4 && cs.visibility !== 'hidden' && cs.opacity !== '0' && !e.closest('.sr-only,[aria-hidden=true]') && !(cs.position === 'absolute' && /rect\(0/.test(cs.clip)); };
  for (const b of root.querySelectorAll('button,[role=combobox],[data-slot=input-group]')) {
    const br = rect(b);
    if (br.width < 4) continue;
    const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (!node.textContent.trim()) continue;
      const range = document.createRange(); range.selectNodeContents(node);
      const tr = range.getBoundingClientRect();
      if (tr.width && (tr.bottom > br.bottom + 1.5 || tr.top < br.top - 1.5 || tr.right > br.right + 1.5)) { issues.push(`text overflows its box: "${node.textContent.trim().slice(0, 40)}" in ${b.getAttribute('aria-label') || b.tagName}`); break; }
    }
  }
  const controls = [...root.querySelectorAll('button,input,[role=combobox],textarea,select,[role=switch]')].filter(visible);
  for (const c of controls) {
    const cr = rect(c);
    let p = c.parentElement;
    while (p && p !== root.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
        const pr = rect(p);
        if (p !== root && (cr.left < pr.left - 1 || cr.right > pr.right + 1 || cr.top < pr.top - 1 || cr.bottom > pr.bottom + 1)) {
          issues.push(`control clipped: ${c.tagName.toLowerCase()} "${name(c)}" outside its ${p.getAttribute('data-slot') || p.tagName.toLowerCase()}`);
          break;
        }
      }
      p = p.parentElement;
    }
    const cell = c.closest('[role=cell],[data-doc-cell]');
    if (cell) {
      const k = rect(cell);
      if (cr.right > k.right + 1 || cr.left < k.left - 1) issues.push(`control spills out of its cell: "${name(c)}" (${Math.round(cr.right - k.right)}px right, ${Math.round(k.left - cr.left)}px left)`);
    }
    if (touch && cr.height < 43.5 && (c.tagName === 'BUTTON' || c.getAttribute('role') === 'combobox' || c.tagName === 'INPUT') && c.type !== 'checkbox') issues.push(`touch target under 44px: ${c.tagName.toLowerCase()} "${name(c)}" ${Math.round(cr.width)}x${Math.round(cr.height)}`);
  }
  const rows = [...root.querySelectorAll('[data-doc-row],tr,li')];
  for (const row of rows) {
    const ins = [...row.querySelectorAll('input:not([type=checkbox]):not([type=hidden]),[role=combobox],textarea,select,[data-slot=input-group]')]
      .filter((e) => rect(e).height > 0 && !(e.tagName === 'INPUT' && e.closest('[data-slot=input-group]')));
    const boxes = ins.map(rect);
    if (boxes.length < 2) continue;
    const tops = boxes.map((b) => b.top);
    if (Math.max(...tops) - Math.min(...tops) > 40) continue;
    const hs = boxes.map((b) => Math.round(b.height));
    const cs = boxes.map((b) => Math.round(b.top + b.height / 2));
    if (Math.max(...hs) - Math.min(...hs) > 2) issues.push(`inputs of one row differ in height: ${hs.join('/')}`);
    if (Math.max(...cs) - Math.min(...cs) > 2) issues.push(`inputs of one row not on one centre line: ${cs.join('/')}`);
  }
  if (root.getAttribute('data-mode') === 'edit' && root.querySelector('[data-slot=doc-subline]')) issues.push('DocSubline inside an editing table');
  for (const cell of root.querySelectorAll('[data-card-role]')) {
    const content = cell.children[1];
    if (content && !content.textContent.trim() && !content.querySelector('input,button,select,textarea,[role=combobox],[role=switch]'))
      issues.push(`empty cell in a card: "${(cell.children[0]?.textContent || '').trim()}"`);
  }
  for (const l of root.querySelectorAll('label')) if (!l.textContent.trim() && !l.querySelector('input,button')) issues.push('empty label');
  if (root.getAttribute('data-layout') === 'table') {
    const heads = [...root.querySelectorAll('[role=columnheader]')].map(rect);
    const row = root.querySelector('[data-doc-row]');
    if (row) {
      const cells = [...row.querySelectorAll('[role=cell]')].map(rect);
      if (heads.length === cells.length) heads.forEach((h, i) => { if (Math.abs(h.left - cells[i].left) > 1.5 || Math.abs(h.width - cells[i].width) > 1.5) issues.push(`header ${i} not on its column (${Math.round(h.left - cells[i].left)}, ${Math.round(h.width - cells[i].width)})`); });
    }
    const add = root.querySelector('[data-slot=doc-line-add]');
    if (add) { const a = rect(add); if (Math.abs(a.left - R.left) > 2 || a.right > R.right + 1) issues.push('add row not the table width'); }
  }
  for (const row of root.querySelectorAll('[data-doc-row]')) {
    const rr = rect(row);
    if (getComputedStyle(row).display !== 'contents' && rr.height > 260) issues.push(`very tall card ${Math.round(rr.height)}px`);
  }
  return [...new Set(issues)];
}
