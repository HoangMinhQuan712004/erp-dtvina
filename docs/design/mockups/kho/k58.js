// Mảnh dùng chung của ba mẫu K58 (giữ hàng, soạn hàng, đóng gói). Dựa trên kho.js (K) và k57.js (K57).
// Dữ liệu giả xuyên suốt: hôm nay 21/12/2026; khách "Điện nước Tư Lành", đơn DBH-2026-00108, kho Thủ Đức và Dĩ An (như mẫu Bán hàng).
(function () {
  const { I, chip, qty, money } = K;
  const { drawer, fact, field, pg, pr, scan, scanOk, scanBad, bar, saveBar, draftBar, linePopup, dialog, tick } = K57;

  const KH = 'Điện nước Tư Lành';
  const DON = 'DBH-2026-00108';
  const WH1 = 'Kho Thủ Đức';
  const WH2 = 'Kho Dĩ An';
  const SER = ['QT56-2411-0871', 'QT56-2411-0872', 'QT56-2411-0874', 'QT56-2411-0879'];

  // Bốn dòng của đơn. sl là số đặt (đơn vị của dòng); giu là đã giữ; ton là tồn có thể giữ ở kho của dòng.
  const L = [
    { k: 'cap', n: 'Dây điện đôi 2x2,5 mm²', u: 'cuộn', sl: 20, kho: WH1, giu: 20, ton: 55 },
    { k: 'led', n: 'Đèn LED panel 600x600', u: 'cái', sl: 60, kho: WH1, giu: 40, ton: 40 },
    { k: 'keo', n: 'Keo silicon trung tính', u: 'thùng', sl: 10, kho: WH1, giu: 10, ton: 34, lo: 'K2611-03', han: '30/11/2027' },
    { k: 'quat', n: 'Quạt trần 5 cánh 56 inch', u: 'cái', sl: 6, kho: WH2, giu: 4, ton: 4, se: SER },
  ];

  // Biểu tượng khớp tay nắm kéo rộng cột. h: [chữ, lớp]
  const th = (h) => `<th class="${h[1] || ''}">${h[0]}<i class="gp"></i></th>`;
  /** Bảng dòng: # đầu, ô thiết lập cột cuối, tay nắm kéo ở mỗi tiêu đề, kẻ dọc do .tbl đã vẽ. */
  function tbl({ heads, rows, foot = '', add = '', cls = '' }) {
    return `<div class="tw desk ${cls}"><table class="tbl"><thead><tr><th class="no">#</th>${heads.map(th).join('')}<th class="bin">${I('settings-2', 's14')}</th></tr></thead>
      <tbody>${rows.join('')}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ''}</table>${add ? `<div class="addrow">${add}</div>` : ''}</div>`;
  }
  const row = (i, cells, cls = '') => `<tr class="${cls}"><td class="no">${i}</td>${cells.join('')}<td class="bin"></td></tr>`;
  const td = (v, c = '') => `<td class="${c}">${v}</td>`;
  const inp = (v, o = {}) => `<div class="in r ${o.err ? 'err' : ''} ${o.focus ? 'focus' : ''}">${v}</div>`;

  // "Đã giữ 40 trên 60 cái, còn thiếu 20" kèm thanh tiến độ (số thật, không chữ suông).
  function hold(done, total, u, { bad = false } = {}) {
    const miss = total - done;
    const cls = done >= total ? '' : 'part';
    return `<div class="hold"><div class="t">Đã giữ <b>${qty(done)}</b> trên ${qty(total)} ${u}${miss > 0 ? `, <span class="lack">còn thiếu ${qty(miss)}</span>` : ''}</div>
      <div class="bar ${cls}"><i style="width:${Math.min(100, (done / total) * 100)}%"></i></div></div>`;
  }
  const holdPhone = (done, total, u) => {
    const miss = total - done;
    return `Đã giữ <b>${qty(done)}</b> trên ${qty(total)} ${u}${miss > 0 ? `, <span class="lack amb b5">còn thiếu ${qty(miss)}</span>` : ''}`;
  };
  const sn = (list, lim = 99) => `<div class="chips">${list.slice(0, lim).map((s) => `<span class="gchip mono">${s}</span>`).join('')}${list.length > lim ? `<span class="gchip">và ${list.length - lim} số nữa</span>` : ''}</div>`;
  const wh = (t) => `<span class="gchip">${I('map-pin-house', 's12')}${t}</span>`;

  // Chân dải tab và nút dùng chung của ngăn
  const btn = (cls, ic, t, k = '') => `<button class="btn ${cls}">${ic ? I(ic, 's14') : ''}${t}${k ? ` <span class="kbd">${k}</span>` : ''}</button>`;
  const more = `<button class="ib bd">${I('ellipsis')}</button>`;

  // Vỏ trang: thêm ba mục K58 vào trình đơn Kho (kho.js giữ danh sách cố định nên chèn sau khi dựng).
  function shell58({ active, crumb, body, overlay = '' }) {
    let h = K.shell({ active: '', crumb, body, overlay });
    const items = [['giu-hang', 'lock', 'Giữ hàng'], ['soan-hang', 'list-checks', 'Soạn hàng'], ['dong-goi', 'package-check', 'Đóng gói']];
    const add = items.map(([k, ic, t]) => `<a class="mi ${k === active ? 'on' : ''}">${I(ic)}${t}</a>`).join('');
    const at = h.indexOf('Cuối kỳ kho</a>');
    if (at > 0) {
      const start = h.lastIndexOf('<a class="mi', at);
      h = h.slice(0, start) + add + h.slice(start);
    }
    if (active === 'phieu-kho' || active === 'mat-hang') h = h.replace('<a class="mi ">' + I('arrow-left-right') + 'Phiếu kho', '<a class="mi on">' + I('arrow-left-right') + 'Phiếu kho');
    return h;
  }

  // Nền danh sách sau ngăn
  const listBg = (title, icon, tile) =>
    `<div class="ph"><div class="tile ${tile}">${I(icon)}</div><h1>${title}</h1></div><div class="tools"><div class="search">${I('search', 's14')}Tìm</div></div>`;

  // Khung camera của ScanCamera: khung ngắm giữa hình, vạch quét, tiếng "ting" khi nhận mã.
  function cam({ hit = false, cap = 'Đưa mã vạch vào khung ngắm', note = '' } = {}) {
    return `<div class="cam ${hit ? 'hit' : ''}"><div class="bars"></div><div class="tools"><button class="ib" aria-label="Đèn pin">${I('sparkles', 's14')}</button><button class="ib" aria-label="Đổi camera">${I('refresh-cw', 's14')}</button></div>
      <div class="aim"><i></i><i></i><i></i><i></i></div><div class="cap">${cap}</div></div>${note ? `<div class="ting">${I('bell', 's14')}${note}</div>` : ''}`;
  }

  // Ngăn bản ghi hai cột dùng cho đơn bán, danh sách soạn, phiếu giao, phiếu đóng gói, phiếu giữ.
  const rec = (o) => drawer(o);

  window.K58 = { KH, DON, WH1, WH2, SER, L, tbl, row, td, inp, hold, holdPhone, sn, wh, btn, more, shell58, listBg, cam, rec,
    I, chip, qty, money, drawer, fact, field, pg, pr, scan, scanOk, scanBad, bar, saveBar, draftBar, linePopup, dialog, tick, shell: K.shell, page: K.page, tabs: K.tabs };
})();
