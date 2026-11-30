/** 处理订阅（process_subscription.json）的文字：按记账日期运行订阅的单据。参见 `vi-VN.ts`。 */

/** `accounting.processSubscription`。 */
export const processSubscription = {
  title: '处理订阅',
  fields: {
    postingDate: '记账日期',
    subscription: '订阅',
  },
  new: '新增处理订阅',
  newTitle: '新建处理订阅',
  created: '已创建处理订阅',
  createFailed: '无法创建处理订阅',
  infoTab: '信息',
  cancelNote: '作废处理订阅不会撤销它已开具的发票；需要时请逐张作废发票。',
  save: '保存草稿',
  saveApprove: '保存并审批',
};
