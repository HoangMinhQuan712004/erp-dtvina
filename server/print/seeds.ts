import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DOCUMENT_SEEDS,
  SHIPPED_DOCUMENT_TEMPLATES,
} from './document-seeds.js';
import { QUOTATION_SEEDS, SHIPPED_QUOTATION_TEMPLATES } from './quotation-template.js';
import { RFQ_SEEDS, SHIPPED_RFQ_TEMPLATES } from './rfq-template.js';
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

/** The accounting regime an issued document template belongs to, by seed key (the two regimes share the payment entry type). */
export const REGIME_SEEDS: Readonly<Record<string, 'tt99' | 'tt133'>> = {
  'paymentEntry.receipt': 'tt99',
  'paymentEntry.payment': 'tt99',
  'paymentEntry.receipt.tt133': 'tt133',
  'paymentEntry.payment.tt133': 'tt133',
  // The stock forms 01 - VT, 02 - VT and 05 - VT, each in the words of its circular (scripts/print/build-stock-templates.ts).
  'purchaseReceipt.receipt': 'tt99',
  'purchaseReceipt.receipt.tt133': 'tt133',
  'purchaseReceipt.inspection': 'tt99',
  'purchaseReceipt.inspection.tt133': 'tt133',
  'stockEntry.receipt': 'tt99',
  'stockEntry.issue': 'tt99',
  'stockReconciliation.count': 'tt99',
  'stockEntry.receipt.tt133': 'tt133',
  'stockEntry.issue.tt133': 'tt133',
  'stockReconciliation.count.tt133': 'tt133',
  // A return to the supplier on 02 - VT, from a goods receipt or an invoice.
  'purchaseReceipt.return': 'tt99',
  'purchaseReceipt.return.tt133': 'tt133',
  'purchaseInvoice.return': 'tt99',
  'purchaseInvoice.return.tt133': 'tt133',
  // The delivery note on 02 - VT, with and without the money.
  'deliveryNote.issue': 'tt99',
  'deliveryNote.issue.tt133': 'tt133',
  'deliveryNote.issue.unpriced': 'tt99',
  'deliveryNote.issue.unpriced.tt133': 'tt133',
  'purchaseInvoice.buyingList.vt': 'tt99',
  'purchaseInvoice.buyingList.vt.tt133': 'tt133',
};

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
    seedKey: 'paymentEntry.receipt.tt133',
    targetKind: 'document',
    targetKey: 'paymentEntry',
    name: 'Phiếu thu (Mẫu số 01 - TT, Thông tư 133)',
    description:
      'Phiếu thu theo Thông tư 133/2016/TT-BTC, dùng cho phiếu thanh toán loại Thu tiền của doanh nghiệp theo chế độ kế toán 133.',
    file: 'phieu-thu-01-tt-133.docx',
    format: 'docx',
    whenField: 'paymentType',
    whenValue: 'receive',
  },
  {
    seedKey: 'paymentEntry.payment.tt133',
    targetKind: 'document',
    targetKey: 'paymentEntry',
    name: 'Phiếu chi (Mẫu số 02 - TT, Thông tư 133)',
    description:
      'Phiếu chi theo Thông tư 133/2016/TT-BTC, dùng cho phiếu thanh toán loại Chi tiền của doanh nghiệp theo chế độ kế toán 133.',
    file: 'phieu-chi-02-tt-133.docx',
    format: 'docx',
    whenField: 'paymentType',
    whenValue: 'pay',
  },
  // The stock forms. 01 - VT is for a receipt; 02 - VT has no condition, so an issue and a transfer fall to it (the circular has no
  // form for a transfer between two warehouses of one unit: it is written on 02 - VT, the warehouse it goes to in the reason).
  {
    seedKey: 'stockEntry.receipt',
    targetKind: 'document',
    targetKey: 'stockEntry',
    name: 'Phiếu nhập kho (Mẫu số 01 - VT)',
    description:
      'Phiếu nhập kho theo Thông tư 99/2025/TT-BTC, dùng cho phiếu kho mục đích Nhập kho.',
    file: 'phieu-nhap-kho-01-vt.docx',
    format: 'docx',
    whenField: 'purpose',
    whenValue: 'materialReceipt',
  },
  {
    seedKey: 'stockEntry.issue',
    targetKind: 'document',
    targetKey: 'stockEntry',
    name: 'Phiếu xuất kho (Mẫu số 02 - VT)',
    description:
      'Phiếu xuất kho theo Thông tư 99/2025/TT-BTC, dùng cho phiếu kho mục đích Xuất kho và Chuyển kho.',
    file: 'phieu-xuat-kho-02-vt.docx',
    format: 'docx',
  },
  {
    seedKey: 'stockReconciliation.count',
    targetKind: 'document',
    targetKey: 'stockReconciliation',
    name: 'Biên bản tổng hợp kiểm kê (Mẫu số 05 - VT)',
    description:
      'Biên bản tổng hợp kiểm kê vật tư, công cụ, sản phẩm, hàng hóa theo Thông tư 99/2025/TT-BTC.',
    file: 'bien-ban-kiem-ke-05-vt.docx',
    format: 'docx',
    whenField: 'purpose',
    whenValue: 'stockReconciliation',
  },
  {
    seedKey: 'stockEntry.receipt.tt133',
    targetKind: 'document',
    targetKey: 'stockEntry',
    name: 'Phiếu nhập kho (Mẫu số 01 - VT, Thông tư 133)',
    description:
      'Phiếu nhập kho theo Thông tư 133/2016/TT-BTC, dùng cho phiếu kho mục đích Nhập kho của doanh nghiệp theo chế độ kế toán 133.',
    file: 'phieu-nhap-kho-01-vt-133.docx',
    format: 'docx',
    whenField: 'purpose',
    whenValue: 'materialReceipt',
  },
  {
    seedKey: 'purchaseReceipt.receipt',
    targetKind: 'document',
    targetKey: 'purchaseReceipt',
    name: 'Phiếu nhập kho (Mẫu số 01 - VT)',
    description:
      'Phiếu nhập kho theo Thông tư 99/2025/TT-BTC, dùng cho phiếu nhận hàng.',
    file: 'phieu-nhap-kho-01-vt.docx',
    format: 'docx',
  },
  {
    seedKey: 'purchaseReceipt.receipt.tt133',
    targetKind: 'document',
    targetKey: 'purchaseReceipt',
    name: 'Phiếu nhập kho (Mẫu số 01 - VT, Thông tư 133)',
    description:
      'Phiếu nhập kho theo Thông tư 133/2016/TT-BTC, dùng cho phiếu nhận hàng.',
    file: 'phieu-nhap-kho-01-vt-133.docx',
    format: 'docx',
  },
  // After 01 - VT, so that stays the default of a goods receipt. No condition: the circular has goods of large quantity or complex
  // make inspected before they enter, besides those that differ from the papers.
  {
    seedKey: 'purchaseReceipt.inspection',
    targetKind: 'document',
    targetKey: 'purchaseReceipt',
    name: 'Biên bản kiểm nghiệm (Mẫu số 03 - VT)',
    description:
      'Biên bản kiểm nghiệm vật tư, công cụ, sản phẩm, hàng hóa theo Thông tư 99/2025/TT-BTC, dùng cho phiếu nhận hàng.',
    file: 'bien-ban-kiem-nghiem-03-vt.docx',
    format: 'docx',
  },
  {
    seedKey: 'purchaseReceipt.inspection.tt133',
    targetKind: 'document',
    targetKey: 'purchaseReceipt',
    name: 'Biên bản kiểm nghiệm (Mẫu số 03 - VT, Thông tư 133)',
    description:
      'Biên bản kiểm nghiệm vật tư, công cụ, sản phẩm, hàng hóa theo Thông tư 133/2016/TT-BTC, dùng cho phiếu nhận hàng.',
    file: 'bien-ban-kiem-nghiem-03-vt-133.docx',
    format: 'docx',
  },
  {
    seedKey: 'stockEntry.issue.tt133',
    targetKind: 'document',
    targetKey: 'stockEntry',
    name: 'Phiếu xuất kho (Mẫu số 02 - VT, Thông tư 133)',
    description:
      'Phiếu xuất kho theo Thông tư 133/2016/TT-BTC, dùng cho phiếu kho mục đích Xuất kho và Chuyển kho của doanh nghiệp theo chế độ kế toán 133.',
    file: 'phieu-xuat-kho-02-vt-133.docx',
    format: 'docx',
  },
  // Phiếu giao hàng (Bán hàng, dot 2): 02 - VT in both regimes, with the cost and without any money. A note with
  // `printWithoutAmount` (or read by someone without the "Giá" group) takes the second.
  {
    seedKey: 'deliveryNote.issue',
    targetKind: 'document',
    targetKey: 'deliveryNote',
    name: 'Phiếu xuất kho (có giá) (Mẫu số 02 - VT)',
    description:
      'Phiếu xuất kho theo Thông tư 99/2025/TT-BTC, dùng cho phiếu giao hàng, có đơn giá và thành tiền.',
    file: 'phieu-xuat-giao-hang-02-vt.docx',
    format: 'docx',
  },
  {
    seedKey: 'deliveryNote.issue.tt133',
    targetKind: 'document',
    targetKey: 'deliveryNote',
    name: 'Phiếu xuất kho (có giá) (Mẫu số 02 - VT, Thông tư 133)',
    description:
      'Phiếu xuất kho theo Thông tư 133/2016/TT-BTC, dùng cho phiếu giao hàng, có đơn giá và thành tiền.',
    file: 'phieu-xuat-giao-hang-02-vt-133.docx',
    format: 'docx',
  },
  {
    seedKey: 'deliveryNote.issue.unpriced',
    targetKind: 'document',
    targetKey: 'deliveryNote',
    name: 'Phiếu xuất kho (không giá) (Mẫu số 02 - VT)',
    description:
      'Phiếu xuất kho theo Thông tư 99/2025/TT-BTC, dùng cho phiếu giao hàng, không thể hiện đơn giá và thành tiền.',
    file: 'phieu-xuat-giao-hang-khong-gia-02-vt.docx',
    format: 'docx',
    whenField: 'printWithoutAmount',
    whenValue: 'true',
  },
  {
    seedKey: 'deliveryNote.issue.unpriced.tt133',
    targetKind: 'document',
    targetKey: 'deliveryNote',
    name: 'Phiếu xuất kho (không giá) (Mẫu số 02 - VT, Thông tư 133)',
    description:
      'Phiếu xuất kho theo Thông tư 133/2016/TT-BTC, dùng cho phiếu giao hàng, không thể hiện đơn giá và thành tiền.',
    file: 'phieu-xuat-giao-hang-khong-gia-02-vt-133.docx',
    format: 'docx',
    whenField: 'printWithoutAmount',
    whenValue: 'true',
  },
  {
    seedKey: 'purchaseReceipt.return',
    targetKind: 'document',
    targetKey: 'purchaseReceipt',
    name: 'Phiếu xuất kho trả hàng (Mẫu số 02 - VT)',
    description:
      'Phiếu xuất kho theo Thông tư 99/2025/TT-BTC, dùng cho phiếu trả hàng lập từ phiếu nhận hàng.',
    file: 'phieu-xuat-tra-hang-02-vt.docx',
    format: 'docx',
    whenField: 'isReturn',
    whenValue: 'true',
  },
  {
    seedKey: 'purchaseReceipt.return.tt133',
    targetKind: 'document',
    targetKey: 'purchaseReceipt',
    name: 'Phiếu xuất kho trả hàng (Mẫu số 02 - VT, Thông tư 133)',
    description:
      'Phiếu xuất kho theo Thông tư 133/2016/TT-BTC, dùng cho phiếu trả hàng lập từ phiếu nhận hàng.',
    file: 'phieu-xuat-tra-hang-02-vt-133.docx',
    format: 'docx',
    whenField: 'isReturn',
    whenValue: 'true',
  },
  {
    seedKey: 'purchaseInvoice.return',
    targetKind: 'document',
    targetKey: 'purchaseInvoice',
    name: 'Phiếu xuất kho trả hàng (Mẫu số 02 - VT)',
    description:
      'Phiếu xuất kho theo Thông tư 99/2025/TT-BTC, dùng cho phiếu trả hàng lập từ hoá đơn mua hàng.',
    file: 'phieu-xuat-tra-hang-02-vt.docx',
    format: 'docx',
    whenField: 'isReturn',
    whenValue: 'true',
  },
  {
    seedKey: 'purchaseInvoice.return.tt133',
    targetKind: 'document',
    targetKey: 'purchaseInvoice',
    name: 'Phiếu xuất kho trả hàng (Mẫu số 02 - VT, Thông tư 133)',
    description:
      'Phiếu xuất kho theo Thông tư 133/2016/TT-BTC, dùng cho phiếu trả hàng lập từ hoá đơn mua hàng.',
    file: 'phieu-xuat-tra-hang-02-vt-133.docx',
    format: 'docx',
    whenField: 'isReturn',
    whenValue: 'true',
  },
  // Bảng kê thu mua (dot-4 3.3): 02/TNDN of Thông tư 20/2026/TT-BTC, and 06 - VT in the words of each regime.
  {
    seedKey: 'purchaseInvoice.buyingList.tndn',
    targetKind: 'document',
    targetKey: 'purchaseInvoice',
    name: 'Bảng kê thu mua hàng hóa, dịch vụ không có hóa đơn (Mẫu số 02/TNDN)',
    description:
      'Bảng kê thu mua theo Thông tư 20/2026/TT-BTC, dùng cho bảng kê thu mua của người bán không có hóa đơn.',
    file: 'bang-ke-thu-mua-02-tndn.docx',
    format: 'docx',
    whenField: 'purchaseKind',
    whenValue: 'buyingList',
  },
  {
    seedKey: 'buyingListMonth.tndn',
    targetKind: 'report',
    targetKey: 'buyingListMonth',
    name: 'Bảng kê thu mua theo tháng (Mẫu số 02/TNDN)',
    description:
      'Bảng kê thu mua hàng hóa, dịch vụ không có hóa đơn của một tháng và một nơi thu mua, xếp theo ngày mua.',
    file: 'bang-ke-thu-mua-02-tndn-gop.docx',
    format: 'docx',
  },
  {
    seedKey: 'purchaseInvoice.buyingList.vt',
    targetKind: 'document',
    targetKey: 'purchaseInvoice',
    name: 'Bảng kê mua hàng (Mẫu số 06 - VT)',
    description:
      'Bảng kê mua hàng theo Thông tư 99/2025/TT-BTC, dùng cho bảng kê thu mua của người bán không có hóa đơn.',
    file: 'bang-ke-mua-hang-06-vt.docx',
    format: 'docx',
    whenField: 'purchaseKind',
    whenValue: 'buyingList',
  },
  {
    seedKey: 'purchaseInvoice.buyingList.vt.tt133',
    targetKind: 'document',
    targetKey: 'purchaseInvoice',
    name: 'Bảng kê mua hàng (Mẫu số 06 - VT, Thông tư 133)',
    description:
      'Bảng kê mua hàng theo Thông tư 133/2016/TT-BTC, dùng cho bảng kê thu mua của người bán không có hóa đơn.',
    file: 'bang-ke-mua-hang-06-vt-133.docx',
    format: 'docx',
    whenField: 'purchaseKind',
    whenValue: 'buyingList',
  },
  {
    seedKey: 'stockReconciliation.count.tt133',
    targetKind: 'document',
    targetKey: 'stockReconciliation',
    name: 'Biên bản kiểm kê (Mẫu số 05 - VT, Thông tư 133)',
    description:
      'Biên bản kiểm kê vật tư, công cụ, sản phẩm, hàng hóa theo Thông tư 133/2016/TT-BTC.',
    file: 'bien-ban-kiem-ke-05-vt-133.docx',
    format: 'docx',
    whenField: 'purpose',
    whenValue: 'stockReconciliation',
  },
  // The stock books of the circulars (scripts/print/build-stock-book-templates.ts): each report target is of one circular, so no regime table.
  {
    seedKey: 'tt99.s12dn',
    targetKind: 'report',
    targetKey: 'tt99.s12dn',
    name: 'Thẻ kho (Mẫu số S12-DN)',
    description:
      'Thẻ kho (sổ kho) của một mặt hàng ở một kho theo Thông tư 99/2025/TT-BTC.',
    file: 'the-kho-s12-dn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt133.s08dnn',
    targetKind: 'report',
    targetKey: 'tt133.s08dnn',
    name: 'Thẻ kho (Mẫu số S08-DNN)',
    description:
      'Thẻ kho (sổ kho) của một mặt hàng ở một kho theo Thông tư 133/2016/TT-BTC.',
    file: 'the-kho-s08-dnn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt99.s03a3dn',
    targetKind: 'report',
    targetKey: 'tt99.s03a3dn',
    name: 'Sổ nhật ký mua hàng (Mẫu số S03a3-DN)',
    description:
      'Sổ nhật ký mua hàng theo Thông tư 99/2025/TT-BTC: mỗi trang 25 dòng, có số trang trước chuyển sang và cộng chuyển sang trang sau.',
    file: 'so-nhat-ky-mua-hang-s03a3-dn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt133.s03a3dnn',
    targetKind: 'report',
    targetKey: 'tt133.s03a3dnn',
    name: 'Sổ nhật ký mua hàng (Mẫu số S03a3-DNN)',
    description:
      'Sổ nhật ký mua hàng theo Thông tư 133/2016/TT-BTC: mỗi trang 25 dòng, có số trang trước chuyển sang và cộng chuyển sang trang sau.',
    file: 'so-nhat-ky-mua-hang-s03a3-dnn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt99.s32dn',
    targetKind: 'report',
    targetKey: 'tt99.s32dn',
    name: 'Sổ chi tiết thanh toán với người mua (người bán) bằng ngoại tệ (Mẫu số S32-DN)',
    description:
      'Sổ chi tiết thanh toán với người mua (người bán) bằng ngoại tệ theo Thông tư 99/2025/TT-BTC: mỗi tài khoản, đối tượng và loại ngoại tệ một sổ.',
    file: 'so-chi-tiet-thanh-toan-ngoai-te-s32-dn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt99.s33dn',
    targetKind: 'report',
    targetKey: 'tt99.s33dn',
    name: 'Sổ theo dõi thanh toán bằng ngoại tệ (Mẫu số S33-DN)',
    description:
      'Sổ theo dõi thanh toán bằng ngoại tệ theo Thông tư 99/2025/TT-BTC: mỗi tài khoản, đối tượng và loại ngoại tệ một sổ.',
    file: 'so-theo-doi-thanh-toan-ngoai-te-s33-dn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt133.s13dnn',
    targetKind: 'report',
    targetKey: 'tt133.s13dnn',
    name: 'Sổ chi tiết thanh toán với người mua (người bán) bằng ngoại tệ (Mẫu số S13-DNN)',
    description:
      'Sổ chi tiết thanh toán với người mua (người bán) bằng ngoại tệ theo Thông tư 133/2016/TT-BTC: mỗi tài khoản, đối tượng và loại ngoại tệ một sổ.',
    file: 'so-chi-tiet-thanh-toan-ngoai-te-s13-dnn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt133.s14dnn',
    targetKind: 'report',
    targetKey: 'tt133.s14dnn',
    name: 'Sổ theo dõi thanh toán bằng ngoại tệ (Mẫu số S14-DNN)',
    description:
      'Sổ theo dõi thanh toán bằng ngoại tệ theo Thông tư 133/2016/TT-BTC: mỗi tài khoản, đối tượng và loại ngoại tệ một sổ.',
    file: 'so-theo-doi-thanh-toan-ngoai-te-s14-dnn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt99.s10dn',
    targetKind: 'report',
    targetKey: 'tt99.s10dn',
    name: 'Sổ chi tiết vật liệu, dụng cụ, sản phẩm, hàng hoá (Mẫu số S10-DN)',
    description:
      'Sổ chi tiết của một mặt hàng ở một kho theo Thông tư 99/2025/TT-BTC.',
    file: 'so-chi-tiet-s10-dn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt133.s06dnn',
    targetKind: 'report',
    targetKey: 'tt133.s06dnn',
    name: 'Sổ chi tiết vật liệu, dụng cụ, sản phẩm, hàng hóa (Mẫu số S06-DNN)',
    description:
      'Sổ chi tiết của một mặt hàng ở một kho theo Thông tư 133/2016/TT-BTC.',
    file: 'so-chi-tiet-s06-dnn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt99.s11dn',
    targetKind: 'report',
    targetKey: 'tt99.s11dn',
    name: 'Bảng tổng hợp chi tiết vật liệu, dụng cụ, sản phẩm, hàng hoá (Mẫu số S11-DN)',
    description:
      'Bảng tổng hợp giá trị từng mặt hàng của một tài khoản kho theo Thông tư 99/2025/TT-BTC.',
    file: 'bang-tong-hop-s11-dn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt133.s07dnn',
    targetKind: 'report',
    targetKey: 'tt133.s07dnn',
    name: 'Bảng tổng hợp chi tiết vật liệu, dụng cụ, sản phẩm, hàng hóa (Mẫu số S07-DNN)',
    description:
      'Bảng tổng hợp giá trị từng mặt hàng của một tài khoản kho theo Thông tư 133/2016/TT-BTC.',
    file: 'bang-tong-hop-s07-dnn.docx',
    format: 'docx',
  },
  // An opening stock is no count: it prints on the application's standard sheet, one file for both regimes.
  {
    seedKey: 'stockReconciliation.opening',
    targetKind: 'document',
    targetKey: 'stockReconciliation',
    name: 'Phiếu nhập tồn đầu kỳ (mẫu in chuẩn)',
    description:
      'Phiếu nhập tồn đầu kỳ: đầu trang công ty, số và ngày, bảng mặt hàng theo kho với số lượng, đơn giá, thành tiền và dòng cộng.',
    file: 'openingStock-chuan.docx',
    format: 'docx',
    whenField: 'purpose',
    whenValue: 'openingStock',
  },
  {
    seedKey: 'tt133.b01a',
    targetKind: 'report',
    targetKey: 'tt133.b01a',
    name: 'B01a-DNN Báo cáo tình hình tài chính',
    description:
      'Mẫu số B 01a – DNN theo Thông tư 133/2016/TT-BTC (giả định hoạt động liên tục).',
    file: 'b01a-dnn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt133.b01b',
    targetKind: 'report',
    targetKey: 'tt133.b01b',
    name: 'B01b-DNN Báo cáo tình hình tài chính',
    description:
      'Mẫu số B 01b – DNN theo Thông tư 133/2016/TT-BTC (đáp ứng giả định hoạt động liên tục, có chia ngắn hạn và dài hạn).',
    file: 'b01b-dnn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt133.b01klt',
    targetKind: 'report',
    targetKey: 'tt133.b01klt',
    name: 'B01-DNNKLT Báo cáo tình hình tài chính',
    description:
      'Mẫu số B 01 – DNNKLT theo Thông tư 133/2016/TT-BTC (không đáp ứng giả định hoạt động liên tục).',
    file: 'b01-dnnklt.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt133.b01sn',
    targetKind: 'report',
    targetKey: 'tt133.b01sn',
    name: 'B01-DNSN Báo cáo tình hình tài chính',
    description:
      'Mẫu số B 01 – DNSN theo Thông tư 133/2016/TT-BTC (doanh nghiệp siêu nhỏ).',
    file: 'b01-dnsn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt133.b02sn',
    targetKind: 'report',
    targetKey: 'tt133.b02sn',
    name: 'B02-DNSN Báo cáo kết quả hoạt động kinh doanh',
    description:
      'Mẫu số B 02 – DNSN theo Thông tư 133/2016/TT-BTC (doanh nghiệp siêu nhỏ).',
    file: 'b02-dnsn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt133.b02',
    targetKind: 'report',
    targetKey: 'tt133.b02',
    name: 'B02-DNN Báo cáo kết quả hoạt động kinh doanh',
    description: 'Mẫu số B 02 – DNN theo Thông tư 133/2016/TT-BTC.',
    file: 'b02-dnn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt133.b03.indirect',
    targetKind: 'report',
    targetKey: 'tt133.b03',
    name: 'B03-DNN Báo cáo lưu chuyển tiền tệ (gián tiếp)',
    description:
      'Mẫu số B 03 – DNN theo Thông tư 133/2016/TT-BTC, phương pháp gián tiếp.',
    file: 'b03-dnn-gian-tiep.docx',
    format: 'docx',
    whenField: 'method',
    whenValue: 'indirect',
  },
  {
    seedKey: 'tt133.b03.direct',
    targetKind: 'report',
    targetKey: 'tt133.b03',
    name: 'B03-DNN Báo cáo lưu chuyển tiền tệ (trực tiếp)',
    description:
      'Mẫu số B 03 – DNN theo Thông tư 133/2016/TT-BTC, phương pháp trực tiếp.',
    file: 'b03-dnn-truc-tiep.docx',
    format: 'docx',
    whenField: 'method',
    whenValue: 'direct',
  },
  {
    seedKey: 'tt133.f01',
    targetKind: 'report',
    targetKey: 'tt133.f01',
    name: 'F01-DNN Bảng cân đối tài khoản',
    description:
      'Mẫu số F 01 – DNN theo Thông tư 133/2016/TT-BTC (Phụ lục 2, mục III), tài khoản cấp 1.',
    file: 'f01-dnn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt133.b09dnn',
    targetKind: 'report',
    targetKey: 'tt133.b09dnn',
    name: 'B09-DNN Bản thuyết minh Báo cáo tài chính',
    description:
      'Mẫu số B09 - DNN theo Thông tư 133/2016/TT-BTC; phần chữ và số nhập tay lấy từ bản thuyết minh đã lưu.',
    file: 'b09-dnn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt133.b09dnnklt',
    targetKind: 'report',
    targetKey: 'tt133.b09dnnklt',
    name: 'B09-DNNKLT Bản thuyết minh Báo cáo tài chính',
    description:
      'Mẫu số B09 - DNNKLT theo Thông tư 133/2016/TT-BTC; phần chữ và số nhập tay lấy từ bản thuyết minh đã lưu.',
    file: 'b09-dnnklt.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt133.b09dnsn',
    targetKind: 'report',
    targetKey: 'tt133.b09dnsn',
    name: 'B09-DNSN Bản thuyết minh Báo cáo tài chính',
    description:
      'Mẫu số B09 - DNSN theo Thông tư 133/2016/TT-BTC; phần chữ và số nhập tay lấy từ bản thuyết minh đã lưu.',
    file: 'b09-dnsn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt99.b09dn',
    targetKind: 'report',
    targetKey: 'tt99.b09dn',
    name: 'B09-DN Bản thuyết minh Báo cáo tài chính',
    description:
      'Mẫu số B 09 – DN theo Thông tư 99/2025/TT-BTC; phần chữ và số nhập tay lấy từ bản thuyết minh đã lưu.',
    file: 'b09-dn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt99.b09a',
    targetKind: 'report',
    targetKey: 'tt99.b09a',
    name: 'B09a-DN Bản thuyết minh Báo cáo tài chính chọn lọc',
    description:
      'Mẫu số B 09a – DN theo Thông tư 99/2025/TT-BTC (báo cáo tài chính giữa niên độ).',
    file: 'b09a-dn.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt99.b09dnklt',
    targetKind: 'report',
    targetKey: 'tt99.b09dnklt',
    name: 'B09-DNKLT Bản thuyết minh Báo cáo tài chính',
    description:
      'Mẫu số B 09 – DNKLT theo Thông tư 99/2025/TT-BTC; phần chữ và số nhập tay lấy từ bản thuyết minh đã lưu.',
    file: 'b09-dnklt.docx',
    format: 'docx',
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
    description:
      'Mẫu số B 03 – DN theo Thông tư 99/2025/TT-BTC, phương pháp gián tiếp.',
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
    description:
      'Mẫu số B 03 – DN theo Thông tư 99/2025/TT-BTC, phương pháp trực tiếp.',
    file: 'b03-dn-truc-tiep.docx',
    format: 'docx',
    whenField: 'method',
    whenValue: 'direct',
  },
  {
    seedKey: 'tt99.b01a',
    targetKind: 'report',
    targetKey: 'tt99.b01a',
    name: 'B01a-DN Báo cáo tình hình tài chính giữa niên độ (đầy đủ)',
    description: 'Mẫu số B 01a – DN theo Thông tư 99/2025/TT-BTC.',
    file: 'b01a-tt99.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt99.b02a',
    targetKind: 'report',
    targetKey: 'tt99.b02a',
    name: 'B02a-DN Báo cáo kết quả hoạt động kinh doanh giữa niên độ (đầy đủ)',
    description: 'Mẫu số B 02a – DN theo Thông tư 99/2025/TT-BTC.',
    file: 'b02a-tt99.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt99.b03a.indirect',
    targetKind: 'report',
    targetKey: 'tt99.b03a',
    name: 'B03a-DN Báo cáo lưu chuyển tiền tệ giữa niên độ (đầy đủ, gián tiếp)',
    description: 'Mẫu số B 03a – DN theo Thông tư 99/2025/TT-BTC.',
    file: 'b03a-tt99-gian-tiep.docx',
    format: 'docx',
    whenField: 'method',
    whenValue: 'indirect',
  },
  {
    seedKey: 'tt99.b03a.direct',
    targetKind: 'report',
    targetKey: 'tt99.b03a',
    name: 'B03a-DN Báo cáo lưu chuyển tiền tệ giữa niên độ (đầy đủ, trực tiếp)',
    description: 'Mẫu số B 03a – DN theo Thông tư 99/2025/TT-BTC.',
    file: 'b03a-tt99-truc-tiep.docx',
    format: 'docx',
    whenField: 'method',
    whenValue: 'direct',
  },
  {
    seedKey: 'tt99.b01b',
    targetKind: 'report',
    targetKey: 'tt99.b01b',
    name: 'B01b-DN Báo cáo tình hình tài chính giữa niên độ (tóm lược)',
    description: 'Mẫu số B 01b – DN theo Thông tư 99/2025/TT-BTC.',
    file: 'b01b-tt99.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt99.b02b',
    targetKind: 'report',
    targetKey: 'tt99.b02b',
    name: 'B02b-DN Báo cáo kết quả hoạt động kinh doanh giữa niên độ (tóm lược)',
    description: 'Mẫu số B 02b – DN theo Thông tư 99/2025/TT-BTC.',
    file: 'b02b-tt99.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt99.b03b',
    targetKind: 'report',
    targetKey: 'tt99.b03b',
    name: 'B03b-DN Báo cáo lưu chuyển tiền tệ giữa niên độ (tóm lược)',
    description: 'Mẫu số B 03b – DN theo Thông tư 99/2025/TT-BTC.',
    file: 'b03b-tt99.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt99.b01klt',
    targetKind: 'report',
    targetKey: 'tt99.b01klt',
    name: 'B01-DNKLT Báo cáo tình hình tài chính',
    description:
      'Mẫu số B 01 – DNKLT theo Thông tư 99/2025/TT-BTC (không đáp ứng giả định hoạt động liên tục).',
    file: 'b01-tt99-dnklt.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt99.b02klt',
    targetKind: 'report',
    targetKey: 'tt99.b02klt',
    name: 'B02-DNKLT Báo cáo kết quả hoạt động kinh doanh',
    description:
      'Mẫu số B 02 – DNKLT theo Thông tư 99/2025/TT-BTC (trình bày theo mẫu chung, Điều 24 khoản 3).',
    file: 'b02-tt99-dnklt.docx',
    format: 'docx',
  },
  {
    seedKey: 'tt99.b03klt.indirect',
    targetKind: 'report',
    targetKey: 'tt99.b03klt',
    name: 'B03-DNKLT Báo cáo lưu chuyển tiền tệ (gián tiếp)',
    description:
      'Mẫu số B 03 – DNKLT theo Thông tư 99/2025/TT-BTC, phương pháp gián tiếp.',
    file: 'b03-tt99-dnklt-gian-tiep.docx',
    format: 'docx',
    whenField: 'method',
    whenValue: 'indirect',
  },
  {
    seedKey: 'tt99.b03klt.direct',
    targetKind: 'report',
    targetKey: 'tt99.b03klt',
    name: 'B03-DNKLT Báo cáo lưu chuyển tiền tệ (trực tiếp)',
    description:
      'Mẫu số B 03 – DNKLT theo Thông tư 99/2025/TT-BTC, phương pháp trực tiếp.',
    file: 'b03-tt99-dnklt-truc-tiep.docx',
    format: 'docx',
    whenField: 'method',
    whenValue: 'direct',
  },
  {
    seedKey: 'balanceSheet.tree',
    targetKind: 'report',
    targetKey: 'balanceSheet',
    name: 'Bảng cân đối kế toán theo cây tài khoản',
    description:
      'Hai kỳ đầu của báo cáo đang xem. Mẫu tự sửa có thể dùng đến bốn kỳ (xem tab Thẻ dữ liệu).',
    file: 'bang-can-doi-ke-toan.docx',
    format: 'docx',
  },
  {
    seedKey: 'profitAndLoss.tree',
    targetKind: 'report',
    targetKey: 'profitAndLoss',
    name: 'Báo cáo kết quả kinh doanh theo cây tài khoản',
    description:
      'Hai kỳ đầu của báo cáo đang xem. Mẫu tự sửa có thể dùng đến bốn kỳ (xem tab Thẻ dữ liệu).',
    file: 'bao-cao-ket-qua-kinh-doanh.docx',
    format: 'docx',
  },
  {
    seedKey: 'cashFlow.tree',
    targetKind: 'report',
    targetKey: 'cashFlow',
    name: 'Báo cáo lưu chuyển tiền tệ theo loại tài khoản',
    description:
      'Hai kỳ đầu của báo cáo đang xem. Mẫu tự sửa có thể dùng đến bốn kỳ (xem tab Thẻ dữ liệu).',
    file: 'bao-cao-luu-chuyen-tien-te.docx',
    format: 'docx',
  },
];

export const SEED_TEMPLATES: readonly SeedTemplate[] = [
  ...HAND_MADE,
  ...DOCUMENT_SEEDS,
  ...RFQ_SEEDS,
  ...QUOTATION_SEEDS,
];

/** The bytes of a shipped template (`shipped-templates.ts`, written with the `.docx` files by `build-templates.ts`). */
export function shippedTemplate(file: string): Buffer {
  const encoded =
    SHIPPED_TEMPLATES[file] ??
    SHIPPED_DOCUMENT_TEMPLATES[file] ??
    SHIPPED_RFQ_TEMPLATES[file] ??
    SHIPPED_QUOTATION_TEMPLATES[file];
  if (encoded === undefined)
    throw new Error(
      `No shipped print template ${file}; run scripts/print/build-templates.ts.`,
    );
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
