/** B14 words (screens): journal entry template, auto repeat, subscription plan and subscription; wired in `catalogs` and `accounting.recurring`. */

export const catalogScreens = {
  journalEntryTemplate: {
    title: '日记账凭证模板',
    description:
      '为重复出现的凭证预设的科目行。在日记账凭证上点“从模板”即可快速填写。',
    new: '添加模板',
    newTitle: '新建日记账凭证模板',
    emptyTitle: '还没有日记账凭证模板',
    emptyText: '添加带常用科目行的模板，然后在日记账凭证上选用。',
  },
  autoRepeat: {
    title: '自动重复',
    description:
      '按日程自动复制已审核的日记账凭证或付款单：每日、每周、每月、每季或每年。',
    new: '添加自动重复',
    newTitle: '新建自动重复',
    emptyTitle: '还没有自动重复',
    emptyText:
      '打开已审核的日记账凭证或付款单，在菜单中选择“定期重复”来设置日程。',
    groups: {
      schedule: '日程',
      assignment: '分配',
      notification: '通知',
    },
  },
  subscriptionPlan: {
    title: '订阅方案',
    description: '服务方案的价格和计费周期。订阅可选一个或多个方案。',
    new: '添加方案',
    newTitle: '新建订阅方案',
    emptyTitle: '还没有订阅方案',
    emptyText: '添加带价格和计费周期的方案，然后在订阅中选用。',
    groups: {
      dimensions: '核算维度',
    },
  },
  subscription: {
    title: '订阅',
    description: '定期收费合同：每个周期按所选方案自动开具销售或采购发票。',
    new: '添加订阅',
    newTitle: '新建订阅',
    emptyTitle: '还没有订阅',
    emptyText: '为客户或供应商添加订阅，发票会按周期自动开具。',
    groups: {
      period: '期间',
      tax: '税',
      discount: '折扣',
      dimensions: '核算维度',
    },
  },
};

export const catalogGroups = {
  accountingTemplates: '模板',
  accountingAutomation: '自动化',
};

export const recurring = {
  paymentRequest: { plans: '订阅方案', plan: '方案', qty: '数量' },
  listLabel: '列表',
  template: {
    button: '从模板',
    noun: '模板',
    failed: '无法用此模板填写。',
  },
  repeatMenu: {
    add: '定期重复',
    view: '查看自动重复',
  },
  repeatDialog: {
    ok: '确定',
    need: '必填。',
    created: '已为此单据创建自动重复',
    failed: '无法创建自动重复。',
  },
  autoRepeat: {
    failedTitle: '最近一次运行失败',
    scheduleStopped: '自动重复已关闭',
    scheduleEmpty: '没有即将到来的日期',
    scheduleStoppedText: '重新开启自动重复即可查看计划日期。',
    scheduleEmptyText: '请检查开始日期、结束日期和频率。',
    scheduleTab: '计划日期',
    runsTab: '运行记录',
    scheduleNumber: '次序',
    scheduleDate: '创建日期',
    scheduleNoEnd: '没有结束日期，仅显示接下来的日期。',
    runDate: '日期',
    runResult: '结果',
    runDocumentColumn: '单据',
    runDocument: '打开单据',
    runReason: '原因',
    runsEmpty: '还没有运行记录',
    runsEmptyText: '自动运行的记录会显示在这里。',
    runStatus: {
      created: '已创建',
      failed: '失败',
      claimed: '处理中',
      skipped: '已跳过',
    },
  },
  subscription: {
    to: '至',
    currentPeriod: '当前周期',
    nextPeriod: '下一周期',
    actions: '操作',
    process: '获取更新',
    forceFetch: '立即获取更新',
    cancel: '取消订阅',
    restart: '重新启动',
    keep: '不取消',
    confirmEyebrow: '订阅',
    cancelAsk: '取消此订阅？',
    cancelText: '订阅将停止开具新发票，已开具的发票保留。之后可重新启动。',
    restartAsk: '重新启动此订阅？',
    restartText: '订阅将从当前周期起继续开具发票。',
    busy: '订阅正在处理，请几分钟后再试。',
    done: {
      process: '已获取更新',
      forceFetch: '已立即获取更新',
      cancel: '订阅已取消',
      restart: '订阅已重新启动',
    },
    failed: '无法执行此操作。',
    invoicesTab: '发票',
    invoiceNumber: '发票',
    invoicePeriod: '周期',
    invoiceDue: '到期日',
    invoiceTotal: '合计',
    invoiceOutstanding: '未付',
    invoiceStatus: '状态',
    draftInvoice: '草稿发票',
    owes: '未付 {{amount}}',
    invoicesEmpty: '还没有发票',
    invoicesEmptyText: '到达开票周期后，订阅的发票会显示在这里。',
  },
};
