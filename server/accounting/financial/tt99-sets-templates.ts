import type { TemplateRowSeed, TemplateSeed } from './template-types.js';
import { TT99_TEMPLATES } from './tt99-templates.js';

/**
 * B01-DNKLT, the financial position of an enterprise that does not meet the going concern assumption (Thông tư 99/2025, Phụ lục IV;
 * tests/fixtures/circulars/tt99/b01-dnklt.json). The circular (mục 2, phần B, điểm 2) makes it from B01-DN: no short and long term
 * (2.1a), no provision lines because provisions are written off the assets themselves (2.1b, 2.2), and every other line is the
 * short-term and the long-term line of B01-DN added together (2.3). So each line here is the sum of the lines of B01-DN it names,
 * which this template carries as hidden rows (`h_dn_…`) with their own sources, and the two statements cannot read an account
 * differently. A balance left on a provision account, or on 412 or 413 which this form has no line for, shows as a difference in
 * the hidden check row.
 *
 * B02-DNKLT and B03-DNKLT have no layout of their own: Điều 24 khoản 3 prints them on the forms of B02-DN and B03-DN, so they run
 * those templates.
 */
type Part =
  { readonly merge: readonly string[] } | { readonly sum: readonly string[] };
/** The lines of B01-DN (by code) that one line adds together. */
const merge = (codes: readonly string[]): Part => ({ merge: codes });
/** The lines of this form (by code) that a total adds. */
const sum = (codes: readonly string[]): Part => ({ sum: codes });

