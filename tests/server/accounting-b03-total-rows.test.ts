import { describe, expect, it } from 'vitest';
import { TT133_TEMPLATES } from '../../server/accounting/financial/tt133-templates.js';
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
