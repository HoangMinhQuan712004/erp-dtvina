/** B10 的中文：会计期间、期末结转凭证、期末余额、不可变总账；英文见 `en-US.ts`。 */

export const errors = {
  ACCOUNTING_PERIOD_DATES: '开始日期不能晚于结束日期。',
  ACCOUNTING_PERIOD_FUTURE:
    '会计期间不能结束于未来，请选择不晚于今天的结束日期。',
  ACCOUNTING_PERIOD_OVERLAP: '该期间与另一会计期间重叠，请修改日期。',
  ACCOUNTING_PERIOD_DOCUMENT_TYPE: '这不是会计期间可以关闭的单据类型。',
  ACCOUNTING_PERIOD_CLOSED_DOCUMENT:
    '该日期在已关闭的会计期间内，无法保存单据。请联系持有该期间豁免角色的人。',
  ACCOUNTING_PERIOD_CLOSED: '该日期在已关闭的会计期间内，不能创建或作废分录。',
  ACCOUNTING_PCV_DATES: '期间开始日期晚于结束日期。',
  ACCOUNTING_PCV_START_DATE:
    '期间必须从最近已结转期间的次日或会计年度首日开始。',
  ACCOUNTING_PCV_PREVIOUS_NOT_COMPLETED: '上一张结转凭证仍在处理，请等待完成。',
  ACCOUNTING_PCV_PREVIOUS_NOT_CLOSED: '上一会计年度尚未结转，请先结转。',
  ACCOUNTING_PCV_LATER_EXISTS: '存在更晚的结转凭证，请先作废它。',
  ACCOUNTING_PCV_CLOSING_ACCOUNT:
    '结转科目必须是负债或权益科目，不能是科目组，也不能被冻结。',
  ACCOUNTING_PCV_CLOSING_ACCOUNT_CURRENCY: '结转科目必须使用公司本位币。',
  ACCOUNTING_PCV_NOT_PROCESSABLE: '结转凭证在当前状态下无法处理。',
  ACCOUNTING_PERIOD_CLOSING_BOOKS:
    '账簿已由期末结转凭证关闭至该日期，不能添加或修改该日期及以前的分录。',
  ACCOUNTING_PERIOD_CLOSING_OPENING: '已结转期间后，不能再添加期初分录。',
  ACCOUNTING_IMMUTABLE_DELETE: '启用不可变总账后，不能删除已作废单据的分录。',
  ACCOUNTING_IMMUTABLE_REPOST_DELETE:
    '启用不可变总账后，重新过账不能删除已作废的分录。',
};

export const catalogType = '会计期间';
export const catalogFields = {
  startDate: '开始日期',
  endDate: '结束日期',
  exemptedRole: '豁免角色',
  documentType: '单据类型',
  closed: '已关闭',
};
export const catalogLines = { closedDocuments: '关闭的单据' };

export const periodClosingVoucher = {
  title: '期末结转凭证',
  fields: {
    transactionDate: '过账日期',
    fiscalYear: '会计年度',
    closingAccountHead: '结转科目',
    stockValueDifference: '库存价值差异',
    remarks: '备注',
    gleProcessingStatus: '处理状态',
    errorMessage: '错误',
    periodEndDate: '期间结束日期',
    periodStartDate: '期间开始日期',
  },
  options: {
    gleProcessingStatus: {
      inProgress: '处理中',
      completed: '已完成',
      failed: '失败',
    },
  },
  followUps: {
    runClosing: '写入结转分录',
    finishCancel: '完成作废',
  },
};
