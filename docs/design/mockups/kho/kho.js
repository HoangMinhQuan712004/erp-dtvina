// Khung dùng chung cho các mẫu tĩnh phân hệ Kho. Mỗi trang gọi page({...}) với các trạng thái của nó.
// Tham số: ?s=<trạng thái>  &t=dark  &shot=1 (ẩn bảng chọn trạng thái khi chụp ảnh).
(function () {
  const q = new URLSearchParams(location.search);
  if (q.get('t') === 'dark') document.documentElement.dataset.theme = 'dark';
  if (q.get('shot')) document.addEventListener('DOMContentLoaded', () => document.body.classList.add('shot'));

  const I = (name, cls = '') =>
    `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${(window.ICONS || {})[name] || ''}</svg>`;
  const chip = (cls, text) => `<span class="chip ${cls}">${text}</span>`;
  const money = (n) => (n < 0 ? '−' : '') + Math.abs(Math.round(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const qty = (n) => {
    const s = Math.abs(n).toString().split('.');
    return (n < 0 ? '−' : '') + s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (s[1] ? ',' + s[1] : '');
  };

  const RAIL = [
    ['calculator', 'Kế toán'],
    ['shopping-basket', 'Mua hàng'],
    ['shopping-cart', 'Bán hàng'],
    ['warehouse', 'Kho'],
    ['landmark', 'Tài sản'],
  ];
  const MENU = [
    ['tong-quan', 'layout-grid', 'Tổng quan'],
    ['phieu-kho', 'arrow-left-right', 'Phiếu kho'],
    ['kiem-ke', 'clipboard-check', 'Kiểm kê'],
    ['mat-hang', 'package', 'Mặt hàng'],
    ['kho', 'map-pin-house', 'Kho'],
    ['cuoi-ky', 'calendar-check', 'Cuối kỳ kho'],
    '-',
    ['bao-cao', 'chart-column', 'Báo cáo', true],
    ['thiet-lap', 'settings-2', 'Thiết lập', true],
  ];

  function shell({ active, crumb, body, overlay = '' }) {
    const rail = `<nav class="rail">
      <div class="logo">S</div>
      <div class="ri">${I('search')}</div>
      <div class="ri dot">${I('inbox')}</div>
      <div class="ri">${I('house')}</div>
      <hr>
      ${RAIL.map(([ic, t]) => `<div class="ri ${t === 'Kho' ? 'on' : ''}">${I(ic)}<span>${t}</span></div>`).join('')}
      <div style="flex:1"></div>
      <div class="ri">${I('settings-2')}</div>
    </nav>`;
    const menu = `<nav class="mmenu"><div class="mt">Kho</div>${MENU.map((m) =>
      m === '-'
        ? '<hr>'
        : `<a class="mi ${m[0] === active ? 'on' : ''}">${I(m[1])}${m[2]}${m[3] ? `<span class="chev">${I('chevron-right', 's14')}</span>` : ''}</a>`,
    ).join('')}</nav>`;
    const top = `<header class="top">
      <button class="ib" aria-label="Trình đơn">${I('panel-left')}</button>
      <div class="crumb">${crumb.map((c, i) => (i ? `<span class="sep">${I('chevron-right', 's14')}</span>` : '') + `<span class="${i < crumb.length - 1 ? 'mutc' : ''}">${c}</span>`).join('')}</div>
      <div class="sp"></div>
      <button class="ib">${I('bell')}</button>
      <button class="ib">${I('bot')}</button>
      <div class="av">TH</div>
    </header>`;
    return `<div class="app">${rail}${menu}<div class="main">${top}<main class="page">${body}</main></div></div>${overlay}`;
  }

  // Bảng chọn trạng thái cho người duyệt mẫu (ẩn khi &shot=1).
  function stateBar(states, cur) {
    return `<div class="mock-states">${states
      .map(([k, t]) => `<a class="${k === cur ? 'on' : ''}" href="?s=${k}${q.get('t') ? '&t=' + q.get('t') : ''}">${t}</a>`)
      .join(' ')}</div>`;
  }

  function page({ states, render }) {
    const cur = q.get('s') || states[0][0];
    document.addEventListener('DOMContentLoaded', () => {
      document.body.innerHTML = render(cur) + stateBar(states, cur);
    });
  }

  // Đầu ngăn bản ghi: nút phóng to, ô biểu tượng, loại, mã, chip, nút.
  function rhead({ tile, icon, kind, code, chips = '', acts = '' }) {
    return `<div class="rhead">
      <button class="ib ex hide-n" aria-label="Mở rộng">${I('maximize-2', 's14')}</button>
      <div class="tile ${tile}">${I(icon, 's20')}</div>
      <div class="t"><div class="kind">${kind}</div><div class="code"><h1>${code}</h1>${chips}</div></div>
      <button class="ib x" aria-label="Đóng">${I('x')}</button>
      <div class="acts">${acts}</div>
    </div>`;
  }
  function tabs(list, on) {
    return `<nav class="rtabs">${list
      .map(([k, t, n]) => `<a class="${k === on ? 'on' : ''} ${n === 0 ? 'z' : ''}">${t}${n === undefined ? '' : ` <span class="n">${n}</span>`}</a>`)
      .join('')}</nav>`;
  }

  window.K = { I, chip, money, qty, shell, page, rhead, tabs, q };
})();
