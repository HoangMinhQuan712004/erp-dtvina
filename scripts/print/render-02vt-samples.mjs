// Renders the four shipped 02-VT delivery templates (TT99 and TT133, with and without prices) with sample data to PDF, so the page can be
// looked at without switching the company's regime. Used for the pictures of docs/design/ban-hang-fields/dot-2-giao-hang.md.
//   node scripts/print/render-02vt-samples.mjs <outDir>
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const carbone = require('carbone');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES = path.join(HERE, '../../server/print/templates');
const out = process.argv[2];
mkdirSync(out, { recursive: true });

const rows = [
  ['Dây điện đôi 2×2,5 mm²', 'MH004/71', 'cuộn', '12', '800.000', '9.600.000'],
  ['Bóng LED tròn 9 W', 'BL-9W-0105', 'thùng', '10', '300.000', '3.000.000'],
  ['Keo silicon trung tính 300 ml', 'KS300-K2611-03', 'thùng', '4', '90.000', '360.000'],
  ['Quạt trần 5 cánh 56 inch', 'QT56', 'cái', '6', '1.100.000', '6.600.000'],
];
const data = (priced, accounting) => ({
  company: { name: 'Công ty TNHH Điện máy Minh Long' },
  number: 'PGH-2026-00148',
  postingDateDay: '20',
  postingDateMonth: '12',
  postingDateYear: '2026',
  vt: {
    priced,
    debit: accounting ? '632' : '',
    credit: accounting ? '156' : '',
    reason: 'Xuất kho giao hàng cho khách',
    receiver: 'Anh Lành',
    receiverPlace: 'Điện nước Tư Lành, 214 Lê Văn Việt, phường Tăng Nhơn Phú, TP Hồ Chí Minh',
    warehouse: 'Kho Thủ Đức',
    warehouseAddress: '12 Đường số 9, Thủ Đức',
    reason2: '',
    rows: rows.map((row, index) => ({
      no: index + 1,
      name: row[0],
      code: row[1],
      uom: row[2],
      documentQtyText: row[3],
      qtyText: row[3],
      rateText: priced ? row[4] : '',
      amountText: priced ? row[5] : '',
    })),
    totalText: priced ? '19.560.000' : '',
    totalWords: priced ? 'Mười chín triệu năm trăm sáu mươi nghìn đồng' : '',
  },
});

const jobs = [
  ['tt99-co-gia', 'phieu-xuat-giao-hang-02-vt.docx', true],
  ['tt99-khong-gia', 'phieu-xuat-giao-hang-khong-gia-02-vt.docx', false],
  ['tt133-co-gia', 'phieu-xuat-giao-hang-02-vt-133.docx', true],
  ['tt133-khong-gia', 'phieu-xuat-giao-hang-khong-gia-02-vt-133.docx', false],
];
for (const [name, file, priced] of jobs) {
  await new Promise((resolve, reject) =>
    carbone.render(path.join(TEMPLATES, file), data(priced, true), { convertTo: 'pdf', lang: 'vi-vn' }, (error, result) => {
      if (error) return reject(error);
      writeFileSync(path.join(out, `${name}.pdf`), result);
      resolve(undefined);
    }),
  );
  console.log('written', name);
}
