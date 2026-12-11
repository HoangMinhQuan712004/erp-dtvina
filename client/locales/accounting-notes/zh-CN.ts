/** 财务报表附注（B09）的中文文案：目录与填写、查看界面；见 `en-US.ts`。 */

export const catalogTypes = { financialNote: '财务报表附注' };

export const catalogFields = {
  fiscalYear: '会计年度',
  noteForm: '附注表样',
  noteState: '状态',
  finalizedAt: '定稿时间',
  finalizedById: '定稿人',
  noteVersion: '修改次数',
};

export const catalogOptions = {
  noteForm: {
    b09dnn: 'B09-DNN',
    b09dnnklt: 'B09-DNNKLT',
    b09dnsn: 'B09-DNSN',
    b09dn: 'B09-DN',
    b09dnklt: 'B09-DNKLT',
    b09aq1: 'B09a-DN 中期，第I季度',
    b09aq2: 'B09a-DN 中期，第II季度',
    b09aq3: 'B09a-DN 中期，第III季度',
    b09aq4: 'B09a-DN 中期，第IV季度',
  },
  noteState: { draft: '编制中', final: '已定稿' },
};

export const catalogScreens = {
  financialNote: {
    title: '财务报表附注',
    description:
      '各会计年度的附注（B09），按当年报表口径选用表样。数字取自总账；文字和总账没有的数字由编制人填写。',
    new: '编制附注',
    newTitle: '编制附注',
    emptyTitle: '还没有附注',
    emptyText: '选择会计年度，编制第一份附注。',
  },
};

export const screen = {
  hints: {
    noLender:
      '由于借款科目上有分录未填写出借方，需手工填写。将借款科目类型设为“应付”并在每笔分录上选择出借方后，数字将自动从账簿读取。',
  },
  exportExcel: '导出 Excel',
  tab: '附注',
  state: { draft: '编制中', final: '已定稿' },
  finalize: '定稿',
  reopen: '重新打开',
  finalizeAsk: '定稿这份附注？',
  finalizeText:
    '数字将被保留，不能再修改。本年定稿的附注是下一年附注“年初”和“上年”两栏的来源。',
  reopenAsk: '重新打开这份附注？',
  reopenText: '附注回到“编制中”，可以修改。已引用本附注的下一年附注需要复核。',
  eyebrow: '附注',
  keep: '保持不变',
  cancel: '关闭',
  unit: '计量单位：越南盾',
  fromLedger: '“年初”和“上年”两栏取自总账。',
  fromPriorNote: '“年初”和“上年”两栏取自上一年已定稿的附注。',
  typed: '手填',
  typedName: '项目名称',
  textPlaceholder: '填写内容',
  amountPlaceholder: '填写数字',
  saving: '正在保存',
  saved: '已保存',
  finalized: '附注已定稿。',
  reopened: '附注已重新打开。',
  checkTitle: '附注数字与报表不一致',
  checkLine: '{{label}}（{{column}}）：附注 {{note}}，报表 {{statement}}',
  loadFailed: '无法加载附注。',
  failed: '保存失败，请重试。',
  stale: '附注刚被他人修改，已重新加载，请重新填写刚才的修改。',
  empty: '该表样没有内容。',
  noName: '（未命名）',
};
