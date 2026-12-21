/** 销售第 6 轮：计税行业组（增值税法第 12 条第 2 款）和经营地点。 */

export const types = {
  taxIndustryGroup: '计税行业组',
  businessLocation: '经营地点',
};

export const common = {
  taxIndustryGroup: '计税行业组',
  businessLocation: '经营地点',
};

export const catalogs = {
  taxIndustryGroup: {
    title: '计税行业组',
    description: '增值税法第 12 条第 2 款的四个行业组，以及每组按生效日期的计税比例。',
    new: '添加行业组',
    newTitle: '新行业组',
    emptyTitle: '暂无行业组',
    emptyText: '安装时已创建法律规定的四个组。',
  },
  businessLocation: {
    title: '经营地点',
    description: '公司的销售地点：总部、分支、门店。销售发票记录销售地点。',
    new: '添加地点',
    newTitle: '新地点',
    emptyTitle: '暂无地点',
    emptyText: '添加地点以便写入销售发票。',
    codeHint: '暂无文件规定此代码的格式，因此该栏可自由填写。请填写电子发票系统为该地点分配的代码。',
  },
};

export const fields = {
  taxIndustryGroup: '计税行业组',
  taxKind: '税种',
  taxIndustryRate: '比例（%）',
  effectiveFrom: '生效日期',
  province: '省、市',
  isHead: '是总部',
  tcEinvoiceCode: '电子发票地点代码',
  openedOn: '开业日期',
  closedOn: '停业日期',
};

export const lines = {
  taxRates: '按生效日期的比例',
};

export const options = {
  taxKind: {
    vat: '增值税',
    pit: '个人所得税',
  },
};

export const groups = {
  salesSetup: '设置',
};

export const errors = {
  SALES_LOCATION_ONE_HEAD: '只能有一个总部。不得添加第二个，也不得删除、停用或取消唯一总部的标记。',
  SALES_LOCATION_CLOSED: '地点 {{location}} 在发票日期未营业。',
  SALES_TAX_GROUP_REQUIRED: '{{item}}：不拆分税额的发票需要选择计税行业组。',
  SALES_TAX_RATE_DUPLICATE: '该税种在该日期已有一个比例。',
};
