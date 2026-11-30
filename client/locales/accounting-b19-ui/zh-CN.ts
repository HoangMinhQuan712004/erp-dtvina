/** U-B19 界面文字：递延收入与费用；服务端的字段、错误与通知文字在 `accounting-b19`。参见 `vi-VN.ts`。 */

/** `accounting.deferred`。 */
export const deferred = {
  schedule: {
    period: '期间',
    amount: '金额',
    journal: '会计凭证',
  },
  process: {
    new: '添加摊销运行',
    newTitle: '新建摊销运行',
    created: '已创建摊销运行',
    createFailed: '无法创建摊销运行',
    infoTab: '信息',
    cancelNote: '取消摊销运行会冲回它已入账的期间，之后的运行会重新入账。',
    save: '保存草稿',
    saveApprove: '保存并审核',
  },
  run: {
    failed: '无法读取运行结果，请重新打开。',
    invoice: '发票',
    item: '物料',
    bookingsTitle: '已入账期间',
    emptyTitle: '尚无入账期间',
    emptyText: '此次运行没有入账任何期间。',
  },
};
