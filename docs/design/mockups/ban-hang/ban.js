// Khung chung và BỘ DỮ LIỆU GIẢ của mẫu Bán hàng. Dùng lại ../kho/kho.js (K) và ../mua-hang/mua.js (M); chỉ thay thanh phân hệ,
// trình đơn và dữ liệu. Tham số thêm: &kt=1 bật Kế toán (mặc định tắt), &kho=0 tắt Kho, &bg=0 tắt Báo giá.
// Hôm nay là thứ Bảy 19/12/2026. Công ty TNHH Thiết bị điện Nam Phong: phân phối đồ điện cho cửa hàng và nhà thầu,
// TT133, thuế GTGT khấu trừ, thuế suất 8%. Bản "không tách thuế" là Hộ kinh doanh Điện nước Phúc An (nộp GTGT trực tiếp).
(function () {
  const { I, money, chip, q } = K;
  const KT = q.get('kt') === '1';
  const KHO = q.get('kho') !== '0' && q.get('s') !== 'noStock';
  const BG = q.get('bg') !== '0' && q.get('s') !== 'noQuotes';

  const MENU = [
    ['tong-quan', 'layout-grid', 'Tổng quan'],
    BG && ['bao-gia', 'message-square-quote', 'Báo giá'],
    ['don-ban', 'shopping-cart', 'Đơn bán hàng'],
    KHO && ['phieu-giao', 'truck', 'Phiếu giao hàng'],
    ['hoa-don', 'receipt-text', 'Hoá đơn bán hàng'],
    ['tra-hang', 'undo-2', 'Trả hàng bán'],
    ['thu-tien', 'banknote', 'Thu tiền'],
    ['cong-no', 'hand-coins', 'Công nợ phải thu'],
    ['khach-hang', 'users', 'Khách hàng'],
    '-',
    ['mat-hang', 'package', 'Mặt hàng', true],
    ['bao-cao', 'chart-column', 'Báo cáo', true],
    ['thiet-lap', 'settings-2', 'Thiết lập', true],
  ].filter(Boolean);
  // Tắt Kế toán thì thanh trái không còn Kế toán và Tài sản; tắt Kho thì không còn Kho.
  const rails = () =>
    [KT && ['calculator', 'Kế toán'], ['shopping-basket', 'Mua hàng'], ['shopping-cart', 'Bán hàng'], KHO && ['warehouse', 'Kho'], KT && ['landmark', 'Tài sản']].filter(Boolean);

  function shell({ active, crumb, body, overlay = '', who = 'TT' }) {
    const rail = `<nav class="rail"><div class="logo">S</div><div class="ri">${I('search')}</div><div class="ri dot">${I('inbox')}</div><div class="ri">${I('house')}</div><hr>
      ${rails().map(([ic, t]) => `<div class="ri ${t === 'Bán hàng' ? 'on' : ''}">${I(ic)}<span>${t}</span></div>`).join('')}<div style="flex:1"></div><div class="ri">${I('settings-2')}</div></nav>`;
    const menu = `<nav class="mmenu"><div class="mt">Bán hàng</div>${MENU.map((m) => (m === '-' ? '<hr>' : `<a class="mi ${m[0] === active ? 'on' : ''}">${I(m[1])}${m[2]}${m[3] ? `<span class="chev">${I('chevron-right', 's14')}</span>` : ''}</a>`)).join('')}</nav>`;
    const top = `<header class="top"><button class="ib">${I('panel-left')}</button><div class="crumb">${crumb.map((c, i) => (i ? `<span class="sep">${I('chevron-right', 's14')}</span>` : '') + `<span class="${i < crumb.length - 1 ? 'mutc' : ''}">${c}</span>`).join('')}</div><div class="sp"></div><button class="ib">${I('bell')}</button><button class="ib">${I('bot')}</button><div class="av">${who}</div></header>`;
    return `<div class="app">${rail}${menu}<div class="main">${top}<main class="page">${body}</main></div></div>${overlay}`;
  }

  // "Tạo ▾": [biểu tượng, tên, câu phụ, khoá]
  const tao = (list, open, cls = 'pri') =>
    `<span class="rel"><button class="btn ${cls}" aria-haspopup="menu" ${open ? 'aria-expanded="true"' : ''}>${I('plus', 's14')}Tạo<span class="chv">${I('chevron-down', 's14')}</span></button>${
      open ? `<div class="menu tao" role="menu">${list.map(([ic, t, s, off]) => `<div class="o ${off ? 'off' : ''}" role="menuitem" ${off ? 'aria-disabled="true"' : ''}>${I(ic)}<span><b>${t}</b>${s ? `<span class="s">${s}</span>` : ''}</span></div>`).join('')}</div>` : ''
    }</span>`;

  // Hạn mức nợ của khách: [hạn mức, đang nợ gồm đơn và phiếu chưa lập hoá đơn, chứng từ này]
  function limit(lim, used, add = 0) {
    const after = used + add, left = lim - after, pct = Math.min(100, (after / lim) * 100);
    return M.pg(
      'Hạn mức nợ của khách',
      `<div class="pgr lim"><div class="pr"><span>Đang dùng${add ? ', tính cả đơn này' : ''}</span><span class="num">${money(after)}</span></div><div class="bar ${left < 0 ? 'over' : pct > 80 ? 'part' : 'ok'}"><i style="width:${pct}%"></i></div></div>`,
      M.pr('Hạn mức', money(lim)),
      left < 0 ? M.pr('Vượt', `<b class="red">${money(-left)}</b>`) : M.pr('Còn được nợ', money(left)),
    );
  }

  // Bảng dòng hàng đọc: cột Số lượng chỉ có số, cột ĐVT riêng (record-layout 22b).
  // cols: [{h, r, f(row)}]; mỗi dòng có n (tên), sl, u, quy (gợi ý quy đổi), sub (dòng phụ dưới tên)
  const lineName = (r, op = true) => `${op ? `<span class="op">${I('chevron-right', 's14')}</span>` : ''}${r.n}${r.sub ? `<span class="sub">${r.sub}</span>` : ''}`;
  const unitCell = (r) => `<td class="u">${r.u}${r.quy ? `<span class="sub">${r.quy}</span>` : ''}</td>`;

  // ---------- dữ liệu ----------
  const CTY = 'Thiết bị điện Nam Phong';
  const C = {
    TL: 'Điện nước Tư Lành',
    AK: 'Xây dựng An Khang',
    MC: 'Đại lý điện Minh Châu',
    PL: 'Điện máy Phước Lộc',
    BT: 'Cơ điện Bảo Tín',
    TG: 'Nhà thầu Trần Gia',
    MK: 'Mekong Trading Co., Ltd',
  };
  // Mặt hàng: tên, ĐVT bán, quy đổi, giá bán, giá vốn một ĐVT bán
  const IT = {
    cap25: { n: 'Dây điện đôi 2x2,5 mm²', u: 'cuộn', quy: '= 100 m', g: 1850000, von: 1520000 },
    cap15: { n: 'Dây điện đôi 2x1,5 mm²', u: 'cuộn', quy: '= 100 m', g: 1180000, von: 965000 },
    oc: { n: 'Ổ cắm ba lỗ có nắp', u: 'hộp', quy: '= 10 cái', g: 460000, von: 372000 },
    led: { n: 'Bóng LED tròn 9 W', u: 'thùng', quy: '= 50 bóng', g: 1550000, von: 1240000 },
    cb: { n: 'Cầu dao tự động 1 pha 32 A', u: 'cái', g: 145000, von: 112000 },
    bom: { n: 'Máy bơm nước 750 W', u: 'cái', g: 2650000, von: 2180000 },
    quat: { n: 'Quạt trần 5 cánh 56 inch', u: 'cái', g: 1890000, von: 1510000 },
    keo: { n: 'Keo silicon trung tính 300 ml', u: 'thùng', quy: '= 24 tuýp', g: 1200000, von: 950000 },
    ong: { n: 'Ống luồn dây PVC 20 mm', u: 'cây', g: 18000, von: 13500 },
  };
  const L = (k, o) => ({ ...IT[k], ...o });
  const sum = (rows, f) => rows.reduce((a, r) => a + f(r), 0);
  const vat = (n) => Math.round(n * 0.08);

  // Đơn bán của Tư Lành, DBH-2026-00108: đặt 15/12, giao 18/12 và 22/12. Đã giao một lần (PGH-2026-00146 ngày 18/12).
  const DBH108 = [
    L('cap25', { sl: 20, giao: 8, hd: 0, ngay: '18/12/2026', tre: 1 }),
    L('oc', { sl: 30, giao: 30, hd: 30, ngay: '18/12/2026' }),
    L('led', { sl: 10, giao: 0, hd: 0, ngay: '22/12/2026' }),
    L('keo', { sl: 4, giao: 0, hd: 0, ngay: '22/12/2026' }),
    L('quat', { sl: 6, giao: 0, hd: 0, ngay: '22/12/2026' }),
  ];

  // Công nợ phải thu: khách → hoá đơn [số, ngày, hạn, còn nợ, câu về hạn, nhóm, tổng, số HĐĐT]
  const NO = {
    [C.AK]: [
      ['HDB-2026-00076', '06/11/2026', '30/11/2026', 41200000, 'quá hạn 19 ngày', 'qua', 45360000, '00000371'],
      ['HDB-2026-00083', '25/11/2026', '15/12/2026', 17100000, 'quá hạn 4 ngày', 'qua', 57240000, '00000398'],
      ['HDB-2026-00089', '16/12/2026', '15/01/2027', 64800000, '', 'sau', 64800000, '00000417'],
    ],
    [C.TL]: [
      ['HDB-2026-00079', '20/11/2026', '20/12/2026', 22680000, 'hạn ngày mai', 'tuan', 22680000, '00000384'],
      ['HDB-2026-00084', '18/12/2026', '17/01/2027', 14904000, '', 'sau', 14904000, '00000409'],
    ],
    [C.MC]: [
      ['HDB-2026-00072', '29/10/2026', '28/11/2026', 8640000, 'quá hạn 21 ngày', 'qua', 32400000, '00000352'],
      ['HDB-2026-00085', '19/12/2026', '18/01/2027', 51840000, '', 'sau', 51840000, ''],
    ],
    [C.BT]: [['HDB-2026-00081', '23/11/2026', '23/12/2026', 30780000, 'còn 4 ngày', 'toi', 30780000, '00000390']],
    [C.TG]: [['HDB-2026-00068', '15/10/2026', '14/12/2026', 12960000, 'quá hạn 5 ngày', 'qua', 12960000, '00000337']],
    [C.PL]: [['HDB-2026-00086', '19/12/2026', '02/01/2027', 9504000, '', 'sau', 9504000, '']],
  };

  window.B = { KT, KHO, BG, shell, tao, limit, lineName, unitCell, CTY, C, IT, L, sum, vat, DBH108, NO };
})();
