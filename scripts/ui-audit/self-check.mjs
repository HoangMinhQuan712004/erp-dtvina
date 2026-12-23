#!/usr/bin/env node
// Checks the audit machine itself: it must catch every known defect on tests/playwright/ui-audit/fixture-bad.html and report
// nothing on fixture-clean.html; the short frame (short-form.md) has its own pair, fixture-short-bad.html and
// fixture-short-clean.html. Run: flock /tmp/erp2-heavy.lock node scripts/ui-audit/self-check.mjs   (exit code 1 on a miss)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

import { measure } from './measure.mjs';
import { scrollCheck } from './scroll.ts';
import { gearCheck } from './columns.ts';
import { shortFormCheck, shortStats, unequalColumns } from './shortform.ts';

const dir = path.resolve(
  import.meta.dirname,
  '../../tests/playwright/ui-audit',
);
const ctx = {
  kind: 'record',
  mode: 'edit',
  tab: 'chính',
  width: 1280,
  touch: true,
  theme: 'light',
  paneRem: 0,
};

// [check id, a piece of the message that names the defect, what it is]
const EXPECT = [
  ['verticalCut', 'cắt chữ theo chiều dọc', 'địa chỉ bị cắt dưới tên khách'],
  ['rowAlign', 'so với giữa chiều cao', 'ô nằm sát đỉnh hàng cao'],
  ['emptyTable', 'số 0', 'bảng trống chỉ có tiêu đề 0'],
  ['inputSurface', 'nền khác', 'một ô nhập nền xám cạnh ô trắng'],
  ['inputSurface', 'ổ khoá', 'ô khoá không có ổ khoá'],
  ['cellPadding', 'sát đường kẻ cột: cách mép', 'chữ sát đường kẻ cột'],
  ['cellPadding', 'lệch ô tick ở các dòng', 'ô tick tiêu đề lệch hàng'],
  ['cellPadding', 'Ô tick sát', 'ô tick sát đường kẻ cột'],
  ['cellPadding', 'Tiêu đề cột bị cắt', 'tiêu đề cột kết thúc bằng …'],
  ['tabStrip', 'khuất bên phải', 'tab khuất không có lớp mờ phải'],
  ['tabStrip', 'bị cắt nửa', 'tab bị cắt nửa không có lớp mờ'],
  ['tabStrip', 'đang chọn không nằm trọn', 'tab đang chọn ngoài khung nhìn'],
  ['narrowHead', 'lệch đỉnh', 'chip lệch đỉnh với mã'],
  [
    'narrowHead',
    'vẫn nằm ngoài menu',
    'nút ‹ › không vào menu khi đầu trang không vừa',
  ],
  ['narrowHead', 'thành lưới nhãn trên giá trị', 'dòng dữ kiện thành lưới'],
  ['fontSizes', 'Cỡ chữ 10px', 'chữ 10px ngoài số đếm chuông'],
  ['inputSurface', 'mờ như placeholder', 'ô có giá trị chữ mờ như placeholder'],
  ['clip', 'không có tooltip', 'tên cắt bằng … nhưng không có tooltip'],
  ['clip', 'cắt cụt không có', 'chữ cắt cụt không có …'],
  [
    'clip',
    'Số tiền, mã chứng từ hoặc ngày bị cắt',
    'số tiền bị cắt dù có CutText',
  ],
  ['clip', 'cột tên của bảng', 'tên trong cột tên bị cắt dù có CutText'],
  ['clip', 'tự cắt', 'chữ có "…" do mã cắt'],
  ['cellOverflow', 'lấn ra ngoài ô', 'nút lấn sang cột bên'],
  ['nameColumn', 'Cột tên rộng', 'cột tên dưới 13rem'],
  ['inputHeights', 'lệch nhau', 'ô nhập lệch chiều cao'],
  ['folds', 'Thẻ gập', 'thẻ gập ở thân'],
  [
    'requiredInFold',
    'bắt buộc nằm trong thẻ gập',
    'trường bắt buộc trong thẻ gập',
  ],
  [
    'filesAndComments',
    'Khối "Tệp đính kèm" đã bỏ',
    'khối Tệp đính kèm còn sót',
  ],
  ['filesAndComments', 'Tab "Tệp đính kèm 2" đã bỏ', 'tab Tệp đính kèm còn sót'],
  ['filesAndComments', 'Bình luận', 'khối bình luận ngoài tab'],
  ['filesAndComments', 'Được giao', 'Được giao ở thân'],
  ['filesAndComments', 'Thiếu tab "Bình luận"', 'thiếu tab Bình luận'],
  ['filesAndComments', 'không nói số đếm', 'tab không có số đếm'],
  ['printedTwice', '1.234.567', 'số in hai lần'],
  ['headAndDuplicates', 'Hai chip', 'hai chip cho một chiều trả tiền'],
  ['headAndDuplicates', 'Chưa lưu', 'chip Chưa lưu trùng thanh dưới'],
  ['headAndDuplicates', 'Nút "Lưu"', 'nút Lưu trùng thanh dưới'],
  ['headAndDuplicates', 'Thẻ (card)', 'thẻ trong cột thuộc tính'],
  ['editRows', 'chữ phụ dưới ô nhập', 'dòng soạn có chữ phụ'],
  ['keepList', 'thiếu nút cấu hình cột', 'bảng thiếu nút cấu hình'],
  ['keepList', 'thiếu tay nắm kéo cột', 'bảng thiếu tay nắm kéo cột'],
  ['keepList', 'Thanh cuộn ngang', 'thanh cuộn ngang thừa'],
  ['icons', '⚙', 'ký tự ⚙ thay biểu tượng'],
  ['icons', 'không phải lucide', 'svg không phải lucide'],
  ['fontSizes', '17px', 'cỡ chữ ngoài thang'],
  ['controlHeights', 'cao 40px', 'nút cao 40px (phải 44 khi chạm)'],
  ['drawerPadding', 'Lề trong', 'ngăn có lề trong 20px'],
  ['colours', 'không có trong token', 'màu ngoài token'],
  ['rightAlignedParagraph', 'căn phải', 'đoạn nhiều dòng căn phải'],
  ['touchTargets', 'Vùng chạm', 'vùng chạm dưới 44px'],
  ['rowSizes', 'Hàng', 'hàng bảng không đúng cỡ'],
  ['bandHeight', 'tối đa hai hàng', 'dải trên tab có ba hàng ô'],
  ['bandHeight', 'phải một dòng 32px', 'ô chữ tự do cao khi trống'],
  ['isoDateTime', 'Ngày giờ in nguyên dạng lưu', 'ngày giờ ISO hiện trên màn'],
  [
    'blankTabBody',
    'Tab đang chọn trống',
    'tab đang chọn không có gì và không có câu trống',
  ],
  ['chipInBody', 'nằm trong thân', 'chip trạng thái trong vùng thân'],
  ['leftMargin', 'cùng một lề trái', 'dòng dữ kiện lệch lề dải tab'],
];
let failed = 0;
const fail = (message) => {
  failed += 1;
  console.log(`  THIẾU: ${message}`);
};

