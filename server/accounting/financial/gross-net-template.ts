import { TT99_TEMPLATES } from './tt99-templates.js';
import type { TemplateSeed } from './template-types.js';

/**
 * R16, the gross and net profit report (docs/design/accounting-fields/gd2-bao-cao.md 9.5). ERPNext `gross_and_net_profit_report`
 * marks the accounts "included in gross"; erp2 does not add that flag but takes the TT99 B02 groups (net revenue `ms_10` minus the cost
 * of goods `ms_11` is the gross profit `ms_20`), so there is one definition of the gross profit. The template is the B02 rows with
 * two names changed and two summary rows added, run by the same engine with the same period filters; it is seeded with the TT99 set
 * and may be edited like any other template.
 */
const b02 = TT99_TEMPLATES.find((template) => template.key === 'B02')!;

const RENAME: Readonly<Record<string, string>> = {
  ms_20: '5. Lãi gộp (20 = 10 - 11)',
  ms_60: '18. Lãi ròng sau thuế (60 = 50 - 51 - 52)',
};

const SUMMARY = {
  indentationLevel: 0,
  dataSource: 'calculatedAmount' as const,
  boldText: true,
  italicText: false,
  hiddenCalculation: false,
  hideWhenEmpty: false,
  reverseSign: false,
};

export const GROSS_NET_TEMPLATE: TemplateSeed = {
  templateName: 'Lãi gộp và lãi ròng',
  reportType: 'profitAndLoss',
  columnLayout: 'period',
  compareDefault: 'priorYear',
  negativeStyle: 'parentheses',
  key: 'GROSSNET',
  rows: [
    ...b02.rows
      .filter((row) => !/^(check|h_check)/u.test(row.referenceCode ?? ''))
      .map((row) =>
        row.referenceCode && RENAME[row.referenceCode]
          ? { ...row, displayName: RENAME[row.referenceCode]! }
          : row,
      ),
    {
      ...SUMMARY,
      referenceCode: 'gn_other_income',
      displayName:
        'Thu nhập khác (hoạt động tài chính, bất động sản đầu tư, khác)',
      calculationFormula: 'ms_21 + ms_22 + ms_31',
    },
    {
      ...SUMMARY,
      referenceCode: 'gn_other_expense',
      displayName: 'Chi phí khác (tài chính, bán hàng, quản lý, khác, thuế)',
      calculationFormula: 'ms_23 + ms_25 + ms_26 + ms_32 + ms_51 + ms_52',
    },
    {
      ...SUMMARY,
      referenceCode: 'gn_net',
      displayName: 'Lãi ròng (lãi gộp + thu nhập khác - chi phí khác)',
      calculationFormula: 'ms_20 + gn_other_income - gn_other_expense',
    },
  ],
};
