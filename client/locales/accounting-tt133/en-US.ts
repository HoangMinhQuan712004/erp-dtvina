/** Circular 133/2016 report words (screens): menu, form names, summary cards, the note on the accounting regime. */

export const financial = {
  tt133: {
    group: 'Circular 133',
    b01a: {
      menu: 'B01a Financial position',
      title: 'B01a-DNN Statement of financial position',
    },
    b01b: {
      menu: 'B01b Financial position',
      title: 'B01b-DNN Statement of financial position',
    },
    b01klt: {
      menu: 'B01 Financial position (not a going concern)',
      title: 'B01-DNNKLT Statement of financial position',
    },
    b01sn: {
      menu: 'B01 Financial position (micro enterprise)',
      title: 'B01-DNSN Statement of financial position',
    },
    b02sn: {
      menu: 'B02 Profit or loss (micro enterprise)',
      title: 'B02-DNSN Statement of profit or loss',
    },
    b02: {
      menu: 'B02 Profit or loss',
      title: 'B02-DNN Statement of profit or loss',
    },
    b03: {
      menu: 'B03 Cash flows',
      title: 'B03-DNN Statement of cash flows',
    },
    f01: {
      menu: 'F01 Trial balance',
      title: 'F01-DNN Trial balance',
      year: 'Fiscal year',
      number: 'Account number',
      name: 'Account name',
      opening: 'Opening balance',
      period: 'Movement in the period',
      closing: 'Closing balance',
      debit: 'Debit',
      credit: 'Credit',
      total: 'Total',
      empty: 'No figures in this fiscal year yet.',
      unbalanced: 'Debit and credit of the {{pair}} columns are not equal.',
    },
    summary: {
      b01a: { ms_200: 'Total assets', ms_500: 'Total capital' },
      b01b: { ms_300: 'Total assets', ms_600: 'Total capital' },
      b01klt: { ms_200: 'Total assets', ms_500: 'Total capital' },
      b01sn: { ms_200: 'Total assets', ms_500: 'Total capital' },
      b02sn: {
        ms_01: 'Net revenue',
        ms_05: 'Profit before tax',
        ms_07: 'Profit after tax',
      },
      b02: {
        ms_10: 'Net revenue',
        ms_20: 'Gross profit',
        ms_50: 'Profit before tax',
        ms_60: 'Profit after tax',
      },
      b03: {
        ms_20: 'Cash from operations',
        ms_30: 'Cash from investing',
        ms_40: 'Cash from financing',
        ms_70: 'Closing cash',
      },
    },
    chartNote:
      'The accounting regime (Circular 99 or 133) follows the chart of accounts, so it can change only while there are no entries.',
  },
};

export const errors = {
  ACCOUNTING_REPORT_FRAMEWORK_MISMATCH:
    'The company keeps its books under the other accounting regime, so this report does not exist for it.',
  ACCOUNTING_REPORT_BASIS_MISMATCH:
    'The fiscal year of this period is reported on another basis, so this statement does not exist for it (a micro enterprise year uses B01-DNSN, a year that is not a going concern uses B01-DNNKLT).',
};
