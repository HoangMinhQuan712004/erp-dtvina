// Khung chung và BỘ DỮ LIỆU GIẢ của mẫu Mua hàng. Dựa trên ../kho/kho.js; chỉ thay thanh phân hệ và trình đơn.
// Hôm nay là thứ Tư 16/12/2026. Công ty xây dựng và bán vật liệu, thuế suất 8%, riêng thép 10%.
(function () {
  const { I, money, chip } = K;
  const MENU = [
    ['tong-quan', 'layout-grid', 'Tổng quan'],
    ['yeu-cau', 'clipboard-list', 'Yêu cầu vật tư'],
    ['bao-gia', 'message-square-quote', 'Hỏi và so sánh giá'],
    ['don-mua', 'shopping-basket', 'Đơn mua hàng'],
    ['phieu-nhan', 'package-check', 'Phiếu nhận hàng'],
    ['hoa-don', 'receipt-text', 'Hoá đơn mua hàng'],
    ['chi-phi', 'split', 'Chi phí mua hàng'],
    ['tra-tien', 'banknote', 'Trả tiền'],
    ['cong-no', 'hand-coins', 'Công nợ phải trả'],
    ['nha-cung-cap', 'store', 'Nhà cung cấp'],
    '-',
    ['mat-hang', 'package', 'Mặt hàng', true],
    ['bao-cao', 'chart-column', 'Báo cáo', true],
    ['thiet-lap', 'settings-2', 'Thiết lập', true],
  ];
  // Tắt Kế toán thì thanh trái không còn Kế toán và Tài sản (Tài sản cần Kế toán).
  const rails = (kt) =>
    [
      kt && ['calculator', 'Kế toán'],
      ['shopping-basket', 'Mua hàng'],
      ['shopping-cart', 'Bán hàng'],
      ['warehouse', 'Kho'],
      kt && ['landmark', 'Tài sản'],
    ].filter(Boolean);

  function shell({ active, crumb, body, overlay = '', kt, who = 'TH' }) {
    const rail = `<nav class="rail"><div class="logo">S</div><div class="ri">${I('search')}</div><div class="ri dot">${I('inbox')}</div><div class="ri">${I('house')}</div><hr>
      ${rails(kt).map(([ic, t]) => `<div class="ri ${t === 'Mua hàng' ? 'on' : ''}">${I(ic)}<span>${t}</span></div>`).join('')}<div style="flex:1"></div><div class="ri">${I('settings-2')}</div></nav>`;
    const menu = `<nav class="mmenu"><div class="mt">Mua hàng</div>${MENU.map((m) => (m === '-' ? '<hr>' : `<a class="mi ${m[0] === active ? 'on' : ''}">${I(m[1])}${m[2]}${m[3] ? `<span class="chev">${I('chevron-right', 's14')}</span>` : ''}</a>`)).join('')}</nav>`;
    const top = `<header class="top"><button class="ib">${I('panel-left')}</button><div class="crumb">${crumb.map((c, i) => (i ? `<span class="sep">${I('chevron-right', 's14')}</span>` : '') + `<span class="${i < crumb.length - 1 ? 'mutc' : ''}">${c}</span>`).join('')}</div><div class="sp"></div><button class="ib">${I('bell')}</button><button class="ib">${I('bot')}</button><div class="av">${who}</div></header>`;
    return `<div class="app">${rail}${menu}<div class="main">${top}<main class="page">${body}</main></div></div>${overlay}`;
  }

  // ---------- ô nhập ----------
  const fl = (label, v, o = {}) => `<div class="fl ${o.wide ? 'wide' : ''}"><label>${label}${o.req ? ' <span class="st">*</span>' : ''}</label>
    <div class="in ${o.sel ? 'sel' : ''} ${o.r ? 'r' : ''} ${o.cls || ''} ${v ? '' : 'ph'}"><span class="v">${v || o.ph || ''}</span>${o.icon ? `<span style="margin-left:auto;display:inline-flex" class="mut">${I(o.icon, 's14')}</span>` : ''}</div>${o.hint ? `<div class="hint ${o.hc || ''}">${o.hint}</div>` : ''}</div>`;
  const date = (label, v, o = {}) => fl(label, v, { icon: 'calendar', ...o });
  const facts = (list) => `<div class="facts">${list.map(([k, v]) => `<span class="f"><span>${k}</span><b>${v}</b></span>`).join('')}</div>`;
  const pr = (k, v, cls = '') => `<div class="pr ${cls}"><span>${k}</span><span class="num">${v}</span></div>`;
  const pg = (t, ...rows) => `<div class="pg"><div class="gt">${t}</div>${rows.join('')}</div>`;
  const prog = (k, v, pct, cls) => `<div class="pgr"><div class="pr"><span>${k}</span><span class="num">${v}</span></div><div class="bar ${cls}"><i style="width:${pct}%"></i></div></div>`;
  const people = (who) => pg('Người', pr('Người lập', who), pr('Được giao', '<span class="dash">Giao cho…</span>'));
  const nav = () => `<button class="ib bd hide-n">${I('chevron-left', 's14')}</button><button class="ib bd hide-n">${I('chevron-right', 's14')}</button>`;
  const more = `<button class="ib bd" aria-label="Thao tác khác">${I('ellipsis')}</button>`;
  // trình đơn ba chấm đang mở: [biểu tượng, tên, câu phụ, có vạch ngăn phía trên]
  const moreMenu = (list) => `<span class="rel"><button class="ib bd on" aria-label="Thao tác khác" aria-expanded="true">${I('ellipsis')}</button><div class="menu more">${list.map(([ic, t, s, sep]) => `${sep ? '<hr>' : ''}<div class="o">${I(ic)}<span>${t}${s ? `<span class="s">${s}</span>` : ''}</span></div>`).join('')}</div></span>`;
  const seg = (list, on) => `<span class="seg">${list.map((t, i) => `<button class="${i === on ? 'on' : ''}">${t}</button>`).join('')}</span>`;
  // `units`: các đơn vị không cộng chung được; có thì khoá nút "Số lượng" và nói lý do.
  const splitBy = (units) => units ? seg(['Giá trị hàng', 'Số lượng', 'Gõ tay'], 0).replace('<button class="">Số lượng', '<button class="" disabled>Số lượng') : seg(['Giá trị hàng', 'Số lượng', 'Gõ tay'], 0);
  const splitNote = (units) => units ? `<p class="splitnote">Không chia theo số lượng được vì ${units} không cộng chung với nhau.</p>` : '';
  // Các khoản chi của chi phí mua, dùng ở phiếu phân bổ và phiếu nhận. hd: số lấy từ hoá đơn hay tờ khai nên không gõ lại ở đây.
  function costs(rows, { read, total } = {}) {
    const cong = total ? money(sum(rows, (r) => r.t)) : '';
    const bin = `<td class="bin">${I('trash-2', 's14')}</td>`;
    const tr = (r) => {
      const fix = read || r.hd;
      return `<tr><td>${fix ? r.k : `<div class="in sel">${r.k}</div>`}</td><td>${fix ? r.to : `<div class="in">${r.to}</div>`}</td><td class="nw">${r.hd ? `<a class="link">${r.src}</a>` : fix ? r.src : `<div class="in sel">${r.src}</div>`}</td><td class="r b6 nw">${fix ? money(r.t) : `<div class="in r" style="width:120px;margin-left:auto">${money(r.t)}</div>`}</td>${read ? '' : bin}</tr>`;
    };
    const card = (r) =>
      read || r.hd
        ? `<div class="pcard"><div class="l1"><b style="flex:1">${r.k}</b><b class="num">${money(r.t)}</b></div><div class="l2"><span>${r.to}</span>${r.hd ? `<a class="link">${r.src}</a>` : `<span class="mut">${r.src}</span>`}</div></div>`
        : `<div class="pcard"><div class="qgrid"><label>Khoản chi<span class="in sel tx">${r.k}</span></label><label>Số tiền, chưa thuế<span class="in r">${money(r.t)}</span></label><label>Trả cho<span class="in tx">${r.to}</span></label><label>Nguồn tiền<span class="in sel tx">${r.src}</span></label></div></div>`;
    const add = (cls) => `<button class="btn ${cls}">${I('plus', 's14')}Thêm khoản chi</button><button class="btn ${cls}">${I('receipt-text', 's14')}Lấy từ hoá đơn</button>`;
    return `<div class="tw desk"><table class="tbl"><thead><tr><th>Khoản chi</th><th>Trả cho</th><th>Hoá đơn, nguồn tiền</th><th class="r">Số tiền, chưa thuế</th>${read ? '' : '<th class="bin"></th>'}</tr></thead><tbody>${rows.map(tr).join('')}${total ? `<tr class="tot"><td>Cộng</td><td></td><td></td><td class="r">${cong}</td><td></td></tr>` : ''}</tbody></table>${read ? '' : `<div class="addrow">${add('')}</div>`}</div>
      <div class="phone pcards">${rows.map(card).join('')}${total ? `<div class="between"><span class="mut">Cộng</span><b class="num">${cong}</b></div>` : ''}${read ? '' : `<div class="two">${add('out mid')}</div>`}</div>`;
  }
  const opts = (list, on) => `<div class="opts">${list.map(([t, s, off], i) => `<div class="opt ${i === on ? 'on' : ''} ${off ? 'off' : ''}" ${off ? 'aria-disabled="true"' : ''}><span class="o"></span><span><b>${t}</b><span class="s">${s}</span></span></div>`).join('')}</div>`;
  const tick = (on) => `<span class="cbx ${on ? 'on' : ''}">${on ? I('check', 's12') : ''}</span>`;

  // ---------- ngăn bản ghi ----------
  function drawer({ head, above = '', sum = '', tabs, on = 'l', left, props, bar = '', popup = '' }) {
    return `<div class="scrim"></div><section class="drawer"><div class="rscroll">${K.rhead(head)}${above}${sum ? `<div class="above-sum">${sum}</div>` : ''}
      ${K.tabs([...tabs, ['f', 'Tệp đính kèm', head.files || 0], ['c', 'Bình luận', head.notes || 0], ['log', 'Nhật ký', head.logs || 1]], on)}
      <div class="rbody ${props ? '' : 'one'}"><div class="left">${left}</div>${props ? `<aside class="props">${sum ? `<div class="summary">${sum}</div>` : ''}${props}</aside>` : ''}</div></div>${bar ? `<footer class="rbar">${bar}</footer>` : ''}</section>${popup}`;
  }
  const draftBar = (note = '') => `<span class="mut cnt">${note}</span><span class="sp"></span><button class="btn gh">Bỏ thay đổi <span class="kbd">Esc</span></button><button class="btn sec">Lưu nháp <span class="kbd">Ctrl S</span></button>`;
  const addRow = `<div class="addrow"><button class="btn">${I('plus', 's14')}Thêm dòng hàng</button></div>`;
  const addCard = `<button class="btn out" style="justify-content:center">${I('plus', 's14')}Thêm dòng hàng</button>`;
  const listHead = ({ tile, icon, title, sub, btn }) => `<div class="ph"><div class="tile ${tile}">${I(icon)}</div><div><h1>${title}</h1>${sub ? `<div class="mut t13">${sub}</div>` : ''}</div><div class="sp"></div>${btn ? `<button class="btn pri">${I('plus', 's14')}${btn}</button>` : ''}</div>`;
  const tools = (ph) => `<div class="tools"><div class="search">${I('search', 's14')}<span class="ph-t">${ph}</span></div><button class="btn sec">${I('list-filter', 's14')}Lọc</button><button class="tchip">${I('eye-off', 's14')}Đã huỷ</button><button class="btn gh desk-l">Bộ lọc đã lưu</button><div style="flex:1" class="desk-l"></div><button class="btn sec desk-l">${I('file-spreadsheet', 's14')}Xuất Excel</button></div>`;

  // ---------- dữ liệu ----------
  const MP = 'Vật liệu Minh Phát',
    HG = 'Thép Hoàng Gia',
    DT = 'Cát đá Đồng Tâm',
    TC = 'Điện nước Thành Công',
    TP = 'Gỗ ván Tân Phú',
    HB = 'Sơn Hoà Bình',
    PT = 'Vật liệu Phú Thịnh';
  // DMH-2026-00031, Minh Phát. Số đặt và đã nhận theo đơn vị mua; 1 tấn xi măng = 20 bao.
  const DMH31 = [
    { n: 'Xi măng PCB40, bao 50 kg', u: 'tấn', sl: 100, nhan: 60, g: 1600000, can: '13/12/2026', tre: 3 },
    { n: 'Đá 1x2', u: 'm³', sl: 40, nhan: 0, g: 380000, can: '20/12/2026' },
    { n: 'Cát vàng xây tô', u: 'm³', sl: 50, nhan: 50, g: 420000, can: '13/12/2026' },
    { n: 'Gạch ống 8x8x18', u: 'viên', sl: 10000, nhan: 10000, g: 1250, can: '13/12/2026' },
  ];
  // Hoá đơn còn nợ: số chứng từ, số hoá đơn, ngày, hạn, còn nợ, câu về hạn, nhóm hạn, tổng hoá đơn, chờ điều chỉnh.
  const NO = {
    [MP]: [
      ['HDM-2026-00031', '0000412', '10/11/2026', '10/12/2026', 46400000, 'quá hạn 6 ngày', 'qua', 86400000],
      ['HDM-2026-00035', '0000437', '20/11/2026', '20/12/2026', 64800000, 'còn 4 ngày', 'tuan', 64800000],
      ['HDM-2026-00038', '0000458', '04/12/2026', '03/01/2027', 37800000, '', 'sau', 37800000],
    ],
    [HG]: [
      ['HDM-2026-00033', '0001187', '17/11/2026', '17/12/2026', 71500000, 'ngày mai', 'tuan', 71500000],
      ['HDM-2026-00036', '0001203', '28/11/2026', '28/12/2026', 33000000, '', 'sau', 34100000, true],
    ],
    [TC]: [
      ['HDM-2026-00032', '0000071', '14/11/2026', '14/12/2026', 8640000, 'quá hạn 2 ngày', 'qua', 10800000],
      ['HDM-2026-00043', '0000078', '23/11/2026', '23/12/2026', 4860000, '', 'sau', 4860000],
      ['HDM-2026-00044', '0000079', '23/11/2026', '23/12/2026', 4104000, '', 'sau', 4104000],
      ['HDM-2026-00045', '0000080', '23/11/2026', '23/12/2026', 3996000, '', 'sau', 3996000],
    ],
    [HB]: [['HDM-2026-00039', '0000233', '18/11/2026', '18/12/2026', 5400000, 'còn 2 ngày', 'tuan', 5400000]],
    [DT]: [['HDM-2026-00037', '0000164', '09/12/2026', '24/12/2026', 22680000, '', 'sau', 22680000]],
    [TP]: [['HDM-2026-00030', '0000305', '06/11/2026', '05/01/2027', 16200000, '', 'sau', 16200000]],
  };
  const sum = (rows, f) => rows.reduce((a, r) => a + f(r), 0);

  window.M = { shell, fl, date, facts, pr, pg, prog, people, nav, more, moreMenu, seg, splitBy, splitNote, costs, opts, tick, drawer, draftBar, addRow, addCard, listHead, tools, sum, MP, HG, DT, TC, TP, HB, PT, DMH31, NO, I, money, chip };
})();