const LINES: readonly (readonly [
  code: string,
  name: string,
  level: number,
  bold: boolean,
  part: Part,
])[] = [
  [
    '100',
    'A - TÀI SẢN',
    0,
    true,
    sum(['110', '120', '130', '140', '150', '160', '170', '180', '190']),
  ],
  [
    '110',
    'I. Tiền và các khoản tương đương tiền',
    1,
    true,
    sum(['111', '112']),
  ],
  ['111', '1. Tiền', 2, false, merge(['111'])],
  ['112', '2. Các khoản tương đương tiền', 2, false, merge(['112'])],
  [
    '120',
    'II. Đầu tư tài chính',
    1,
    true,
    sum(['121', '122', '123', '124', '125']),
  ],
  ['121', '1. Chứng khoán kinh doanh', 2, false, merge(['121'])],
  [
    '122',
    '2. Đầu tư nắm giữ đến ngày đáo hạn',
    2,
    false,
    merge(['123', '265']),
  ],
  ['123', '3. Đầu tư vào công ty con', 2, false, merge(['261'])],
  [
    '124',
    '4. Đầu tư vào công ty liên doanh, liên kết',
    2,
    false,
    merge(['262']),
  ],
  ['125', '5. Đầu tư góp vốn vào đơn vị khác', 2, false, merge(['125', '263'])],
  [
    '130',
    'III. Các khoản phải thu',
    1,
    true,
    sum(['131', '132', '133', '134', '135', '136', '137']),
  ],
  ['131', '1. Phải thu của khách hàng', 2, false, merge(['131', '211'])],
  ['132', '2. Trả trước cho người bán', 2, false, merge(['132', '212'])],
  ['133', '3. Vốn kinh doanh ở đơn vị trực thuộc', 2, false, merge(['213'])],
  ['134', '4. Phải thu nội bộ', 2, false, merge(['133', '214'])],
  [
    '135',
    '5. Phải thu theo tiến độ hợp đồng xây dựng',
    2,
    false,
    merge(['134']),
  ],
  ['136', '6. Phải thu khác', 2, false, merge(['135', '215'])],
  ['137', '7. Tài sản thiếu chờ xử lý', 2, false, merge(['137'])],
  ['140', 'IV. Hàng tồn kho', 1, true, merge(['141', '251', '273'])],
  ['150', 'V. Tài sản cố định', 1, true, sum(['151', '152', '153'])],
  ['151', '1. Tài sản cố định hữu hình', 2, false, merge(['221'])],
  ['152', '2. Tài sản cố định thuê tài chính', 2, false, merge(['224'])],
  ['153', '3. Tài sản cố định vô hình', 2, false, merge(['227'])],
  ['160', 'VI. Tài sản sinh học', 1, true, sum(['161', '162', '163'])],
  ['161', '1. Súc vật nuôi cho sản phẩm định kỳ', 2, false, merge(['231'])],
  [
    '162',
    '2. Súc vật nuôi lấy sản phẩm một lần',
    2,
    false,
    merge(['151', '236']),
  ],
  [
    '163',
    '3. Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần',
    2,
    false,
    merge(['152', '237']),
  ],
  ['170', 'VI. Bất động sản đầu tư', 1, true, merge(['240'])],
  ['180', 'VII. Chi phí xây dựng cơ bản dở dang', 1, true, merge(['252'])],
  [
    '190',
    'VIII. Tài sản khác',
    1,
    true,
    sum(['191', '192', '193', '194', '195', '196']),
  ],
  ['191', '1. Chi phí chờ phân bổ', 2, false, merge(['161', '271'])],
  ['192', '2. Thuế GTGT được khấu trừ', 2, false, merge(['162'])],
  [
    '193',
    '3. Thuế và các khoản khác phải thu Nhà nước',
    2,
    false,
    merge(['163']),
  ],
  [
    '194',
    '4. Giao dịch mua bán lại trái phiếu Chính phủ',
    2,
    false,
    merge(['164']),
  ],
  ['195', '5. Tài sản thuế thu nhập hoãn lại', 2, false, merge(['272'])],
  ['196', '6. Tài sản khác', 2, false, merge(['165', '274'])],
  [
    '300',
    'B - NỢ PHẢI TRẢ',
    0,
    true,
    sum([
      '311',
      '312',
      '313',
      '314',
      '315',
      '316',
      '317',
      '318',
      '319',
      '320',
      '321',
      '322',
      '323',
      '324',
      '325',
      '326',
      '327',
      '328',
      '329',
      '330',
    ]),
  ],
  ['311', '1. Phải trả người bán', 2, false, merge(['311', '331'])],
  ['312', '2. Người mua trả tiền trước', 2, false, merge(['312', '332'])],
  ['313', '3. Phải trả về cổ tức, lợi nhuận', 2, false, merge(['313'])],
  [
    '314',
    '4. Thuế và các khoản phải nộp Nhà nước',
    2,
    false,
    merge(['314', '333']),
  ],
  ['315', '5. Phải trả người lao động', 2, false, merge(['315'])],
  ['316', '6. Chi phí phải trả', 2, false, merge(['316', '334'])],
  ['317', '7. Phải trả nội bộ về vốn kinh doanh', 2, false, merge(['335'])],
  ['318', '8. Phải trả nội bộ khác', 2, false, merge(['317', '336'])],
  [
    '319',
    '9. Phải trả theo tiến độ hợp đồng xây dựng',
    2,
    false,
    merge(['318']),
  ],
  ['320', '10. Doanh thu chờ phân bổ', 2, false, merge(['319', '337'])],
  ['321', '11. Phải trả khác', 2, false, merge(['320', '338'])],
  ['322', '12. Vay và nợ thuê tài chính', 2, false, merge(['321', '339'])],
  ['323', '13. Trái phiếu chuyển đổi', 2, false, merge(['340'])],
  ['324', '14. Cổ phiếu ưu đãi', 2, false, merge(['341'])],
  ['325', '15. Thuế thu nhập hoãn lại phải trả', 2, false, merge(['342'])],
  ['326', '16. Dự phòng phải trả', 2, false, merge(['322', '343'])],
  ['327', '17. Quỹ khen thưởng, phúc lợi', 2, false, merge(['323'])],
  ['328', '18. Quỹ phát triển khoa học và công nghệ', 2, false, merge(['344'])],
  ['329', '19. Quỹ bình ổn giá', 2, false, merge(['324'])],
  [
    '330',
    '20. Giao dịch mua bán lại trái phiếu Chính phủ',
    2,
    false,
    merge(['325']),
  ],
  [
    '400',
    'C - VỐN CHỦ SỞ HỮU',
    0,
    true,
    sum(['411', '412', '413', '414', '415', '416', '417', '418']),
  ],
  ['411', '1. Vốn góp của chủ sở hữu', 2, false, merge(['411'])],
  [
    '411a',
    '- Cổ phiếu phổ thông có quyền biểu quyết',
    3,
    false,
    merge(['411a']),
  ],
  ['411b', '- Cổ phiếu ưu đãi', 3, false, merge(['411b'])],
  ['412', '2. Thặng dư vốn', 2, false, merge(['412'])],
  ['413', '3. Quyền chọn chuyển đổi trái phiếu', 2, false, merge(['413'])],
  ['414', '4. Vốn khác của chủ sở hữu', 2, false, merge(['414'])],
  ['415', '5. Cổ phiếu mua lại của chính mình (*)', 2, false, merge(['415'])],
  ['416', '6. Quỹ đầu tư phát triển', 2, false, merge(['418'])],
  ['417', '7. Quỹ khác thuộc vốn chủ sở hữu', 2, false, merge(['419'])],
  ['418', '8. Lợi nhuận sau thuế chưa phân phối', 2, false, merge(['420'])],
  [
    '418a',
    '- LNST chưa phân phối lũy kế đến cuối kỳ trước',
    3,
    false,
    merge(['420a']),
  ],
  ['418b', '- LNST chưa phân phối kỳ này', 3, false, merge(['420b'])],
  [
    '440',
    'TỔNG CỘNG NGUỒN VỐN (440 = 300 + 400)',
    0,
    true,
    sum(['300', '400']),
  ],
];

