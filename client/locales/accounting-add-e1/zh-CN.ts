/** add-e1: the small fields ERPNext's masters have (include in gross, priority and estimated cost, the container flag and coordinates, the symbol and common code of a unit, the number format of a currency). */

export const catalogFields = {
  includeInGross: '计入毛利',
  priority: '优先级',
  estimatedCosting: '预计成本',
  isContainer: '是容器',
  latitude: '纬度',
  longitude: '经度',
  symbol: '符号',
  commonCode: '通用代码',
};

export const catalogOptions = {
  priority: {
    low: '低',
    medium: '中',
    high: '高',
  },
};

export const currencyFields = {
  numberFormat: '数字格式',
};

/** The formats are the same text in every language. */
export const currencyOptions = {
  numberFormat: {
    commaDot2: '#,###.##',
    dotComma2: '#.###,##',
    spaceDot2: '# ###.##',
    spaceComma2: '# ###,##',
    apostropheDot2: "#'###.##",
    commaSpaceDot2: '#, ###.##',
    indian: '#,##,###.##',
    commaDot3: '#,###.###',
    dot0: '#.###',
    comma0: '#,###',
  },
};

/** The Actions menu of an account's form (account.js). */
export const accountActions = {
  menu: '操作',
  merge: '合并科目',
  rename: '更新科目名称 / 编号',
  toGroup: '转为科目组',
  toLedger: '转为非科目组',
  failed: '无法完成更改，请重试。',
  mergeTitle: '合并到现有科目',
  mergeAction: '合并',
  mergeText:
    '{{account}} 将被删除，您选择的科目会取代它，并接收其分录和下级科目。此操作无法撤销。',
  into: '保留的科目',
  noun: '科目',
  intoRequired: '请选择要合并到的科目。',
  merged: '科目已合并。',
  renameTitle: '更新科目编号 / 名称',
  renameAction: '更新',
  accountName: '科目名称',
  accountNumber: '科目编号',
  nameRequired: '请输入科目名称。',
  renamed: '科目已更新。',
  convertedToGroup: '该科目已转为科目组。',
  convertedToLedger: '该科目已不再是科目组。',
};