const browser = await chromium.launch({
  ignoreDefaultArgs: ['--hide-scrollbars'],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    hasTouch: true,
  });

  await page.goto(pathToFileURL(path.join(dir, 'fixture-bad.html')).href);
  await page.waitForTimeout(300);
  const bad = await measure(page, ctx);
  const errors = bad.filter(([, , e]) => e);
  for (const [id, , e] of errors) fail(`phép đo ${id} lỗi khi chạy: ${e}`);
  const all = bad.flatMap(([id, findings]) =>
    findings.map((f) => ({ ...f, id })),
  );
  // The wheel trap and the leak need the real mouse.
  const scrolled = await scrollCheck(page);
  for (const f of scrolled) all.push({ ...f, id: 'scroll' });
  EXPECT.push([
    'scroll',
    'không cuộn được',
    'con lăn kẹt ở khung chi tiết dòng',
  ]);
  for (const f of await gearCheck(page)) all.push({ ...f, id: 'columns' });
  EXPECT.push([
    'columns',
    'chồng lên chữ của tiêu đề',
    'nút cấu hình cột đè lên chữ tiêu đề',
  ]);
  EXPECT.push([
    'columns',
    'ra ngoài khung bảng',
    'nút cấu hình trôi khỏi khung khi cuộn ngang',
  ]);
  console.log(`fixture-bad: ${all.length} lỗi được báo`);
  for (const [id, piece, what] of EXPECT) {
    const hit = all.some((f) => f.id === id && f.msg.includes(piece));
    console.log(`  ${hit ? 'bắt được' : 'KHÔNG BẮT'}: ${what} (${id})`);
    if (!hit) failed += 1;
  }

  await page.goto(pathToFileURL(path.join(dir, 'fixture-clean.html')).href);
  await page.waitForTimeout(300);
  const clean = await measure(page, ctx);
  const noise = clean.flatMap(([id, findings, e]) => [
    ...(e ? [{ id, msg: `lỗi chạy: ${e}`, selector: '-' }] : []),
    ...findings.filter(() => id !== 'names').map((f) => ({ ...f, id })),
  ]);
  for (const f of await scrollCheck(page)) noise.push({ ...f, id: 'scroll' });
  for (const f of await gearCheck(page)) noise.push({ ...f, id: 'columns' });
  console.log(`fixture-clean: ${noise.length} lỗi được báo (phải là 0)`);
  for (const f of noise) {
    console.log(`  BÁO NHẦM: [${f.id}] ${f.msg} @ ${f.selector}`);
    failed += 1;
  }
  // The checks of the defects that came back again and again (checks/repeat.ts, cardFacts): one fixture with each defect, one right.
  const REPEAT = [
    ['placeholderCut', 'Chữ gợi ý', 'chữ gợi ý "Chọn đơn vị tính…" bị cắt trong ô chọn'],
    ['paneOverflow', 'vượt mép phải', 'phần tử vượt mép phải của ngăn bản ghi'],
    ['numberColour', 'khác màu chữ thường', 'số có màu xanh'],
    ['numberText', 'Ô số chứa chữ', 'ô số chứa chữ "Không có"'],
    ['switchGap', 'chỉ chiếm', 'nhóm công tắc có hàng chỉ chiếm một phần tư'],
    ['cardFacts', 'không có giá trị', 'thẻ có nhãn không có giá trị'],
    ['cardFacts', 'nằm dưới nhãn', 'thẻ có giá trị nằm dưới nhãn'],
    ['cardFacts', 'cách tên chỉ', 'số chính của thẻ dính sát tên'],
    ['cardFacts', 'bị xuống dòng', 'số chính của thẻ bị xuống dòng'],
  ];
  await page.goto(pathToFileURL(path.join(dir, 'fixture-repeat-bad.html')).href);
  await page.waitForTimeout(300);
  const repeatBad = await measure(page, ctx);
  for (const [id, , e] of repeatBad.filter(([, , err]) => err))
    fail(`phép đo ${id} lỗi khi chạy: ${e}`);
  const repeatAll = repeatBad.flatMap(([id, findings]) => findings.map((f) => ({ ...f, id })));
  console.log(`fixture-repeat-bad: ${repeatAll.filter((f) => REPEAT.some(([id]) => id === f.id)).length} lỗi của các phép lặp`);
  for (const [id, piece, what] of REPEAT) {
    const hit = repeatAll.some((f) => f.id === id && f.msg.includes(piece));
    console.log(`  ${hit ? 'bắt được' : 'KHÔNG BẮT'}: ${what} (${id})`);
    if (!hit) failed += 1;
  }
  await page.goto(pathToFileURL(path.join(dir, 'fixture-repeat-clean.html')).href);
  await page.waitForTimeout(300);
  const repeatClean = await measure(page, ctx);
  const repeatNoise = repeatClean.flatMap(([id, findings, e]) => [
    ...(e ? [{ id, msg: `lỗi chạy: ${e}`, selector: '-' }] : []),
    ...findings.filter(() => REPEAT.some(([rid]) => rid === id)).map((f) => ({ ...f, id })),
  ]);
  console.log(`fixture-repeat-clean: ${repeatNoise.length} lỗi được báo (phải là 0)`);
  for (const f of repeatNoise) {
    console.log(`  BÁO NHẦM: [${f.id}] ${f.msg} @ ${f.selector}`);
    failed += 1;
  }

  // The short frame, measured with its own numbers: an entry form and the view of a record, with a mouse at 1440x900.
  const SHORT = [
    ['', 'shortLayout', 'Cột trái rộng', 'cột trái không phải 372px'],
    ['', 'shortLayout', 'Lề cột trái', 'lề cột trái không phải 22px'],
    ['', 'shortLayout', 'cách nhau 10px', 'khối cách nhau không phải 16px'],
    ['', 'shortLayout', 'để dấu gạch', 'ô trống để dấu gạch'],
    ['', 'shortLayout', 'Dòng thông tin cao', 'dòng thông tin không phải 46px'],
    ['', 'shortLayout', 'Thẻ lựa chọn cao', 'thẻ lựa chọn không phải 62px'],
    ['', 'shortLayout', 'rộng không đều', 'hai thẻ lựa chọn không bằng nhau'],
    ['', 'shortLayout', 'Dải tổng cao', 'dải tổng không phải 84px'],
    ['', 'shortLayout', 'Chân ngăn lệch đáy', 'chân ngăn không sát đáy'],
    ['', 'shortLayout', 'dải ô trên hàng thẻ', 'ô nhập nằm trên hàng thẻ'],
    ['', 'shortTable', 'Đầu bảng của bản ngắn', 'đầu bảng nhập không phải 40px'],
    ['', 'shortTable', 'Dòng của bảng bản ngắn', 'dòng bảng nhập không phải 62px'],
    ['', 'shortTable', 'có bóng', 'cột đứng yên có bóng'],
    ['', 'shortTable', 'không đứng yên', 'cột # hoặc Mặt hàng trôi khi cuộn'],
    ['', 'shortTable', 'nền khác nhau', 'hai ô sửa được khác nền'],
    ['', 'shortTable', 'cùng nền với ô sửa được', 'ô chỉ xem không có nền xám'],
    ['', 'shortTable', 'có khung riêng', 'ô nhập trong bảng có khung riêng'],
    ['', 'shortTable', 'Ảnh mặt hàng', 'ảnh mặt hàng không phải 42px'],
    ['', 'controlHeights', 'cao 36px', 'nút cao 36px (bản ngắn: 40 hoặc 32)'],
    ['', 'clip', 'không có tooltip', 'tên cắt mà rê chuột không xem đủ được'],
    ['', 'clip', 'Số tiền, mã chứng từ', 'số tiền bị cắt dù có chữ đầy đủ lúc rê chuột'],
    ['', 'verticalCut', 'cắt chữ theo chiều dọc', 'tên đối tượng cắt dòng thứ ba, không xem đủ được'],
    ['', 'requiredInFold', 'bắt buộc nằm trong', 'ô bắt buộc giấu sau "Thông tin khác"'],
    ['', 'editRows', 'chữ phụ dưới ô nhập', 'dòng phụ ở ô không phải ô mặt hàng'],
    ['', 'keepList', 'thiếu nút cấu hình cột', 'bảng nhập thiếu nút cấu hình cột'],
    ['', 'keepList', 'thiếu tay nắm kéo cột', 'bảng nhập thiếu tay nắm kéo cột'],
    ['', 'shortForm', 'ngăn tự cuộn', 'cả ngăn cuộn'],
    ['', 'shortForm', 'dải tổng không nằm trọn', 'dải tổng ra khỏi màn ở 1440x900'],
    ['', 'shortForm', 'chân ngăn không nằm trọn', 'chân ngăn ra khỏi màn ở 1440x900'],
    ['', 'shortForm', 'bị kẹt', 'con lăn kẹt trên bảng đã hết'],
    ['?view', 'filesAndComments', 'Tab "Tệp đính kèm 2" đã bỏ', 'màn xem còn tab Tệp đính kèm'],
    ['?view', 'filesAndComments', 'Khối "Tệp đính kèm" đã bỏ', 'màn xem còn khối Tệp đính kèm'],
    ['?view', 'filesAndComments', 'cột trái', 'Được giao không ở cột trái'],
    ['?view', 'filesAndComments', 'Thứ tự tab sai', 'Bình luận đứng sau Nhật ký'],
    ['?view', 'filesAndComments', 'không nói số đếm', 'tab không có số đếm'],
    ['?view', 'printedTwice', '8.800.000', 'số in hai lần ngoài dải tiến trình'],
    ['?view', 'rowSizes', 'luật 62px', 'dòng bảng xem không phải 62px'],
    ['?view', 'rowSizes', 'luật 40px', 'đầu bảng xem không phải 40px'],
    ['?view', 'shortTable', 'có bóng', 'bảng xem có bóng cột'],
    ['?view', 'shortTable', 'ô nền khác', 'bảng xem có ô nền xám'],
    ['?view', 'shortLayout', 'nhãn trạng thái', 'hai nhãn trạng thái ở đầu ngăn'],
    ['?view', 'shortLayout', 'chân ngăn khi chưa sửa', 'màn xem có chân ngăn'],
  ];
  const mouse = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  // The two pages share a stylesheet; a page may only read the rules of one from its own origin, which `file:` is not.
  await mouse.route('http://fixture.test/**', (route) => {
    const file = path.basename(new URL(route.request().url()).pathname);
    return route.fulfill({
      body: fs.readFileSync(path.join(dir, file)),
      contentType: file.endsWith('.css') ? 'text/css' : 'text/html',
    });
  });
  const shortRun = async (file, view) => {
    await mouse.goto(`http://fixture.test/${file}${view}`);
    await mouse.waitForTimeout(300);
    const results = await measure(mouse, {
      ...ctx,
      mode: view ? 'view' : 'edit',
      width: 1440,
      touch: false,
    });
    return [
      ...results.flatMap(([id, findings, e]) => [
        ...(e ? [{ id, msg: `lỗi chạy: ${e}`, selector: '-', broken: true }] : []),
        ...findings.map((f) => ({ ...f, id })),
      ]),
      ...(await shortFormCheck(mouse)).map((f) => ({ ...f, id: 'shortForm' })),
      ...(await gearCheck(mouse)).map((f) => ({ ...f, id: 'columns' })),
    ];
  };
  for (const view of ['', '?view']) {
    const found = await shortRun('fixture-short-bad.html', view);
    for (const f of found.filter((x) => x.broken))
      fail(`phép đo ${f.id} ${f.msg}`);
    console.log(`fixture-short-bad${view}: ${found.length} lỗi được báo`);
    for (const [where, id, piece, what] of SHORT) {
      if (where !== view) continue;
      const hit = found.some((f) => f.id === id && f.msg.includes(piece));
      console.log(`  ${hit ? 'bắt được' : 'KHÔNG BẮT'}: ${what} (${id})`);
      if (!hit) failed += 1;
    }
  }
  shortStats.probes = 0;
  shortStats.columns = [];
  for (const view of ['', '?view']) {
    const found = (await shortRun('fixture-short-clean.html', view)).filter(
      (f) => f.id !== 'names',
    );
    console.log(
      `fixture-short-clean${view}: ${found.length} lỗi được báo (phải là 0)`,
    );
    for (const f of found) {
      console.log(`  BÁO NHẦM: [${f.id}] ${f.msg} @ ${f.selector}`);
      failed += 1;
    }
  }
  if (shortStats.probes === 0) fail('con lăn không được thử ở khung bản ngắn');
  // The same title at another width on another form.
  const same = shortStats.columns;
  const other = same.map((c) =>
    c.title === 'Số lượng' ? { ...c, px: c.px + 20 } : c,
  );
  const unequal = unequalColumns([
    { screen: 'a', columns: same },
    { screen: 'b', columns: same },
    { screen: 'c', columns: other },
  ]);
  const right =
    unequal.length === 1 &&
    unequal[0].screen === 'c' &&
    unequal[0].finding.msg.includes('Số lượng');
  console.log(
    `  ${right ? 'bắt được' : 'KHÔNG BẮT'}: cột cùng tên khác độ rộng giữa hai form (shortColumns)`,
  );
  if (!right) failed += 1;
} finally {
  await browser.close();
}
console.log(failed === 0 ? 'Tự kiểm ĐẠT' : `Tự kiểm KHÔNG ĐẠT (${failed})`);
process.exit(failed === 0 ? 0 : 1);
