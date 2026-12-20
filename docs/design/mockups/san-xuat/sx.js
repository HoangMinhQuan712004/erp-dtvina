// Khung chung và BỘ DỮ LIỆU GIẢ của mẫu Sản xuất. Dùng lại ../kho/kho.js (K) và ../mua-hang/mua.js (M); chỉ thay thanh phân hệ,
// trình đơn và dữ liệu. Tham số thêm: &kt=1 bật Kế toán (mặc định tắt), &tt=133 công ty theo TT133 (mặc định TT99).
// Hôm nay là thứ Bảy 19/12/2026. Công ty TNHH In bao bì Phương Nam: in hộp giấy, tờ rơi. Ba kho: Kho nguyên liệu, Kho xưởng in
// (kho xưởng, cùng TK 152), Kho thành phẩm. Người: Phạm Quốc Huy (quản đốc), Lê Văn Tài (thợ máy in và cán màng),
// Nguyễn Thị Hoa (tổ dán hộp), Đỗ Minh Thư (thủ kho), Ngô Thanh Bình (kế toán giá thành).
(function () {
  const { I, money, qty, chip } = K;
  const KT = K.q.get('kt') === '1';
  const TT133 = K.q.get('tt') === '133';

  const MENU = [
    ['lenh', 'factory', 'Lệnh sản xuất'],
    ['cong-doan', 'clipboard-pen-line', 'Phiếu công đoạn'],
    ['xuat', 'arrow-up-from-line', 'Xuất nguyên liệu'],
    ['nhap-tp', 'arrow-down-to-line', 'Nhập thành phẩm'],
    ['bom', 'list-ordered', 'Định mức (BOM)'],
    KT && ['gia-thanh', 'calculator', 'Giá thành kỳ'],
    '-',
    ['mat-hang', 'package', 'Mặt hàng', true],
    ['bao-cao', 'chart-column', 'Báo cáo', true],
    ['thiet-lap', 'settings-2', 'Thiết lập', true],
  ].filter(Boolean);
  const rails = () =>
    [KT && ['calculator', 'Kế toán'], ['shopping-basket', 'Mua hàng'], ['shopping-cart', 'Bán hàng'], ['warehouse', 'Kho'], ['factory', 'Sản xuất'], KT && ['landmark', 'Tài sản']].filter(Boolean);

  function shell({ active, crumb, body, overlay = '', who = 'QH', cls = '' }) {
    const rail = `<nav class="rail"><div class="logo">S</div><div class="ri">${I('search')}</div><div class="ri dot">${I('inbox')}</div><div class="ri">${I('house')}</div><hr>
      ${rails().map(([ic, t]) => `<div class="ri ${t === 'Sản xuất' ? 'on' : ''}">${I(ic)}<span>${t}</span></div>`).join('')}<div style="flex:1"></div><div class="ri">${I('settings-2')}</div></nav>`;
    const menu = `<nav class="mmenu"><div class="mt">Sản xuất</div>${MENU.map((m) => (m === '-' ? '<hr>' : `<a class="mi ${m[0] === active ? 'on' : ''}">${I(m[1])}${m[2]}${m[3] ? `<span class="chev">${I('chevron-right', 's14')}</span>` : ''}</a>`)).join('')}</nav>`;
    const top = `<header class="top"><button class="ib">${I('panel-left')}</button><div class="crumb">${crumb.map((c, i) => (i ? `<span class="sep">${I('chevron-right', 's14')}</span>` : '') + `<span class="${i < crumb.length - 1 ? 'mutc' : ''}">${c}</span>`).join('')}</div><div class="sp"></div><button class="ib">${I('bell')}</button><button class="ib">${I('bot')}</button><div class="av">${who}</div></header>`;
    return `<div class="app ${cls}">${rail}${menu}<div class="main">${top}<main class="page">${body}</main></div></div>${overlay}`;
  }

  // số có phần lẻ kiểu Việt: 7,5 ; 12,24
  const n = (v, d = 2) => qty(Math.round(v * 10 ** d) / 10 ** d);
  const sum = (rows, f) => rows.reduce((a, r) => a + f(r), 0);
  const pct = (a, b) => (b ? Math.min(100, (a / b) * 100) : 0);
  const hm = (mins) => (mins < 60 ? `${mins} phút` : `${Math.floor(mins / 60)} giờ${mins % 60 ? ` ${mins % 60} phút` : ''}`);

  // ---------- kho, mặt hàng ----------
  const WH = { NL: 'Kho nguyên liệu', XU: 'Kho xưởng in', TP: 'Kho thành phẩm' };
  // n tên, u ĐVT kho, g giá bình quân một ĐVT kho, alt ĐVT quy đổi [tên, hệ số]
  const IT = {
    hqt: { n: 'Hộp quà Tết 25x18x8 cm', u: 'cái', code: 'TP-HQT25' },
    hbp: { n: 'Hộp bánh pía 12x12x5 cm', u: 'cái', code: 'TP-HBP12' },
    tr: { n: 'Tờ rơi A5 in 4 màu', u: 'tờ', code: 'TP-TRA5' },
    giay: { n: 'Giấy ivory 350 gsm 79x109 cm', u: 'tờ', g: 6800 },
    muc: { n: 'Mực in offset 4 màu', u: 'kg', g: 285000, alt: ['thùng', 20] },
    mang: { n: 'Màng BOPP bóng cán nhiệt', u: 'kg', g: 62000 },
    keo: { n: 'Keo dán hộp gốc nước', u: 'kg', g: 48000 },
    couche: { n: 'Giấy couché 150 gsm 65x86 cm', u: 'tờ', g: 1250 },
  };

  // ---------- công đoạn, trạm (danh mục) ----------
  const OPS = {
    in: { n: 'In offset', ws: 'Máy in Heidelberg 4 màu', rate: 450000 },
    can: { n: 'Cán màng', ws: 'Máy cán màng nhiệt', rate: 180000 },
    be: { n: 'Bế', ws: 'Máy bế hộp', rate: 220000 },
    dan: { n: 'Dán hộp', ws: 'Máy dán hộp', rate: 150000 },
  };

  // BOM DM-2026-00012: Hộp quà Tết, tính cho 1.000 cái, hao hụt thành phẩm 2 %.
  const BOM12 = {
    code: 'DM-2026-00012', item: 'hqt', q: 1000, loss: 2,
    rm: [
      { k: 'giay', q: 260, op: 'in' },
      { k: 'muc', q: 2.4, op: 'in' },
      { k: 'mang', q: 1.5, op: 'can' },
      { k: 'keo', q: 0.8, op: 'dan' },
    ],
    ops: [
      { k: 'in', min: 60 },
      { k: 'can', min: 40 },
      { k: 'be', min: 50 },
      { k: 'dan', min: 75 },
    ],
  };

  // ---------- Lệnh LSX-2026-00045: 5.000 hộp quà Tết. Bắt đầu 14/12, hoàn thành 18/12. ----------
  // Cần = BOM x 5; đã xuất (XNL-61 ngày 14/12 và Xuất thêm XNL-62 ngày 15/12 8 kg mực); đã dùng (NTP-38 + NTP-40); đã trả (XNL-66 hôm nay)
  const L45 = {
    code: 'LSX-2026-00045', item: 'hqt', q: 5000, done: 4880, loss: 120, bom: 'DM-2026-00012',
    start: '14/12/2026', end: '18/12/2026', plannedEnd: '18/12/2026',
    rm: [
      { k: 'giay', can: 1300, xuat: 1320, dung: 1300, tra: 0, op: 'in' },
      { k: 'muc', can: 12, xuat: 20, dung: 12, tra: 0, op: 'in' },
      { k: 'mang', can: 7.5, xuat: 7.5, dung: 7.5, tra: 0, op: 'can' },
      { k: 'keo', can: 4, xuat: 4, dung: 3.6, tra: 0, op: 'dan' },
    ],
    // phiếu công đoạn: số, công đoạn, đạt, hỏng, phút thực, phút kế hoạch
    ops: [
      { cd: 'CD-2026-00171', k: 'in', dat: 4960, hong: 40, min: 310, plan: 300, st: 'xong' },
      { cd: 'CD-2026-00172', k: 'can', dat: 4940, hong: 20, min: 205, plan: 200, st: 'xong' },
      { cd: 'CD-2026-00173', k: 'be', dat: 4910, hong: 30, min: 260, plan: 250, st: 'xong' },
      { cd: 'CD-2026-00174', k: 'dan', dat: 4880, hong: 30, min: 400, plan: 375, st: 'xong' },
    ],
  };
  // chi phí chế biến thực tế = phút x giá giờ / 60
  const opCost = (o) => Math.round((o.min * OPS[o.k].rate) / 60);
  const planCost = (o) => Math.round((o.plan * OPS[o.k].rate) / 60);

  // Lệnh LSX-2026-00047: 3.000 hộp bánh pía, đang ở công đoạn Dán, đã nhập 1.800 (NTP-39 ngày 18/12). Dự kiến xong 18/12: trễ 1 ngày.
  const L47 = {
    code: 'LSX-2026-00047', item: 'hbp', q: 3000, done: 1800, loss: 0, bom: 'DM-2026-00014', start: '15/12/2026', plannedEnd: '18/12/2026',
    rm: [
      { k: 'giay', can: 600, xuat: 600, dung: 360, tra: 0, op: 'in' },
      { k: 'muc', can: 4.2, xuat: 4.2, dung: 2.52, tra: 0, op: 'in' },
      { k: 'mang', can: 3, xuat: 3, dung: 1.8, tra: 0, op: 'can' },
      { k: 'keo', can: 1.5, xuat: 1.5, dung: 0.9, tra: 0, op: 'dan' },
    ],
    ops: [
      { cd: 'CD-2026-00179', k: 'in', dat: 2980, hong: 20, min: 125, plan: 120, st: 'xong' },
      { cd: 'CD-2026-00180', k: 'can', dat: 2970, hong: 10, min: 80, plan: 80, st: 'xong' },
      { cd: 'CD-2026-00181', k: 'be', dat: 2950, hong: 20, min: 104, plan: 100, st: 'xong' },
      { cd: 'CD-2026-00182', k: 'dan', dat: 1800, hong: 0, min: 135, plan: 225, st: 'dang' },
    ],
  };

  // Danh sách lệnh: số, mặt hàng, cần, đã nhập, trạng thái, bắt đầu, dự kiến xong, câu cần làm, có công đoạn
  const ST = { nhap: ['draft', 'Nháp'], chua: ['appr', 'Chưa bắt đầu'], dang: ['transit', 'Đang làm'], xong: ['ok', 'Hoàn thành'], dong: ['closed', 'Đã đóng'], huy: ['cancel', 'Đã huỷ'] };
  const LENH = [
    ['LSX-2026-00050', 'hqt', 2000, 0, 'nhap', '', '28/12/2026', '', 1],
    ['LSX-2026-00049', 'hbp', 2000, 0, 'chua', '21/12/2026', '24/12/2026', 'Thiếu 20 tờ giấy ivory để xuất', 1, 'red'],
    ['LSX-2026-00048', 'hqt', 3000, 0, 'dang', '19/12/2026', '23/12/2026', 'Đang in, công đoạn 1 trên 4', 1],
    ['LSX-2026-00047', 'hbp', 3000, 1800, 'dang', '15/12/2026', '18/12/2026', 'Trễ 1 ngày, đang dán hộp', 1, 'red'],
    ['LSX-2026-00046', 'tr', 20000, 12000, 'dang', '16/12/2026', '21/12/2026', '', 0],
    ['LSX-2026-00045', 'hqt', 5000, 4880, 'xong', '14/12/2026', '18/12/2026', 'Còn thừa 8 kg mực, 20 tờ giấy, 0,4 kg keo chưa trả', 1, 'amb'],
    ['LSX-2026-00041', 'hqt', 500, 420, 'dong', '08/12/2026', '10/12/2026', '', 1],
  ];

  // ---------- phần chung của màn ----------
  const people = (made, extra = []) => M.pg('Người', M.pr('Người lập', made), ...extra.map(([k, v]) => M.pr(k, v)), M.pr('Được giao', '<span class="dash">Giao cho…</span>'));
  const lenhChip = (code) => `<a class="link">${code}</a>`;
  // ba thay đổi gần nhất (Tổng quan), dẫn sang tab Nhật ký
  const recent = (list) => `<div class="shead">Thay đổi gần nhất<span class="sp"></span><a class="link t13">Xem cả Nhật ký</a></div><div class="log">${list.map(([av, tx, tm]) => `<div class="ev"><div class="av">${av}</div><div class="tx">${tx}</div><div class="tm">${tm}</div></div>`).join('')}</div>`;

  window.SX = { KT, TT133, shell, n, sum, pct, hm, WH, IT, OPS, BOM12, L45, L47, LENH, ST, opCost, planCost, people, lenhChip, recent };
})();
