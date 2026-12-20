/**
 * Ngưỡng, tỷ lệ và mức của luật có ngày hiệu lực (docs/design/loai-cong-ty-plan.md, mục 3.6). Dữ liệu thuần, không import dịch vụ.
 *
 * Mỗi dòng ghi số hiệu văn bản, điều khoản và dòng trong `storage/legal-sources/` (thư mục không commit) của câu nguyên văn. Mọi
 * số trong file này đã được đối chiếu từng dòng với văn bản gốc (xem báo cáo đợt 2). Số nào chưa tìm được nguyên văn thì KHÔNG nằm
 * ở đây. Seed `database/main/seeds/202612220310_legal_parameters.ts` giữ bản sao riêng của cùng danh sách (một seed không import mã
 * máy chủ); `tests/server/company-type-legal.test.ts` bắt hai bản lệch nhau.
 *
 * `effectiveFrom` là ngày văn bản bắt đầu áp dụng cho kỳ tính thuế hoặc năm tài chính, không phải ngày ký.
 */
export type LegalUnit = 'vnd' | 'percent' | 'count' | 'date';

export interface LegalRow {
  readonly key: string;
  /** `YYYY-MM-DD`. */
  readonly effectiveFrom: string;
  readonly numericValue: number | null;
  readonly textValue: string | null;
  readonly unit: LegalUnit;
  readonly sourceRef: string;
}

const NĐ80 =
  'Nghị định 80/2021/NĐ-CP Điều 5 khoản 1, hiệu lực 15/10/2021 (sieu-nho/nd80-2021-1.txt:337)';
const NĐ141_HO =
  'Nghị định 141/2026/NĐ-CP Điều 1 khoản 1 (ho-kinh-doanh/nd141-2026-1.txt:14) đổi "500 triệu đồng" thành "01 tỷ đồng" ở Nghị định 68/2026/NĐ-CP; hiệu lực 01/01/2026 theo Điều 3 (nd141-2026-1.txt:28)';
const LUAT109 =
  'Luật Thuế thu nhập cá nhân 109/2025/QH15, áp dụng từ kỳ tính thuế năm 2026 theo Điều 29 khoản 2 (ho-kinh-doanh/luat-tncn-109-2025-1.txt:229)';
const VBHN114_DATE =
  'ngày lấy từ hiệu lực của Luật 48/2024/QH15 theo VBHN114 (mua-hang/vbhn114-luat-gtgt.txt:7); Điều 18 khoản 1 "Luật này có hiệu lực thi hành từ ngày 01 tháng 7 năm 2025" (vbhn114-luat-gtgt.txt:241), chỉ khoản 25 Điều 5 và Điều 17 hiệu lực 01/01/2026 (khoản 2, :242), nên Điều 12 chịu ngày 01/07/2025';
const NĐ320 =
  'Nghị định 320/2025/NĐ-CP, áp dụng từ kỳ tính thuế TNDN năm 2025 theo điều khoản thi hành (mua-hang/nd320-2025-1.txt:746)';
const NĐ398 =
  'Nghị định 398/2026/NĐ-CP, áp dụng cho kỳ tính thuế năm 2026 và 2027, hiệu lực 29/10/2026 (ho-kinh-doanh/nd398-2026-xdcs.txt:91); đối chiếu với bản ký số của Văn phòng Chính phủ (ho-kinh-doanh/nd398-2026.signed.pdf, đọc từng trang ảnh: Điều 2 trang 1 đến 2, Điều 3 trang 3 đến 4, Điều 4 hiệu lực trang 4) và khớp với bản đăng lại của Cổng Chính phủ';

const row = (
  key: string,
  effectiveFrom: string,
  value: number | string,
  unit: LegalUnit,
  sourceRef: string,
): LegalRow => ({
  key,
  effectiveFrom,
  numericValue: typeof value === 'number' ? value : null,
  textValue: typeof value === 'string' ? value : null,
  unit,
  sourceRef,
});

const TY = 1_000_000_000;

