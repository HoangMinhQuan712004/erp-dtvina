// Mảnh dùng chung cho các mẫu K5–K7. Dựa trên kho.js (K): ngăn bản ghi, ô quét, cột thuộc tính, hộp chi tiết dòng.
(function () {
  const { I, chip, money, qty, rhead, tabs } = K;

  // Nền danh sách sau ngăn (trang danh sách mờ phía sau ngăn bản ghi).
  const listBg = (title, icon, tile) =>
    `<div class="ph"><div class="tile ${tile}">${I(icon)}</div><h1>${title}</h1></div><div class="tools"><div class="search">${I('search', 's14')}Tìm</div></div>`;

  // Một ngăn bản ghi: đầu, dòng mục đích, dòng sự kiện hoặc dải ô, tab, thân hai cột, thanh chân.
  function drawer({ head, purpose = '', facts = '', band = '', above = '', tabsList, tabOn, left, props = '', bar = '' }) {
    // Khổ hẹp ẩn khối tổng ở cột phải: tự đưa dòng tổng lên trên tab (như phieu-kho.html).
    if (!above && props.includes('class="summary"')) above = (props.match(/<div class="pr big">[\s\S]*?<\/span><\/div>/g) || []).join('');
    const body = props
      ? `<div class="rbody"><div class="left">${left}</div><aside class="props">${props}</aside></div>`
      : `<div class="rbody" style="grid-template-columns:minmax(0,1fr)"><div class="left">${left}</div></div>`;
    return `<div class="scrim"></div><section class="drawer"><div class="rscroll">${rhead(head)}${purpose ? `<div class="purpose">${purpose}</div>` : ''}${
      facts ? `<div class="facts">${facts}</div>` : ''}${band ? `<div class="band">${band}</div>` : ''}${above ? `<div class="above-sum">${above}</div>` : ''}
      ${tabs(tabsList, tabOn)}${body}</div>${bar}</section>`;
  }
  const fact = (k, v) => `<span class="f"><span>${k}</span><b>${v}</b></span>`;
  const field = (label, ctl, { req, hint, wide } = {}) =>
    `<div class="fl ${wide ? 'wide' : ''}"><label>${label}${req ? ' <span class="st">*</span>' : ''}</label>${ctl}${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
  const pg = (title, rows) => `<div class="pg">${title ? `<div class="gt">${title}</div>` : ''}${rows}</div>`;
  const pr = (k, v, cls = '') => `<div class="pr ${cls}"><span>${k}</span>${typeof v === 'string' && v.startsWith('<') ? v : `<span>${v}</span>`}</div>`;
  const sw = (on, lock) => `<span class="swv">${lock ? I('lock', 's14') : ''}<span class="sw ${on ? 'on' : ''}"></span></span>`;
  const bar = (left, right) => `<footer class="rbar"><span class="mut cnt">${left}</span><span class="sp"></span>${right}</footer>`;
  const saveBar = (what) => bar(what, `<button class="btn gh">Bỏ thay đổi <span class="kbd">Esc</span></button><button class="btn pri">Lưu <span class="kbd">Ctrl S</span></button>`);
  const draftBar = (what) => bar(what, `<button class="btn gh">Bỏ thay đổi <span class="kbd">Esc</span></button><button class="btn pri">Lưu nháp <span class="kbd">Ctrl S</span></button>`);

  // Ô quét mã ở đầu bảng dòng. state: '' | 'focus' | 'err'.
  function scan({ value = '', state = '', wh = '', camera = false, hint = 'Enter' } = {}) {
    return `<div class="scan"><div class="sbox ${state}">${I('scan-barcode', 's14')}<span class="v">${value || '<span class="mut">Quét hoặc gõ mã vạch, số sê-ri, số lô</span>'}</span>${
      camera ? '' : `<span class="k">${hint}</span>`}</div>${camera ? `<button class="ib bd" aria-label="Quét bằng máy ảnh">${I('camera')}</button>` : ''}${
      wh ? `<span class="wh">${I('map-pin-house', 's14')}Kho quét <b>${wh}</b></span>` : ''}</div>`;
  }
  const scanOk = (t) => `<div class="scanmsg ok">${I('circle-check', 's14')}<span>${t}</span></div>`;
  const scanBad = (t) => `<div class="scanmsg bad">${I('circle-alert', 's14')}<span>${t}</span></div>`;

  // Hộp chi tiết dòng (line-details.md: popup 40rem, tấm đáy dưới 640px).
  function linePopup({ pos, title, sub = '', body, foot = '', width = '40rem' }) {
    return `<div class="scrim2"></div><div class="dlg" role="dialog" aria-label="Chi tiết dòng" style="width:min(${width},calc(100vw - 32px))">
      <div class="dh"><div style="flex:1;min-width:0"><div class="t12 mut">${pos}</div><div class="t16 b6">${title}</div>${sub ? `<div class="t12 mut">${sub}</div>` : ''}</div>
        <button class="ib bd">${I('arrow-up', 's14')}</button><button class="ib bd">${I('arrow-down', 's14')}</button><button class="ib">${I('x')}</button></div>
      <div class="db">${body}</div><div class="df">${foot}<span class="sp"></span><button class="btn pri">Xong <span class="kbd">Enter</span></button></div></div>`;
  }
  // Hộp thoại thường.
  function dialog({ eyebrow = '', title, body, foot, width = '40rem', role = 'dialog' }) {
    return `<div class="scrim2"></div><div class="dlg" role="${role}" aria-label="${title}" style="width:min(${width},calc(100vw - 32px))">
      <div class="dh"><div style="flex:1;min-width:0">${eyebrow ? `<div class="t12 mut">${eyebrow}</div>` : ''}<div class="t16 b6">${title}</div></div><button class="ib">${I('x')}</button></div>
      <div class="db">${body}</div><div class="df"><span class="sp"></span>${foot}</div></div>`;
  }
  const tick = (on) => `<span class="tick ${on ? 'on' : ''}">${on ? I('check', 's12') : ''}</span>`;
  // Màu ngày còn lại của lô: hết hạn đỏ (lỗi), dưới 30 ngày hổ phách, còn lại chữ thường.
  const daysLeft = (d) => (d < 0 ? `<span class="days red">Hết hạn ${-d} ngày</span>` : d <= 30 ? `<span class="days amb">Còn ${d} ngày</span>` : `<span class="days mut">Còn ${d} ngày</span>`);

  window.K57 = { listBg, drawer, fact, field, pg, pr, sw, bar, saveBar, draftBar, scan, scanOk, scanBad, linePopup, dialog, tick, daysLeft, chip, money, qty, I };
})();
