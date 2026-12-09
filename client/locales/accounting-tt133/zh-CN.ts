/** 第133号通知报表用语（界面）：菜单、报表名称、摘要卡片、会计制度说明。 */

export const financial = {
  tt133: {
    group: '第133号通知',
    b01a: {
      menu: 'B01a 财务状况',
      title: 'B01a-DNN 财务状况表',
    },
    b01b: {
      menu: 'B01b 财务状况',
      title: 'B01b-DNN 财务状况表',
    },
    b01klt: {
      menu: 'B01 财务状况（非持续经营）',
      title: 'B01-DNNKLT 财务状况表',
    },
    b01sn: {
      menu: 'B01 财务状况（微型企业）',
      title: 'B01-DNSN 财务状况表',
    },
    b02sn: {
      menu: 'B02 经营成果（微型企业）',
      title: 'B02-DNSN 经营成果表',
    },
    b02: {
      menu: 'B02 经营成果',
      title: 'B02-DNN 经营成果表',
    },
    b03: {
      menu: 'B03 现金流量',
      title: 'B03-DNN 现金流量表',
    },
    f01: {
      menu: 'F01 科目余额表',
      title: 'F01-DNN 科目余额表',
      year: '会计年度',
      number: '科目编号',
      name: '科目名称',
      opening: '期初余额',
      period: '本期发生额',
      closing: '期末余额',
      debit: '借',
      credit: '贷',
      total: '合计',
      empty: '本会计年度尚无数据。',
      unbalanced: '{{pair}}的借方和贷方不相等。',
    },
    summary: {
      b01a: { ms_200: '资产总计', ms_500: '资本总计' },
      b01b: { ms_300: '资产总计', ms_600: '资本总计' },
      b01klt: { ms_200: '资产总计', ms_500: '资本总计' },
      b01sn: { ms_200: '资产总计', ms_500: '资本总计' },
      b02sn: { ms_01: '净收入', ms_05: '税前利润', ms_07: '税后利润' },
      b02: {
        ms_10: '营业净收入',
        ms_20: '毛利',
        ms_50: '税前利润',
        ms_60: '税后利润',
      },
      b03: {
        ms_20: '经营活动现金',
        ms_30: '投资活动现金',
        ms_40: '筹资活动现金',
        ms_70: '期末现金',
      },
    },
    chartNote:
      '会计制度（第99号或第133号通知）跟随科目表，因此只有在没有分录时才能更改。',
  },
};

export const errors = {
  ACCOUNTING_REPORT_FRAMEWORK_MISMATCH:
    '公司采用另一种会计制度，因此没有这张报表。',
  ACCOUNTING_REPORT_BASIS_MISMATCH:
    '该期间所属会计年度采用另一种报表基础，因此没有此报表（微型企业年度使用 B01-DNSN，非持续经营年度使用 B01-DNNKLT）。',
};