/** The rows, in the order of the seed. */
export const LEGAL_SEED: readonly LegalRow[] = [
  // Doanh nghiệp siêu nhỏ: Nghị định 80/2021/NĐ-CP Điều 5 khoản 1.
  row(
    'micro.employeesMax',
    '2021-10-15',
    10,
    'count',
    `${NĐ80}; dòng 61 (nông, lâm, thuỷ sản, công nghiệp, xây dựng) và dòng 62 (thương mại, dịch vụ): "không quá 10 người" lao động có tham gia bảo hiểm xã hội bình quân năm`,
  ),
  row(
    'micro.revenueMax.production',
    '2021-10-15',
    3 * TY,
    'vnd',
    `${NĐ80}; dòng 61: lĩnh vực nông nghiệp, lâm nghiệp, thuỷ sản, công nghiệp và xây dựng, "tổng doanh thu của năm không quá 3 tỷ đồng"`,
  ),
  row(
    'micro.revenueMax.service',
    '2021-10-15',
    10 * TY,
    'vnd',
    `${NĐ80}; dòng 62: lĩnh vực thương mại và dịch vụ, "tổng doanh thu của năm không quá 10 tỷ đồng"`,
  ),
  row(
    'micro.capitalMax',
    '2021-10-15',
    3 * TY,
    'vnd',
    `${NĐ80}; dòng 61 và 62: "tổng nguồn vốn của năm không quá 3 tỷ đồng" ở cả hai nhóm lĩnh vực`,
  ),

  // Hộ kinh doanh: ngưỡng doanh thu không chịu thuế.
  row(
    'household.vatExemptRevenue',
    '2026-01-01',
    TY,
    'vnd',
    `Luật Thuế GTGT (VBHN114) Điều 5 khoản 25 "có doanh thu năm từ mức quy định của Chính phủ trở xuống" giao Chính phủ quy định mức (mua-hang/vbhn114-luat-gtgt.txt:67), hiệu lực 01/01/2026 (Điều 18 khoản 2, :242); Luật TNCN 109/2025/QH15 Điều 7 khoản 1 ghi 500 triệu và "Chính phủ trình Ủy ban Thường vụ Quốc hội điều chỉnh mức doanh thu" (ho-kinh-doanh/luat-tncn-109-2025-1.txt:99), nên mức 1 tỷ lấy từ Nghị định 141; Nghị định 68/2026/NĐ-CP Điều 3 khoản 1, "từ 500 triệu đồng trở xuống thuộc đối tượng không chịu thuế giá trị gia tăng" (ho-kinh-doanh/nd68-2026-1.txt:24), mức sửa bởi ${NĐ141_HO}`,
  ),
  row(
    'household.pitExemptRevenue',
    '2026-01-01',
    TY,
    'vnd',
    `Nghị định 68/2026/NĐ-CP Điều 4 khoản 1, "từ 500 triệu đồng trở xuống không phải nộp thuế thu nhập cá nhân" (ho-kinh-doanh/nd68-2026-1.txt:27), mức sửa bởi ${NĐ141_HO}. Luật 109/2025/QH15 Điều 7 khoản 1 vẫn ghi 500 triệu và giao điều chỉnh (luat-tncn-109-2025-1.txt:99); chưa tìm thấy nghị quyết điều chỉnh, mức 1 tỷ lấy từ Nghị định 141`,
  ),

  // Hộ kinh doanh: thuế thu nhập cá nhân tính trên thu nhập (Luật 109 Điều 7 khoản 2).
  row(
    'household.pit.profitTier1Max',
    '2026-01-01',
    3 * TY,
    'vnd',
    `${LUAT109}; Điều 7 khoản 2 điểm b, doanh thu "đến 03 tỷ đồng" (luat-tncn-109-2025-1.txt:102)`,
  ),
  row(
    'household.pit.profitTier2Max',
    '2026-01-01',
    50 * TY,
    'vnd',
    `${LUAT109}; Điều 7 khoản 2 điểm c, "trên 03 tỷ đồng đến 50 tỷ đồng" (luat-tncn-109-2025-1.txt:103)`,
  ),
  row(
    'household.pit.profitRate.tier1',
    '2026-01-01',
    15,
    'percent',
    `${LUAT109}; Điều 7 khoản 2 điểm b, "thuế suất 15%" (luat-tncn-109-2025-1.txt:102)`,
  ),
  row(
    'household.pit.profitRate.tier2',
    '2026-01-01',
    17,
    'percent',
    `${LUAT109}; Điều 7 khoản 2 điểm c, "thuế suất 17%" (luat-tncn-109-2025-1.txt:103)`,
  ),
  row(
    'household.pit.profitRate.tier3',
    '2026-01-01',
    20,
    'percent',
    `${LUAT109}; Điều 7 khoản 2 điểm d, "trên 50 tỷ đồng: thuế suất 20%" (luat-tncn-109-2025-1.txt:104)`,
  ),

  // Hộ kinh doanh: thuế thu nhập cá nhân nhân doanh thu vượt mức (Luật 109 Điều 7 khoản 3).
  row(
    'household.pit.revenueRate.goods',
    '2026-01-01',
    0.5,
    'percent',
    `${LUAT109}; Điều 7 khoản 3 điểm b, phân phối, cung cấp hàng hoá (luat-tncn-109-2025-1.txt:108)`,
  ),
  row(
    'household.pit.revenueRate.service',
    '2026-01-01',
    2,
    'percent',
    `${LUAT109}; Điều 7 khoản 3 điểm c, dịch vụ, xây dựng không bao thầu nguyên vật liệu (luat-tncn-109-2025-1.txt:109)`,
  ),
  row(
    'household.pit.revenueRate.rental',
    '2026-01-01',
    5,
    'percent',
    `${LUAT109}; Điều 7 khoản 3 điểm c, "Riêng hoạt động cho thuê tài sản, đại lý bảo hiểm, đại lý xổ số, đại lý bán hàng đa cấp: thuế suất 5%" (luat-tncn-109-2025-1.txt:109)`,
  ),
  row(
    'household.pit.revenueRate.production',
    '2026-01-01',
    1.5,
    'percent',
    `${LUAT109}; Điều 7 khoản 3 điểm d, sản xuất, vận tải, dịch vụ có gắn với hàng hoá, xây dựng có bao thầu nguyên vật liệu (luat-tncn-109-2025-1.txt:110)`,
  ),
  row(
    'household.pit.revenueRate.digital',
    '2026-01-01',
    5,
    'percent',
    `${LUAT109}; Điều 7 khoản 3 điểm đ, sản phẩm và dịch vụ nội dung thông tin số về giải trí, trò chơi điện tử, phim số, ảnh số, nhạc số, quảng cáo số (luat-tncn-109-2025-1.txt:111)`,
  ),
  row(
    'household.pit.revenueRate.other',
    '2026-01-01',
    1,
    'percent',
    `${LUAT109}; Điều 7 khoản 3 điểm e, hoạt động kinh doanh khác (luat-tncn-109-2025-1.txt:112)`,
  ),

  // Thuế GTGT trực tiếp theo tỷ lệ % trên doanh thu (Luật GTGT Điều 12 khoản 2 điểm b).
  row(
    'vat.directRate.goods',
    '2025-07-01',
    1,
    'percent',
    `Luật Thuế GTGT (VBHN114) Điều 12 khoản 2 điểm b1, phân phối, cung cấp hàng hoá (mua-hang/vbhn114-luat-gtgt.txt:163); ${VBHN114_DATE}`,
  ),
  row(
    'vat.directRate.service',
    '2025-07-01',
    5,
    'percent',
    `Luật Thuế GTGT (VBHN114) Điều 12 khoản 2 điểm b2, dịch vụ, xây dựng không bao thầu nguyên vật liệu (mua-hang/vbhn114-luat-gtgt.txt:164); ${VBHN114_DATE}`,
  ),
  row(
    'vat.directRate.production',
    '2025-07-01',
    3,
    'percent',
    `Luật Thuế GTGT (VBHN114) Điều 12 khoản 2 điểm b3, sản xuất, vận tải, dịch vụ có gắn với hàng hoá, xây dựng có bao thầu nguyên vật liệu (mua-hang/vbhn114-luat-gtgt.txt:165); ${VBHN114_DATE}`,
  ),
  row(
    'vat.directRate.other',
    '2025-07-01',
    2,
    'percent',
    `Luật Thuế GTGT (VBHN114) Điều 12 khoản 2 điểm b4, hoạt động kinh doanh khác (mua-hang/vbhn114-luat-gtgt.txt:166); ${VBHN114_DATE}`,
  ),

  // Doanh nghiệp: ngưỡng khấu trừ thuế GTGT.
  row(
    'company.vatDeductionRevenue',
    '2025-07-01',
    TY,
    'vnd',
    `Nghị định 181/2025/NĐ-CP Điều 21 khoản 1, "doanh thu hằng năm ... từ 01 tỷ đồng trở lên, trừ hộ, cá nhân sản xuất, kinh doanh", hiệu lực 01/07/2025 (mua-hang/nd181-2025-1.txt:282 và :458); Luật Thuế GTGT (VBHN114) Điều 11 khoản 2 điểm a (mua-hang/vbhn114-luat-gtgt.txt:148) và Điều 12 khoản 2 điểm a1, "dưới mức ngưỡng doanh thu 01 tỷ đồng" (vbhn114-luat-gtgt.txt:158); Nghị định 359/2025/NĐ-CP (bản ký số mua-hang/nd359-2025.signed.pdf, đọc cả 3 trang ảnh) chỉ bổ sung khoản 1b Điều 4 và bãi bỏ khoản 3 Điều 37, khoản 3 Điều 39 của Nghị định 181, không sửa Điều 21`,
  ),

  // Thuế thu nhập doanh nghiệp: Nghị định 320/2025/NĐ-CP Điều 11.
  row(
    'company.cit.rate.standard',
    '2025-01-01',
    20,
    'percent',
    `${NĐ320}; Điều 11 khoản 1 (mua-hang/nd320-2025-1.txt:411)`,
  ),
  row(
    'company.cit.rate.small',
    '2025-01-01',
    15,
    'percent',
    `${NĐ320}; Điều 11 khoản 2, doanh nghiệp có tổng doanh thu năm không quá 03 tỷ đồng (mua-hang/nd320-2025-1.txt:412)`,
  ),
  row(
    'company.cit.rate.medium',
    '2025-01-01',
    17,
    'percent',
    `${NĐ320}; Điều 11 khoản 3, "từ trên 03 tỷ đồng đến không quá 50 tỷ đồng" (mua-hang/nd320-2025-1.txt:413)`,
  ),
  row(
    'company.cit.smallMax',
    '2025-01-01',
    3 * TY,
    'vnd',
    `${NĐ320}; Điều 11 khoản 2 (mua-hang/nd320-2025-1.txt:412)`,
  ),
  row(
    'company.cit.mediumMax',
    '2025-01-01',
    50 * TY,
    'vnd',
    `${NĐ320}; Điều 11 khoản 3 (mua-hang/nd320-2025-1.txt:413)`,
  ),
  row(
    'company.cit.exemptRevenue',
    '2026-01-01',
    TY,
    'vnd',
    'Nghị định 141/2026/NĐ-CP Điều 2, khoản 15 mới của Điều 4 Nghị định 320/2025/NĐ-CP: thu nhập của doanh nghiệp "có tổng doanh thu năm từ 01 tỷ đồng trở xuống" (ho-kinh-doanh/nd141-2026-1.txt:22); hiệu lực 01/01/2026 theo Điều 3 (nd141-2026-1.txt:28)',
  ),

  // Thuế thu nhập doanh nghiệp tính theo tỷ lệ % trên doanh thu: Nghị định 320/2025/NĐ-CP Điều 12 khoản 4.
  row(
    'micro.cit.revenueBasisMax',
    '2025-01-01',
    3 * TY,
    'vnd',
    `${NĐ320}; Điều 12 khoản 4, "tổng doanh thu năm không quá 03 tỷ đồng ... không xác định được chi phí, thu nhập" (mua-hang/nd320-2025-1.txt:448)`,
  ),
  row(
    'micro.cit.revenueRate.goods',
    '2025-01-01',
    0.3,
    'percent',
    `${NĐ320}; Điều 12 khoản 4 điểm a, phân phối, cung cấp hàng hoá (mua-hang/nd320-2025-1.txt:449)`,
  ),
  row(
    'micro.cit.revenueRate.production',
    '2025-01-01',
    1.2,
    'percent',
    `${NĐ320}; Điều 12 khoản 4 điểm b, sản xuất, vận tải, dịch vụ có gắn với hàng hoá, xây dựng có bao thầu nguyên vật liệu (mua-hang/nd320-2025-1.txt:450)`,
  ),
  row(
    'micro.cit.revenueRate.service',
    '2025-01-01',
    1.5,
    'percent',
    `${NĐ320}; Điều 12 khoản 4 điểm c, dịch vụ (kể cả lãi tiền gửi, lãi tiền cho vay), xây dựng không bao thầu nguyên vật liệu (mua-hang/nd320-2025-1.txt:451)`,
  ),
  row(
    'micro.cit.revenueRate.rental',
    '2025-01-01',
    4,
    'percent',
    `${NĐ320}; Điều 12 khoản 4 điểm c, "Riêng hoạt động cho thuê tài sản, đại lý bảo hiểm, đại lý xổ số, đại lý bán hàng đa cấp: 4%" (mua-hang/nd320-2025-1.txt:451)`,
  ),
  row(
    'micro.cit.revenueRate.digital',
    '2025-01-01',
    4,
    'percent',
    `${NĐ320}; Điều 12 khoản 4 điểm d, sản phẩm và dịch vụ nội dung thông tin số (mua-hang/nd320-2025-1.txt:452)`,
  ),
  row(
    'micro.cit.revenueRate.other',
    '2025-01-01',
    0.5,
    'percent',
    `${NĐ320}; Điều 12 khoản 4 điểm đ, hoạt động khác (mua-hang/nd320-2025-1.txt:453)`,
  ),

  // Giảm 30% thuế thu nhập năm 2026 và 2027: Nghị định 398/2026/NĐ-CP Điều 2 và Điều 3.
  row(
    'relief.pit.percent',
    '2026-01-01',
    30,
    'percent',
    `${NĐ398}; Điều 2: "Giảm 30% số thuế thu nhập cá nhân phải nộp" (nd398-2026.signed.pdf trang 1 đến 2, bản đăng lại xdcs.txt:60)`,
  ),
  row(
    'relief.cit.percent',
    '2026-01-01',
    30,
    'percent',
    `${NĐ398}; Điều 3: "Giảm 30% số thuế thu nhập doanh nghiệp phải nộp" (nd398-2026-xdcs.txt:72)`,
  ),
  row(
    'relief.revenueMax',
    '2026-01-01',
    10 * TY,
    'vnd',
    `${NĐ398}; Điều 2 và Điều 3: doanh thu hằng năm "không quá 10 tỷ đồng" (nd398-2026.signed.pdf trang 1 đến 2, bản đăng lại xdcs.txt:60 và :72)`,
  ),
  row(
    'relief.lastTaxYear',
    '2026-01-01',
    2027,
    'count',
    `${NĐ398}; Điều 2 và Điều 3: "kỳ tính thuế năm 2026 và năm 2027" (nd398-2026.signed.pdf trang 1 đến 2, bản đăng lại xdcs.txt:60 và :72)`,
  ),

  // Thông tư 58/2026/TT-BTC: năm tài chính đầu tiên theo chế độ kế toán doanh nghiệp siêu nhỏ.
  row(
    'tt58.firstFiscalYearStart',
    '2026-07-01',
    '2026-07-01',
    'date',
    'Thông tư 58/2026/TT-BTC Điều 12 khoản 1, "áp dụng cho năm tài chính bắt đầu từ ngày hoặc sau ngày 01/7/2026" (sieu-nho/tt58-2026.txt:637)',
  ),
];

