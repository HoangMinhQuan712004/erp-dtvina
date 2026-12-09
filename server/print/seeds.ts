import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DOCUMENT_SEEDS, SHIPPED_DOCUMENT_TEMPLATES } from './document-seeds.js';
import { SHIPPED_TEMPLATES } from './shipped-templates.js';

/**
 * The templates the application ships (`server/print/templates/`, written by `scripts/print/build-templates.ts`). Each is
 * added when no template carries its `seedKey` and never touched again: an accountant who renames, turns off or
 * replaces one keeps their change.
 */

export interface SeedTemplate {
  readonly seedKey: string;
  readonly targetKind: 'document' | 'report';
  readonly targetKey: string;
  readonly name: string;
  readonly description: string;
  readonly file: string;
  readonly format: 'docx';
  readonly whenField?: string;
  readonly whenValue?: string;
}

/** The templates written by hand (`scripts/print/build-templates.ts`), then the standard format of the other accounting documents. */
const HAND_MADE: readonly SeedTemplate[] = [
  {
    seedKey: 'paymentEntry.receipt',
    targetKind: 'document',
    targetKey: 'paymentEntry',
    name: 'Phiếu thu (Mẫu số 01 - TT)',
    description:
      'Phiếu thu theo Thông tư 99/2025/TT-BTC, dùng cho phiếu thanh toán loại Thu tiền.',
    file: 'phieu-thu-01-tt.docx',
    format: 'docx',
    whenField: 'paymentType',
    whenValue: 'receive',
  },
  {
    seedKey: 'paymentEntry.payment',
    targetKind: 'document',
    targetKey: 'paymentEntry',
    name: 'Phiếu chi (Mẫu số 02 - TT)',
    description:
      'Phiếu chi theo Thông tư 99/2025/TT-BTC, dùng cho phiếu thanh toán loại Chi tiền.',
    file: 'phieu-chi-02-tt.docx',
    format: 'docx',
    whenField: 'paymentType',
    whenValue: 'pay',
  },
  {
    seedKey: 'journalEntry.voucher',
    targetKind: 'document',
    targetKey: 'journalEntry',
    name: 'Phiếu kế toán',
    description: 'Phiếu kế toán với các dòng định khoản Nợ, Có.',
    file: 'phieu-ke-toan.docx',
    format: 'docx',
  },
  {
    seedKey: 'salesInvoice.internal',
    targetKind: 'document',
    targetKey: 'salesInvoice',
    name: 'Hoá đơn bán hàng (chứng từ nội bộ)',
    description:
      'Bản in hoá đơn bán của hệ thống. Đây là chứng từ nội bộ, không phải hoá đơn điện tử.',
    file: 'hoa-don-ban.docx',
    format: 'docx',
  },
  {
    seedKey: 'purchaseInvoice.internal',
    targetKind: 'document',
    targetKey: 'purchaseInvoice',
    name: 'Hoá đơn mua hàng (chứng từ nội bộ)',
    description:
      'Bản in hoá đơn mua của hệ thống. Đây là chứng từ nội bộ, không phải hoá đơn điện tử.',
    file: 'hoa-don-mua.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt99.b01',
    targetKind: 'report',
    targetKey: 'tt99.b01',
    name: 'B01-DN Báo cáo tình hình tài chính',
    description: 'Mẫu số B 01 – DN theo Thông tư 99/2025/TT-BTC.',
    file: 'b01-dn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt99.b02',
    targetKind: 'report',
    targetKey: 'tt99.b02',
    name: 'B02-DN Báo cáo kết quả hoạt động kinh doanh',
    description: 'Mẫu số B 02 – DN theo Thông tư 99/2025/TT-BTC.',
    file: 'b02-dn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt99.b03.indirect',
    targetKind: 'report',
    targetKey: 'tt99.b03',
    name: 'B03-DN Báo cáo lưu chuyển tiền tệ (gián tiếp)',
    description: 'Mẫu số B 03 – DN theo Thông tư 99/2025/TT-BTC, phương pháp gián tiếp.',
    file: 'b03-dn-gian-tiep.docx',
    format: 'docx',
    whenField: 'method',
    whenValue: 'indirect',
  },
  {
    seedKey: 'tt99.b03.direct',
    targetKind: 'report',
    targetKey: 'tt99.b03',
    name: 'B03-DN Báo cáo lưu chuyển tiền tệ (trực tiếp)',
    description: 'Mẫu số B 03 – DN theo Thông tư 99/2025/TT-BTC, phương pháp trực tiếp.',
    file: 'b03-dn-truc-tiep.docx',
    format: 'docx',
    whenField: 'method',
    whenValue: 'direct',
  },
  {
    seedKey: 'balanceSheet.tree',
    targetKind: 'report',
    targetKey: 'balanceSheet',
    name: 'Bảng cân đối kế toán theo cây tài khoản',
    description: 'Hai kỳ đầu của báo cáo đang xem. Mẫu tự sửa có thể dùng đến bốn kỳ (xem tab Thẻ dữ liệu).',
    file: 'bang-can-doi-ke-toan.docx',
    format: 'docx',
  },
  {
    seedKey: 'profitAndLoss.tree',
    targetKind: 'report',
    targetKey: 'profitAndLoss',
    name: 'Báo cáo kết quả kinh doanh theo cây tài khoản',
    description: 'Hai kỳ đầu của báo cáo đang xem. Mẫu tự sửa có thể dùng đến bốn kỳ (xem tab Thẻ dữ liệu).',
    file: 'bao-cao-ket-qua-kinh-doanh.docx',
    format: 'docx',
  },
  {
    seedKey: 'cashFlow.tree',
    targetKind: 'report',
    targetKey: 'cashFlow',
    name: 'Báo cáo lưu chuyển tiền tệ theo loại tài khoản',
    description: 'Hai kỳ đầu của báo cáo đang xem. Mẫu tự sửa có thể dùng đến bốn kỳ (xem tab Thẻ dữ liệu).',
    file: 'bao-cao-luu-chuyen-tien-te.docx',
    format: 'docx',
  },
];

export const SEED_TEMPLATES: readonly SeedTemplate[] = [...HAND_MADE, ...DOCUMENT_SEEDS];

/** The bytes of a shipped template (`shipped-templates.ts`, written with the `.docx` files by `build-templates.ts`). */
export function shippedTemplate(file: string): Buffer {
  const encoded = SHIPPED_TEMPLATES[file] ?? SHIPPED_DOCUMENT_TEMPLATES[file];
  if (encoded === undefined)
    throw new Error(`No shipped print template ${file}; run scripts/print/build-templates.ts.`);
  return Buffer.from(encoded, 'base64');
}

/** Where the `.docx` sources are (tests read them from here; the application reads `shippedTemplate`). */
export function templatesDirectory(): string {
  const beside = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    'templates',
  );
  if (existsSync(beside)) return beside;
  return path.join(process.cwd(), 'server', 'print', 'templates');
}