const going = TT99_TEMPLATES.find((template) => template.key === 'B01')!;
const OWN_CHECK = 'check_balance';
const taken = going.rows.filter((row) => row.referenceCode !== OWN_CHECK);
const names = new Set(taken.map((row) => row.referenceCode));
/** The reference code of a row of B01-DN as this template carries it. */
const hidden = (code: string): string => `h_dn_${code}`;
const carried: TemplateRowSeed[] = taken.map((row) => ({
  ...row,
  referenceCode: hidden(row.referenceCode),
  displayName: '',
  hiddenCalculation: true,
  hideWhenEmpty: false,
  includeInCharts: false,
  ...(row.dataSource === 'calculatedAmount' && row.calculationFormula
    ? {
        calculationFormula: row.calculationFormula.replace(/\w+/gu, (word) =>
          names.has(word) ? hidden(word) : word,
        ),
      }
    : {}),
}));

const line = ([code, name, level, bold, part]: (typeof LINES)[number]) => ({
  referenceCode: `ms_${code}`,
  displayName: name,
  indentationLevel: level,
  dataSource: 'calculatedAmount' as const,
  boldText: bold,
  italicText: false,
  hiddenCalculation: false,
  hideWhenEmpty: level > 0,
  reverseSign: false,
  // The two totals of the form are the figures of the summary above the table.
  includeInCharts: code === '100' || code === '440',
  calculationFormula:
    'merge' in part
      ? part.merge.map((from) => hidden(`ms_${from}`)).join('+')
      : part.sum.map((from) => `ms_${from}`).join('+'),
});

export const TT99_B01KLT: TemplateSeed = {
  templateName: 'TT99 B01-DNKLT Báo cáo tình hình tài chính',
  reportType: 'balanceSheet',
  columnLayout: 'asAt',
  compareDefault: 'openingOfYear',
  negativeStyle: 'parentheses',
  key: 'B01KLT',
  rows: [
    ...LINES.map(line),
    ...carried,
    {
      ...going.rows.find((row) => row.referenceCode === OWN_CHECK)!,
      calculationFormula: 'ms_100-ms_440',
    },
  ],
};

/** The templates of the other basis, beside `TT99_TEMPLATES`. */
export const TT99_SET_TEMPLATES: readonly TemplateSeed[] = [TT99_B01KLT];

/** The lines of B01-DN each line of B01-DNKLT adds, for the compare script and the tests. */
export const TT99_B01KLT_MERGED: Readonly<Record<string, readonly string[]>> =
  Object.fromEntries(
    LINES.flatMap(([code, , , , part]) =>
      'merge' in part ? [[code, part.merge]] : [],
    ),
  );