/** No row of this key applies on the date (no row at all, or the first starts later). */
export class LegalParameterMissing extends Error {
  constructor(
    readonly key: string,
    readonly onDate: string,
  ) {
    super(`No legal parameter "${key}" applies on ${onDate}.`);
    this.name = 'LegalParameterMissing';
  }
}

/** Anything with the three columns a lookup needs: the seed rows and the rows of the table alike. */
export interface LegalLookupRow {
  readonly key: string;
  readonly effectiveFrom: string;
  readonly numericValue: number | null;
  readonly textValue: string | null;
}

/** The row of `key` with the greatest `effectiveFrom` not after `onDate` (`YYYY-MM-DD`), or undefined. */
export function legalRow<T extends LegalLookupRow>(
  rows: readonly T[],
  key: string,
  onDate: string,
): T | undefined {
  let found: T | undefined;
  for (const candidate of rows)
    if (
      candidate.key === key &&
      candidate.effectiveFrom <= onDate &&
      (!found || candidate.effectiveFrom > found.effectiveFrom)
    )
      found = candidate;
  return found;
}

/** The number of `key` on `onDate`; throws {@link LegalParameterMissing} instead of guessing. */
export function legalNumber(
  rows: readonly LegalLookupRow[],
  key: string,
  onDate: string,
): number {
  const found = legalRow(rows, key, onDate);
  if (!found || found.numericValue === null)
    throw new LegalParameterMissing(key, onDate);
  return found.numericValue;
}

/** The text (a date) of `key` on `onDate`. */
export function legalText(
  rows: readonly LegalLookupRow[],
  key: string,
  onDate: string,
): string {
  const found = legalRow(rows, key, onDate);
  if (!found || found.textValue === null)
    throw new LegalParameterMissing(key, onDate);
  return found.textValue;
}

/** The first row of `key` that starts after `onDate`: a law passed but not yet in force (Thông tư 58 before 01/07/2026). */
export function legalUpcoming<T extends LegalLookupRow>(
  rows: readonly T[],
  key: string,
  onDate: string,
): T | undefined {
  let found: T | undefined;
  for (const candidate of rows)
    if (
      candidate.key === key &&
      candidate.effectiveFrom > onDate &&
      (!found || candidate.effectiveFrom < found.effectiveFrom)
    )
      found = candidate;
  return found;
}
