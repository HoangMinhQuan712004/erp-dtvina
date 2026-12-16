// Khung và dữ liệu dùng chung của mẫu Loại công ty. Thay thanh phân hệ theo loại; phần còn lại dùng ../kho/kho.js.
(function () {
  const { I } = K;
  // Phân hệ: biểu tượng, màu ô, việc bên trong.
  const MOD = {
    'Mua hàng': ['shopping-basket', 'b', 'Nhà cung cấp, hoá đơn mua, trả tiền, công nợ phải trả'],
    Kho: ['warehouse', 't', 'Nhập, xuất, chuyển kho, kiểm kê, tồn kho'],
    'Bán hàng': ['shopping-cart', 'o', 'Khách hàng, hoá đơn bán, thu tiền, công nợ phải thu'],
    'Kế toán': ['calculator', 'g', 'Sổ sách, thuế, báo cáo tài chính'],
    'Sản xuất': ['factory', 'a', 'Định mức, lệnh sản xuất, nguyên liệu, giá thành'],
    'Dự án': ['briefcase', 'v', 'Dự án, giao việc, ghi giờ'],
    'Công trình': ['hard-hat', 'a', 'Dự toán, vật tư, nghiệm thu'],
    'Sổ và thuế': ['notebook-text', 'g', 'Sổ doanh thu, số thuế phải nộp'],
    'Tài sản': ['landmark', 'v', 'Tài sản cố định, khấu hao'],
  };
  // Ngành: biểu tượng, ví dụ, chuỗi việc thật, phân hệ cần.
  const IND = {
    'Thương mại': ['store', 'Cửa hàng, đại lý, nhà phân phối, bán trên mạng',
      [['truck', 'Nhập hàng về'], ['warehouse', 'Cất vào kho'], ['shopping-cart', 'Bán cho khách'], ['package-check', 'Giao hàng'], ['banknote', 'Thu tiền']],
      ['Mua hàng', 'Kho', 'Bán hàng']],
    'Dịch vụ': ['handshake', 'Thiết kế, tư vấn, phần mềm, sửa chữa',
      [['file-text', 'Báo giá'], ['handshake', 'Chốt việc'], ['users', 'Giao người làm'], ['timer', 'Ghi giờ làm'], ['banknote', 'Thu tiền']],
      ['Bán hàng', 'Dự án']],
    'Sản xuất': ['factory', 'Xưởng may, cơ khí, nội thất, chế biến thực phẩm',
      [['clipboard-list', 'Nhận đơn'], ['calculator', 'Tính vật tư'], ['shopping-basket', 'Mua vật tư'], ['factory', 'Sản xuất'], ['package-check', 'Nhập kho']],
      ['Mua hàng', 'Kho', 'Sản xuất', 'Bán hàng']],
    'Xây dựng': ['hard-hat', 'Nhà thầu, thi công, hoàn thiện nội thất',
      [['pencil-ruler', 'Lập dự toán'], ['shopping-basket', 'Mua vật tư'], ['hammer', 'Thi công'], ['clipboard-check', 'Nghiệm thu'], ['banknote', 'Thu từng đợt']],
      ['Mua hàng', 'Kho', 'Bán hàng', 'Công trình']],
  };
  const tl = (name, s = '') => `<span class="tl tile ${MOD[name][1]} ${s}">${I(MOD[name][0], s ? 's14' : '')}</span>`;
  const use = (list, lead = 'App sẽ có') => `<div class="use"><span class="mut">${lead}</span>${list.map((m) => `<span class="u">${tl(m, 's')}${m}</span>`).join('')}</div>`;
  const sw = (on) => `<span class="sw ${on ? 'on' : ''}" role="switch" aria-checked="${!!on}"></span>`;
  const tick = (on) => `<span class="cbx ${on ? 'on' : ''}">${on ? I('check', 's14') : ''}</span>`;
  const seg = (list, on) => `<div><span class="seg">${list.map((t, i) => `<button class="${i === on ? 'on' : ''}" aria-pressed="${i === on}">${t}</button>`).join('')}</span></div>`;
  const ops = (list, on, c2) => `<div class="ops ${c2 ? 'c2' : ''}">${list.map(([t, s], i) => `<div class="op1 ${i === on ? 'on' : ''}"><span class="o"></span><span><b>${t}</b>${s ? `<span class="s">${s}</span>` : ''}</span></div>`).join('')}</div>`;
  const ck = (t) => `<div class="ck">${I('check', 's14')}<span>${t}</span></div>`;
  const fct = (a, b) => `<div class="fct"><span>${a}</span><span>${b}</span></div>`;

  // ---------- màn ba bước ----------
  function wizard({ at, body, foot }) {
    const names = ['Ngành nghề', 'Quy mô', 'Thông tin công ty'];
    const st = names.map((n, i) => `${i ? '<span class="ln"></span>' : ''}<span class="st ${i === at ? 'on' : i < at ? 'ok' : ''}"><span class="n">${i < at ? I('check', 's12') : i + 1}</span><span>${n}</span></span>`).join('');
    return `<div class="wz"><header class="wtop"><span class="wname">Thiết lập công ty</span><nav class="steps">${st}</nav><span class="av">MA</span></header><main class="wbody">${body}</main>${foot ? `<footer class="wfoot"><div class="in2">${foot}</div></footer>` : ''}</div>`;
  }

  // ---------- khung app, thanh trái theo loại ----------
  function shell({ mods, on = 'home', hover, menu = '', crumb, body, overlay = '', who = 'MA' }) {
    const ri = (m) => `<div class="ri ${m === on ? 'on' : ''} ${m === hover ? 'hv' : ''}">${I(MOD[m][0])}<span>${m}</span></div>`;
    const rail = `<nav class="rail"><div class="logo">${I('building-2')}</div><div class="ri">${I('search')}</div><div class="ri">${I('inbox')}</div><div class="ri ${on === 'home' ? 'on' : ''}">${I('house')}</div><hr>${mods.map(ri).join('')}<div style="flex:1"></div><div class="ri ${on === 'set' ? 'on' : ''}">${I('settings-2')}</div></nav>`;
    const top = `<header class="top"><button class="ib shs" aria-label="Điều hướng">${I('menu')}</button>${menu ? `<button class="ib desk-l">${I('panel-left')}</button>` : ''}<div class="crumb">${crumb.map((c, i) => (i ? `<span class="sep">${I('chevron-right', 's14')}</span>` : '') + `<span class="${i < crumb.length - 1 ? 'mutc' : ''}">${c}</span>`).join('')}</div><div class="sp"></div><button class="ib">${I('bell')}</button><button class="ib desk-l">${I('bot')}</button><div class="av">${who}</div></header>`;
    return `<div class="app">${rail}${menu}<div class="main">${top}<main class="page">${body}</main></div></div>${overlay}`;
  }
  const mmenu = (title, rows) => `<nav class="mmenu"><div class="mt">${title}</div>${rows.map((m) => (m === '-' ? '<hr>' : `<a class="mi ${m[2] === 'on' ? 'on' : ''}" ${m[2] === 'hv' ? 'style="background:var(--b)"' : ''}>${I(m[0])}${m[1]}${m[2] === 'hv' || m[3] ? `<span class="chev">${I('chevron-right', 's14')}</span>` : ''}</a>`)).join('')}</nav>`;
  // Điện thoại: tấm điều hướng thay cho thanh trái.
  const sheet = (mods) => `<div class="scrim shs"></div><nav class="sheet"><div class="sh">Điều hướng<button class="ib">${I('x')}</button></div><a>${`<span class="tl tile p">${I('house')}</span>`}Trang chủ</a><a>${`<span class="tl tile n">${I('inbox')}</span>`}Hộp thư</a><div class="sg">Phân hệ</div>${mods.map((m) => `<a>${tl(m)}${m}${I('chevron-right', 's14')}</a>`).join('')}<a><span class="tl tile n">${I('settings-2')}</span>Cài đặt hệ thống${I('chevron-right', 's14')}</a></nav>`;
  const flyout = (mod, top, cols) => `<div class="fly" style="top:${top}px"><div class="fh">${tl(mod, 's')}${mod}</div><div class="cols">${cols.map(([t, rows]) => `<div class="col"><div class="ct2">${t}</div>${rows.map((r) => `<a>${r}</a>`).join('')}</div>`).join('')}</div></div>`;

  window.L = { I, MOD, IND, tl, use, sw, tick, seg, ops, ck, fct, wizard, shell, mmenu, sheet, flyout, page: K.page };
})();
