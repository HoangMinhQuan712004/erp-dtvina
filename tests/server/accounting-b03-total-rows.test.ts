import { describe, expect, it } from 'vitest';
import { TT133_TEMPLATES } from '../../server/accounting/financial/tt133-templates.js';
import { TT133_SET_TEMPLATES } from '../../server/accounting/financial/tt133-sets-templates.js';
import { TT99_TEMPLATES } from '../../server/accounting/financial/tt99-templates.js';

/**
 * The name of a total row of the cash-flow statement carries its formula as the circular prints it (the owner's order 2026-12-15: legal
 * text is checked line by line). TT133 B03-DNN: Công báo 1105+1106, "(50 = 20 + 30 + 40)" and "(70 = 50 + 60 + 61)", spaces around each
 * sign. TT99 B03-DN: the Ministry's signed PDF prints "(50 = 20+30+40)" and "(70 = 50+60+61)" (fixtures `tests/fixtures/circulars/tt99`,
 * checked by eye on the page image); the Công báo text layer has spaces there, a source difference left to the owner.
 */
const nameOf = (
  templates: readonly {
    templateName: string;
    rows: readonly { referenceCode: string; displayName: string }[];
  }[],
  template: string,
  code: string,
): string[] =>
  templates
    .filter((t) => t.templateName === template)
    .flatMap((t) =>
      t.rows.filter((r) => r.referenceCode === code).map((r) => r.displayName),
    );

describe('B03 total rows carry the circular formula in their name', () => {
  const T133 = (m: string): string =>
    `TT133 B03-DNN Báo cáo lưu chuyển tiền tệ (phương pháp ${m})`;
  const T99 = (m: string): string =>
    `TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp ${m})`;

  it('TT133 direct', () => {
    expect(nameOf(TT133_TEMPLATES, T133('trực tiếp'), 'ms_50')).toEqual([
      'Lưu chuyển tiền thuần trong kỳ (50 = 20 + 30 + 40)',
    ]);
    expect(nameOf(TT133_TEMPLATES, T133('trực tiếp'), 'ms_70')).toEqual([
      'Tiền và tương đương tiền cuối kỳ (70 = 50 + 60 + 61)',
    ]);
  });
  it('TT133 indirect', () => {
    expect(nameOf(TT133_TEMPLATES, T133('gián tiếp'), 'ms_70')).toEqual([
      'Tiền và tương đương tiền cuối kỳ (70 = 50 + 60 + 61)',
    ]);
  });
  it('TT99 direct and indirect (signed PDF spelling)', () => {
    for (const m of ['trực tiếp', 'gián tiếp']) {
      expect(nameOf(TT99_TEMPLATES, T99(m), 'ms_50')).toEqual([
        'Lưu chuyển tiền thuần trong kỳ (50 = 20+30+40)',
      ]);
      expect(nameOf(TT99_TEMPLATES, T99(m), 'ms_70')).toEqual([
        'Tiền và tương đương tiền cuối kỳ (70 = 50+60+61)',
      ]);
    }
  });
});

/**
 * TT133 B01 and B02 total rows carry the formula the circular prints under the name (Công báo 1103+1104, checked line by line, owner
 * 2026-12-15): 20 rows, every character as printed. B02-DNN code 10 keeps the form's own spacing "(10= 01- 02)".
 */
describe('TT133 B01 and B02 total rows carry the circular formula in their name', () => {
  const ALL = [...TT133_TEMPLATES, ...TT133_SET_TEMPLATES];
  const EXPECTED: Record<string, Record<string, string>> = {
    'B01a-DNN': {
      '200': 'TỔNG CỘNG TÀI SẢN (200 = 110 + 120 + 130 + 140 + 150 + 160 + 170 + 180)',
      '500': 'TỔNG CỘNG NGUỒN VỐN (500 = 300 + 400)',
    },
    'B01b-DNN': {
      '100': 'A. TÀI SẢN NGẮN HẠN (100 = 110 + 120 + 130 + 140 + 150)',
      '200': 'B. TÀI SẢN DÀI HẠN (200 = 210 + 220 + 230 + 240 + 250 + 260)',
      '300': 'TỔNG CỘNG TÀI SẢN (300 = 100 + 200)',
      '400': 'C. NỢ PHẢI TRẢ (400 = 410 + 420)',
      '500': 'D. VỐN CHỦ SỞ HỮU (500 = 511 + 512 + 513 + 514 + 515 + 516 + 517)',
      '600': 'TỔNG CỘNG NGUỒN VỐN (600 = 400 + 500)',
    },
    'B01-DNNKLT': {
      '200': 'TỔNG CỘNG TÀI SẢN (200 = 110 + 120 + 130 + 140 + 150 + 160 + 170)',
      '500': 'TỔNG CỘNG NGUỒN VỐN (500 = 300 + 400)',
    },
    'B01-DNSN': {
      '200': 'TỔNG CỘNG TÀI SẢN (200 = 110 + 120 + 130 + 140 + 150 + 160)',
      '500': 'TỔNG CỘNG NGUỒN VỐN (500 = 300 + 400)',
    },
    'B02-DNN': {
      '10': '3. Doanh thu thuần về bán hàng và cung cấp dịch vụ (10= 01- 02)',
      '20': '5. Lợi nhuận gộp về bán hàng và cung cấp dịch vụ (20 = 10 - 11)',
      '30': '9. Lợi nhuận thuần từ hoạt động kinh doanh (30 = 20 + 21 - 22 - 24)',
      '40': '12. Lợi nhuận khác (40 = 31 - 32)',
      '50': '13. Tổng lợi nhuận kế toán trước thuế (50 = 30 + 40)',
      '60': '15. Lợi nhuận sau thuế thu nhập doanh nghiệp (60 = 50 - 51)',
    },
    'B02-DNSN': {
      '05': '5. Lợi nhuận kế toán trước thuế (05 = 01 - 02 - 03 + 04)',
      '07': '7. Lợi nhuận sau thuế thu nhập doanh nghiệp (07 = 05 - 06)',
    },
  };
  it('has exactly the 20 rows of the circular', () => {
    expect(
      Object.values(EXPECTED).reduce((n, m) => n + Object.keys(m).length, 0),
    ).toBe(20);
  });
  for (const [form, rows] of Object.entries(EXPECTED)) {
    it(`TT133 ${form}`, () => {
      const template = `TT133 ${form} `;
      for (const [code, name] of Object.entries(rows)) {
        const found = ALL.filter((t) => t.templateName.startsWith(template)).flatMap(
          (t) =>
            t.rows
              .filter((r) => r.referenceCode === `ms_${code}`)
              .map((r) => r.displayName),
        );
        expect(found, `${form} ${code}`).toEqual([name]);
      }
    });
  }
});
