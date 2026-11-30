/** 系统设置 › 会计 中“公司”和“设置”两个标签页的中文文案；结构见 `vi-VN.ts`。 */

const accountChange =
  '只有保存之后新建的单据才使用新科目。已过账的单据和旧余额仍留在旧科目。已有自己设置的客户、供应商、商品分类不受影响。';

export const company = {
  groups: {
    deferred: {
      title: '跨期摊销',
      short: '跨期摊销',
      description: '物料及其分组未设置科目时使用的递延科目。',
    },
    assets: {
      title: '固定资产',
      short: '固定资产',
      description: '固定资产的折旧、处置和在建工程科目。',
    },
    budget: {
      title: '预算',
      short: '预算',
      description: '可审批超预算凭证的角色。',
    },
    foreign: {
      title: '外币',
      short: '外币',
      description: '汇兑损益科目、自动重估和默认财务账簿。',
    },
    general: {
      title: '基本信息',
      short: '基本信息',
      description: '印在单据上的名称和税号；币种和默认成本中心。',
    },
    credit: {
      title: '往来账款',
      short: '往来账款',
      description: '客户、供应商没有单独设置时使用的科目和额度。',
    },
    income: {
      title: '收入和费用',
      short: '收入和费用',
      description: '商品、商品分类没有单独设置科目时使用的科目。',
    },
    money: {
      title: '资金',
      short: '资金',
      description: '收付款单据上预先填好的科目。',
    },
    rounding: {
      title: '尾差',
      short: '尾差',
      description: '借方合计与贷方合计因四舍五入相差几分时，尾差记在这里。',
    },
    advance: {
      title: '预付款和核销',
      short: '预付款、核销',
      description: '预收预付款如何记账，以及与发票核销的日期。',
    },
  },
  labels: {
    defaultDeferredRevenueAccount: '递延收入科目',
    defaultDeferredExpenseAccount: '递延费用科目',
    accumulatedDepreciationAccount: '累计折旧科目',
    depreciationExpenseAccount: '折旧费用科目',
    depreciationCostCenter: '折旧成本中心',
    capitalWorkInProgressAccount: '在建工程科目',
    assetReceivedButNotBilled: '已收未开票资产科目',
    disposalGainAccount: '处置收入科目 (711)',
    disposalLossAccount: '处置费用科目 (811)',
    exceptionBudgetApproverRole: '可超预算的角色',
    exchangeGainAccount: '汇兑收益科目',
    exchangeLossAccount: '汇兑损失科目',
    unrealizedExchangeGainLossAccount: '未实现汇兑损益科目',
    defaultFinanceBook: '默认财务账簿',
    autoExchangeRateRevaluation: '自动创建汇率重估单',
    autoErrFrequency: '频率',
    submitErrJv: '自动审核重估分录',
    costCenter: '成本中心',
    defaultReceivableAccount: '应收账款科目',
    defaultPayableAccount: '应付账款科目',
    creditLimit: '信用额度',
    paymentTerms: '付款条款模板',
    defaultIncomeAccount: '收入科目',
    defaultExpenseAccount: '销货成本科目',
    defaultDiscountAccount: '付款折扣科目',
    defaultCashAccount: '库存现金科目',
    defaultBankAccount: '银行存款科目',
    defaultAdvanceReceivedAccount: '预收账款科目',
    defaultAdvancePaidAccount: '预付账款科目',
  },
  hints: {
    defaultDeferredRevenueAccount: '服务提供前已收的款项，在摊销转入收入前存放于此。',
    defaultDeferredExpenseAccount: '服务使用前已付的款项，在摊销转入费用前存放于此。',
    accumulatedDepreciationAccount: '资产类别未单独设置时使用 (214)。',
    depreciationExpenseAccount: '资产类别未单独设置时使用 (6274, 6414…)。',
    depreciationCostCenter: '资产卡未单独设置时承担折旧。',
    capitalWorkInProgressAccount: '存放尚未投入使用资产的建造、安装成本 (241)。',
    assetReceivedButNotBilled: '存放已收到但发票未到的资产价值。',
    disposalGainAccount: '记录出售、处置资产所得。',
    disposalLossAccount: '记录出售、处置资产时的剩余价值。',
    exceptionBudgetApproverRole: '拥有此角色的人仍可审批超出“停止”预算的凭证，只会收到警告。',
    exchangeGainAccount: '收入或费用类。收付款汇率与发票汇率不同时记入收益。',
    exchangeLossAccount: '收入或费用类。收付款汇率与发票汇率不同时记入损失。',
    unrealizedExchangeGainLossAccount: '收入或费用类。期末重估余额时记入差额。',
    defaultFinanceBook: '查看者未选账簿时报表使用此账簿。',
    autoExchangeRateRevaluation: '每期期末系统自动重估外币余额。',
    autoErrFrequency: '自动创建的周期：每天、每周或每月。',
    submitErrJv: '开启后，自动重估生成的分录直接审核。',
    companyName: '印在每张单据上。',
    taxId: '印在发票和税务报表上。',
    defaultCurrency: '账簿本位币。其他币种的单据会折算为此币种。',
    costCenter: '单据没有选成本中心时使用。',
    defaultReceivableAccount: '“应收”类型、“资产”大类的明细科目。',
    defaultPayableAccount: '“应付”类型、“负债”大类的明细科目。',
    creditLimit: '客户没有单独额度时使用。留空表示不限。',
    paymentTerms: '发票默认的付款计划。',
    defaultIncomeAccount: '“收入”大类下的明细科目。',
    defaultExpenseAccount: '“费用”大类下的明细科目。',
    defaultDiscountAccount: '费用大类。客户提前付款时给的折扣。',
    writeOffAccount: '费用大类。记录收不回的欠款。',
    bankChargesAccount: '费用大类。转账时银行收的手续费。',
    defaultCashAccount: '“现金”类型的明细科目。',
    defaultBankAccount: '“银行”类型的明细科目。',
    roundOffAccount: '收入或费用大类。',
    roundOffCostCenter: '承担尾差的成本中心。',
    roundOffForOpening: '“期初尾差”类型，负债大类。',
    bookAdvancePaymentsInSeparatePartyAccount:
      '开启后，预付款不直接冲减应收应付，而是放在单独科目里，直到核销。',
    defaultAdvanceReceivedAccount: '“应收”类型，负债大类。',
    defaultAdvancePaidAccount: '“应付”类型，资产大类。',
    reconcileOnAdvancePaymentDate: '按预付款的日期核销，而不是按发票日期。',
    reconciliationTakesEffectOn: '预付款与发票核销时分录使用的日期。',
  },
  revealAdvance: '因为开启了“预付款记入单独科目”才显示。',
  currencyName: '越南盾',
  frequency: { daily: '每天', weekly: '每周', monthly: '每月' },
  financeBookNoun: '财务账簿',
  unit: 'VND',
  types: {
    receivable: '应收',
    payable: '应付',
    cash: '现金',
    bank: '银行',
    roundOffForOpening: '期初尾差',
    accumulatedDepreciation: '累计折旧',
    depreciation: '折旧',
    capitalWorkInProgress: '在建工程',
    assetReceivedButNotBilled: '已收货未开票资产',
  },
  roots: {
    asset: '资产',
    liability: '负债',
    equity: '所有者权益',
    income: '收入',
    expense: '费用',
  },
  byType: '{{names}}类型',
  byRoot: '{{names}}大类',
  savedAccount: '从现在起新建的单据使用 {{account}}。已过账的单据保持不变。',
  filterNote: '{{what}}，仅明细科目',
  footerNote: '汇总科目不能选。',
  noChoices: '系统里还没有{{what}}的科目，所以这个字段暂时不能选。',
  noChoicesOpen: '打开科目表',
  noChoicesAfter: '并给一个科目设置{{how}}。',
  noCostCenters: '系统里还没有成本中心，所以这个字段暂时不能选。',
  noCostCentersOpen: '打开成本中心目录',
  noTemplates: '还没有启用中的付款条款模板，所以这个字段暂时不能选。',
  noTemplatesOpen: '打开付款条款模板目录',
  justFilled: '刚填入',
  unset: '未设置',
  footerIndex:
    '共 {{count}} 项。锁账日期在“锁账”标签页，科目表模板在“科目表”标签页。',
};

export const settings = {
  groupDescriptions: {
    deferred: '预收收入和预付费用如何自动记入各期。',
    assets: '每月折旧任务如何运行，以及失败时通知谁。',
    currency: '过期汇率与汇兑损益日期。',
    subscription: '订阅何时算未付，以及期中换方案如何计费。',
    bank: '将银行交易与账簿凭证匹配：往来方匹配、规则和转账。',
    invoicing: '开具、作废发票和过账时的检查。',
    taxes: '税额如何加入单据，以及如何取整。',
    credit: '谁可以超出信用额度，以及是否拦截逾期客户。',
    reports: '总账如何记录，报表如何读取。',
    reconcile: '在后台自动核销付款和发票。',
  },
  groupShort: {
    deferred: '跨期摊销',
    assets: '固定资产',
    currency: '外币',
    subscription: '订阅',
    bank: '银行对账',
    reconcile: '自动核销',
    invoicing: '发票、付款',
    taxes: '税',
    credit: '额度、逾期',
    reports: '账簿和报表',
  },
  footerIndex: '共 {{count}} 项。适用于所有会计单据。',
  taxSource: {
    label: '自动给单据加税',
    hint: '选一个来源，两个来源不能同时开启。',
    item: {
      label: '按商品的税率模板',
      description: '每个商品带自己的税率。',
    },
    charges: {
      label: '按销售、采购税模板',
      description: '整张单据用一个税模板。',
    },
    none: {
      label: '不自动加',
      description: '由制单人自己填税行。',
    },
  },
  roundingMethod: {
    label: '金额取整方式',
    hint: '计算税、折扣和零头时的取整方式。',
    bankers: {
      label: '取最近的偶数',
      description: '恰好一半时取偶数：2.5 变成 2。',
    },
    commercial: {
      label: '商业取整',
      description: '恰好一半时总是进位：2.5 变成 3。',
    },
  },
  revealOverdue: '因为开启了“客户逾期时拦截销售发票”才显示。',
  ageing: {
    label: '默认账龄区间',
    hint: '递增的天数界限，用于账龄报表。',
    mark: '界限 {{n}}',
    add: '+ 界限',
    remove: '删除界限 {{n}}',
    first: '0 到 {{to}}',
    between: '{{from}} 到 {{to}}',
    over: '超过 {{from}} 天',
    invalid:
      '界限必须是递增的天数，例如 30, 60, 90, 120。界限 {{n}} 没有大于前一个。',
    empty: '至少输入一个界限。',
  },
  deferredBasis: {
    days: { label: '按天数', description: '每月按服务天数落在该月的比例取得金额。' },
    months: { label: '按月数', description: '每月按服务月数平均取得金额。' },
  },
  postingDate: {
    invoice: { label: '发票日期', description: '汇兑损益分录取发票日期。' },
    payment: { label: '付款日期', description: '汇兑损益分录取付款日期。' },
    reconciliationDate: { label: '核销日期', description: '汇兑损益分录取核销日期。' },
  },
  revealStale: '因“允许使用过期汇率”已关闭而显示。',
  revealSubmitJournal: '因“通过会计凭证入账”已开启而显示。',
  remarksUnit: '字符',
  secondsUnit: '秒',
  minutesUnit: '分钟',
  queueUnit: '张',
  daysUnit: '天',
  immutable: {
    title: '开启不可变总账？',
    body: '从现在起，作废单据不会删除原分录，而是在作废日期添加冲销分录。以后关闭不会改变已写入的分录，但之后作废的单据将不再保留全部痕迹。',
    keep: '暂不开启',
    ok: '开启',
  },
  labels: {
    allowStale: '允许使用过期汇率',
    staleDays: '过期天数',
    exchangeGainLossPostingDate: '汇兑损益记账日期',
    allowMultiCurrencyInvoicesAgainstSinglePartyAccount: '允许多币种发票使用单一往来科目',
    subscriptionGracePeriod: '到期后宽限天数',
    subscriptionCancelAfterGrace: '宽限期过后取消订阅',
    automaticallyProcessDeferredAccountingEntry: '自动入账到期的摊销期间',
    bookDeferredEntriesBasedOn: '按以下方式分摊金额',
    bookDeferredEntriesViaJournalEntry: '通过会计凭证入账',
    submitJournalEntries: '自动审核摊销会计凭证',
    bookAssetDepreciationEntryAutomatically: '每月自动计提折旧',
    calculateDeprUsingTotalDays: '按总天数计算折旧',
    roleToNotifyOnDepreciationFailure: '折旧失败时通知的角色',
    subscriptionProrate: '换方案时按比例计费',
    previewMode: '保存草稿时检查分录',
  },
  rowHints: {
    allowStale: '开启后，单据取不晚于其日期的最近一条已存汇率，无论多旧。',
    staleDays: '早于此天数的汇率被忽略；若开启外部汇率源，则重新查询。',
    exchangeGainLossPostingDate: '仅适用于普通收付款。',
    allowMultiCurrencyInvoicesAgainstSinglePartyAccount: '允许外币发票记入公司本位币的往来科目。',
    subscriptionGracePeriod:
      '发票逾期超过此天数，订阅变为未付，范围 0 到 365。',
    subscriptionCancelAfterGrace:
      '开启后，未付超过宽限期的订阅会自动取消，而不是一直保持未付。',
    automaticallyProcessDeferredAccountingEntry: '开启：每月结束时系统自动入账刚结束的月份；关闭：由会计创建“摊销运行”单据。',
    bookDeferredEntriesBasedOn: '把发票金额分摊到服务期间各月的方式。',
    bookDeferredEntriesViaJournalEntry: '开启：每期生成一张会计凭证；关闭：直接记入总账并关联发票。',
    submitJournalEntries: '开启：摊销会计凭证立即审核；关闭：保留为草稿供复核。',
    bookAssetDepreciationEntryAutomatically: '开启：每月末系统自动计提所有资产卡的折旧；关闭：由会计手工计提。',
    calculateDeprUsingTotalDays: '开启：每期按该期实际天数分摊；关闭：各期均等。',
    roleToNotifyOnDepreciationFailure: '持有该角色的人在自动折旧失败时收到通知。',
    subscriptionProrate: '期中换方案时，新方案按本期剩余天数计费。',
    previewMode: '保存草稿时试生成分录并立即报错，不会过账。',
    roundRowWiseTax: '先对每行的税取整，再相加。',
    bookTaxDiscountLoss: '客户提前付款的减免中，税的部分单独列出。',
    creditController: '拥有此角色的人可以开超出额度的发票。',
    roleAllowedToBypassOverdueBilling: '拥有此角色的人仍可开发票。',
    showBalanceInCoa: '科目表多一列余额。',
    mergeSimilarAccountHeads: '只适用于记账凭证和付款单据。',
    defaultAgeingRange: '递增的天数界限，用于账龄报表。',
    generalLedgerRemarksLength: '0 表示不限。',
    receivablePayableRemarksLength: '0 表示不限。',
    ignoreAccountClosingBalance: '报表读取整个总账，而不是结转凭证的关账余额。',
    enableAccountingDimensions:
      '仅在启用后单据才显示维度和项目字段；总账始终保留已记账的维度。',
    disableIncludeDimensions: '总账打开时不带维度列；每个人仍可重新打开。',
    pcvJobTimeout: '某一天超过这么多秒仍未完成，就由其他进程接手。',
    autoReconcilePayments:
      '开启后，已审批的自动核销单会在后台把付款与发票配对。运行期间不能对同一往来方手工核销。',
    autoReconciliationJobTrigger: '系统启动等待中核销单的间隔，1 到 59 分钟。',
    reconciliationQueueSize: '每次检查最多启动这么多张，5 到 100。',
    enablePartyMatching:
      '开启后，银行交易的建议会把银行所记往来方的凭证排在前面。',
    enableFuzzyMatching:
      '开启后，对账单中的往来方还会按相似名称查找，不只是完全相同的名称。',
    automaticallyRunRulesOnUnreconciledTransactions:
      '开启后，导入对账单后规则会自动对其中未匹配的交易运行。',
    transferMatchDays:
      '你自己两个银行账户之间的转账，在对方交易位于此天数内时被匹配，范围 0 到 365。',
    repostAllowedTypes:
      '只有这些类型可以在重新过账单中选择，审批后也只能修改这些类型的维度。',
    checkSupplierInvoiceUniqueness: '拒绝同一供应商已有的采购发票号。',
    unlinkPaymentOnCancellationOfInvoice:
      '作废发票时，与它关联的付款解除关联。',
    confirmBeforeResettingPostingDate: '单据自动把记账日期改为今天之前先询问。',
    enableDiscountsAndMargin: '允许在每个商品行填写折扣和毛利率。',
    enableDiscountAccounting: '销售发票把折扣记入折扣科目，而不是冲减收入。',
    enableOverdueBillingThreshold: '客户逾期欠款超过阈值就不能再开销售发票。',
    ignoreIsOpeningCheckForReporting: '报表忽略旧分录的“期初”标记。',
    enableImmutableLedger: '作废单据时保留旧分录并追加冲销分录。',
  },
};

export const refusals = {
  ACCOUNTING_COMPANY_PAYMENT_TERMS_INVALID:
    '这个模板已在“付款条款模板”目录中被停用或删除，所以无法保存。请换一个模板或清除。',
};

export const search = {
  keywords: {
    exchangeGainAccount: '汇率,收益,515,外币',
    exchangeLossAccount: '汇率,损失,635,外币',
    unrealizedExchangeGainLossAccount: '汇率,重估,未实现,4131',
    defaultFinanceBook: '财务账簿,默认账簿',
    autoExchangeRateRevaluation: '汇率,重估,自动,期末',
    autoErrFrequency: '汇率,重估,频率',
    submitErrJv: '汇率,重估,审核',
    allowStale: '汇率,过期,外币',
    staleDays: '汇率,过期,天数',
    exchangeGainLossPostingDate: '汇率,损益,记账日期',
    allowMultiCurrencyInvoicesAgainstSinglePartyAccount: '外币,往来科目,应收',
    subscriptionGracePeriod: '订阅, 宽限, 未付, 逾期, 天数',
    subscriptionCancelAfterGrace: '订阅, 自动取消, 宽限, 未付',
    automaticallyProcessDeferredAccountingEntry: '摊销, 递延收入, 预付费用, 自动',
    bookDeferredEntriesBasedOn: '摊销, 天数, 月数, 分摊',
    bookDeferredEntriesViaJournalEntry: '摊销, 会计凭证',
    submitJournalEntries: '摊销, 会计凭证, 审核',
    bookAssetDepreciationEntryAutomatically: '折旧, 自动, 每月, 资产',
    calculateDeprUsingTotalDays: '折旧, 天数, 总天数, 按天',
    roleToNotifyOnDepreciationFailure: '折旧, 失败, 通知, 角色',
    defaultDeferredRevenueAccount: '摊销, 递延收入, 3387',
    defaultDeferredExpenseAccount: '摊销, 预付费用, 242, 142',
    accumulatedDepreciationAccount: '折旧, 累计折旧, 214, 固定资产',
    depreciationExpenseAccount: '折旧, 折旧费用, 6274, 6414, 642',
    depreciationCostCenter: '折旧, 成本中心',
    capitalWorkInProgressAccount: '在建工程, 241, 资产',
    assetReceivedButNotBilled: '已收未开票资产, 固定资产',
    disposalGainAccount: '处置, 出售, 其他收入, 711',
    disposalLossAccount: '处置, 出售, 其他费用, 811',
    subscriptionProrate: '订阅, 换方案, 按比例, 期中',
    defaultReceivableAccount: '往来, 应收, 客户欠款, 131',
    defaultPayableAccount: '往来, 应付, 欠供应商, 331',
    creditLimit: '往来, 信用额度',
    paymentTerms: '往来, 付款条款, 账期',
    defaultIncomeAccount: '收入, 销售, 511',
    defaultExpenseAccount: '成本, 费用, 632',
    defaultDiscountAccount: '折扣',
    writeOffAccount: '核销欠款, 坏账',
    bankChargesAccount: '银行手续费',
    defaultCashAccount: '现金, 库存现金, 111',
    defaultBankAccount: '银行, 存款, 112',
    roundOffAccount: '尾差, 取整',
    roundOffCostCenter: '尾差, 取整',
    roundOffForOpening: '尾差, 期初余额',
    bookAdvancePaymentsInSeparatePartyAccount: '预付, 预收, 定金',
    defaultAdvanceReceivedAccount: '预付, 预收, 定金',
    defaultAdvancePaidAccount: '预付, 预收, 定金',
    reconcileOnAdvancePaymentDate: '核销, 预付',
    reconciliationTakesEffectOn: '核销, 生效日期',
    taxSource: '税, 增值税, 税模板',
    roundRowWiseTax: '取整, 税, 增值税',
    bookTaxDiscountLoss: '税, 折扣, 提前付款',
    roundingMethod: '取整, 银行家, 商业',
    creditController: '往来, 信用额度, 超额',
    enableOverdueBillingThreshold: '往来, 逾期, 拦截销售',
    roleAllowedToBypassOverdueBilling: '往来, 逾期, 拦截销售',
    enableImmutableLedger: '不可变账簿, 冲销, 作废',
    ignoreAccountClosingBalance: '结转, 关账余额, 报表, 试算平衡表',
    enableAccountingDimensions: '会计维度, 部门, 项目, 单据',
    disableIncludeDimensions: '会计维度, 总账, 列',
    pcvJobTimeout: '结转, 后台任务, 超时, 秒',
    autoReconcilePayments: '自动核销, 配对付款, 后台任务',
    autoReconciliationJobTrigger: '自动核销, 间隔, 分钟',
    reconciliationQueueSize: '自动核销, 队列, 每次数量',
    enablePartyMatching: '银行, 往来方, 匹配, 建议',
    enableFuzzyMatching: '银行, 相似名称, 模糊',
    automaticallyRunRulesOnUnreconciledTransactions: '银行, 规则, 自动, 对账单',
    transferMatchDays: '银行, 转账, 天数, 匹配',
    repostAllowedTypes: '重新过账, 允许的类型, 单据类型, 维度, 审批后修改',
    defaultAgeingRange: '账龄, 往来, 逾期, 报表',
    accountsFrozenTillDate: '锁账, 关账, 冻结',
    roleAllowedForFrozenEntries: '锁账, 关账, 财务主管',
    chartTemplate: '科目表, 加载, 模板, 通知',
  },
  tabs: {
    accountingCompany: '公司',
    accountingAccountsSettings: '设置',
    accountingChartLoader: '科目表',
    accountingClosing: '锁账',
  },
  groups: {
    chart: '科目表模板',
    closing: '已锁定期间',
  },
  chartTemplate: '科目表模板',
  chartTemplateHint: '账簿还没有分录时，选择模板或文件重新加载科目表。',
  palette: {
    group: '设置',
    where: '会计 › {{tab}}，{{group}}',
  },
};

export const explain = {
  exchangeGainAccount: {
    use: '外币收付款汇率优于发票汇率时，收益记入此科目。',
    example: '11/11 开 100 美元发票，汇率 25,000；21/11 收款汇率 26,000：收益 100,000 记贷 515。',
  },
  exchangeLossAccount: {
    use: '外币收付款汇率劣于发票汇率时，损失记入此科目。',
    example: '100 美元发票汇率 25,000；收款汇率 24,000：损失 100,000 记借 635。',
  },
  unrealizedExchangeGainLossAccount: {
    use: '期末重估外币余额时，未实现差额记入此科目。',
    example: '应收 100 美元，期末汇率由 25,000 升到 26,000：差额 100,000 记入此处。',
  },
  defaultFinanceBook: {
    use: '查看者未选账簿时，报表使用的财务账簿。',
    change: '此后打开的报表按此账簿筛选，已记账分录不变。',
    example: '设为“税务账簿”：明细账打开时只含税务账簿和未指定账簿的分录。',
  },
  autoExchangeRateRevaluation: {
    use: '每期期末系统按下方频率自动对外币余额做汇率重估。',
    change: '从下一期起自动生成；已生成的不变。',
    example: '开启、按月：11 月底系统生成 30/11 的重估单。',
  },
  autoErrFrequency: {
    use: '自动重估的周期：每天、每周或每月。',
    change: '从下一期起适用。每期只生成一张。',
    example: '每周：每周一张，日期为刚结束一周的最后一天。',
  },
  submitErrJv: {
    use: '开启后自动重估生成的分录直接审核；关闭则保持草稿待会计查看。',
    change: '适用于下一次自动重估；已生成的分录不变。',
    example: '关闭：重估分录保持草稿，直到总会计审核。',
  },
  allowStale: {
    use: '开启后，外币单据取不晚于其日期的最近一条已存汇率，无论多旧。',
    change: '适用于此后开具的单据；已保存单据保留其汇率。',
    example: '关闭、7 天：10 天前保存的汇率被忽略，需手工输入。',
  },
  staleDays: {
    use: '“允许使用过期汇率”关闭时，早于此天数的已存汇率被忽略。',
    change: '适用于此后开具的单据。',
    example: '设为 3：20/11 没有汇率时，15/11 的汇率视为过期。',
  },
  exchangeGainLossPostingDate: {
    use: '收付款汇兑损益分录的日期：发票日期、付款日期或核销日期。仅适用于普通收付款。',
    change: '适用于此后生成的损益分录。',
    example: '付款日期：21/11 收款，损益分录日期为 21/11。',
  },
  allowMultiCurrencyInvoicesAgainstSinglePartyAccount: {
    use: '允许外币发票记入对方本位币的应收或应付科目。',
    change: '适用于此后开具的发票；已保存的不变。',
    example: '开启：100 美元发票记入客户的越南盾 131 科目。',
  },
  accountChange,
  costCenter: {
    use: '每笔收入和支出都记在某个成本中心（部门、门店或项目）上，便于知道是谁的钱。制单人没有选择时，就记在这里。',
    change: '只有保存之后新建的单据使用新的成本中心。已过账的单据不变。',
    example: '一张 11,000,000 的销售发票没有选成本中心：计入“主要”。',
  },
  defaultReceivableAccount: {
    use: '记录每张销售发票之后客户还欠的钱。应收账款报表从这个科目读取。',
    example:
      '向安发公司销售 11,000,000，尚未收款：借 131（应收）11,000,000，贷 511 和 3331。',
  },
  defaultPayableAccount: {
    use: '记录每张采购发票之后我们还欠供应商的钱。应付账款报表从这个科目读取。',
    example:
      '向平明公司采购 5,500,000，尚未付款：借 156 和 1331，贷 331（应付）5,500,000。',
  },
  creditLimit: {
    use: '一个客户最多可以欠多少钱。没有单独额度的客户使用这个数；留空表示不限。',
    change:
      '适用于保存之后开具、且没有单独额度的客户的发票。已有单独额度的客户和已开发票不变。',
    example:
      '额度 500,000,000：客户已欠 480,000,000，再开 40,000,000 的发票就超额；只有可超额的角色才能开。',
  },
  paymentTerms: {
    use: '开发票时预先填好的付款计划：立即付多少，其余在多少天后付。',
    change:
      '保存之后开具的发票预先填入新模板。已有自己模板的客户、供应商和已开发票不变。',
    example:
      '模板“下单付 50%，30 天后付 50%”：10,000,000 的发票分两期，5,000,000 立即付，5,000,000 在 30 天后付。',
  },
  defaultIncomeAccount: {
    use: '商品或商品分类没有单独设置收入科目时，销售和服务收入记在这里。',
    example:
      '销售 10,000,000 加税 1,000,000：贷 511（收入）10,000,000，贷 3331 1,000,000。',
  },
  defaultExpenseAccount: {
    use: '商品或商品分类没有单独设置成本科目时，已售商品的成本记在这里。',
    example:
      '发出成本 6,000,000 的货物：借 632（销货成本）6,000,000，贷 156（库存商品）6,000,000。',
  },
  defaultDiscountAccount: {
    use: '客户提前付款并享受付款折扣时，减免的金额记在这里。',
    example:
      '发票 10,000,000，提前付款减 100,000：借 635（折扣）100,000，贷 131 100,000。',
  },
  writeOffAccount: {
    use: '放弃一小部分尾欠不再追讨（核销）时，差额记在这里。',
    example:
      '客户为 10,000,000 的发票付了 9,999,000，免去 1,000：借 811（核销）1,000，贷 131 1,000。',
  },
  bankChargesAccount: {
    use: '收付款时银行收取的手续费记在这里，预先填在付款单据的费用行里。',
    example:
      '向供应商付款 5,500,000，银行收费 22,000：借 6427（银行手续费）22,000，贷 112 22,000。',
  },
  defaultCashAccount: {
    use: '库存现金：付款方式为现金时预先填入。',
    example:
      '客户付现金 3,000,000：借 111（现金）3,000,000，贷 131 3,000,000。',
  },
  defaultBankAccount: {
    use: '银行存款科目：付款方式为转账时预先填入。',
    example:
      '客户转账 11,000,000：借 112（银行存款）11,000,000，贷 131 11,000,000。',
  },
  roundOffAccount: {
    use: '一张分录的借方合计与贷方合计因取整相差几分时，尾差记在这个科目，让分录平衡。',
    example: '税额取整使贷方少了 2：把 2 记入这个科目，分录就平衡了。',
  },
  roundOffCostCenter: {
    use: '承担上述尾差的成本中心，让按成本中心的报表仍然对得上。',
    change:
      '只有保存之后新建的单据的尾差行使用新的成本中心。已过账的单据不变。',
    example: '一张发票的尾差 2 计入成本中心“主要”。',
  },
  roundOffForOpening: {
    use: '录入期初余额时，借方合计和贷方合计可能还不相等；差额记在这个科目，让账从一开始就平衡。',
    example:
      '录入期初借 100,000,000、贷 99,990,000：差额 10,000 记入期初尾差科目。',
  },
  bookAdvancePaymentsInSeparatePartyAccount: {
    use: '开启后，客户预付或我们预付给供应商的钱放在单独科目里，等核销到发票时才冲抵欠款。关闭则直接冲减应收、应付。',
    change:
      '只有保存之后记的预付款按新方式记账。已记的不变；关闭后再开启，不会改动已有的分录。',
    example:
      '客户付定金 20,000,000，还没有发票：开启时借 112，贷预收科目 20,000,000；关闭时直接贷 131。',
  },
  defaultAdvanceReceivedAccount: {
    use: '存放客户定金、预付款的科目，直到核销到销售发票。只在开启“预付款记入单独科目”时使用。',
    example:
      '安发预付 20,000,000：借 112 20,000,000，贷“预收账款”科目 20,000,000。',
  },
  defaultAdvancePaidAccount: {
    use: '存放我们预付给供应商的钱的科目，直到核销到采购发票。只在开启“预付款记入单独科目”时使用。',
    example:
      '预付平明 10,000,000：借“预付账款”科目 10,000,000，贷 112 10,000,000。',
  },
  reconcileOnAdvancePaymentDate: {
    use: '把预付款核销到发票时，核销分录使用预付款的日期，而不是发票日期。',
    change: '只适用于保存之后做的核销。已做的核销保持原日期。',
    example:
      '预付日 05/10，发票日 20/10：开启时核销记 05/10；关闭时按“核销生效日期”。',
  },
  reconciliationTakesEffectOn: {
    use: '选择预付款核销到发票时分录的日期：预付款日期、发票与预付款中较早的日期，或做核销的当天。',
    change: '只适用于保存之后做的核销。已做的核销不变。',
    example:
      '预付 05/10，发票 20/10，核销做于 28/11：“较早日期”记 05/10，“核销日期”记 28/11。',
  },
  checkSupplierInvoiceUniqueness: {
    use: '阻止同一供应商录入两张发票号相同的采购发票，避免同一张发票记两次。',
    change: '只检查开启之后保存的采购发票。之前已录入的重复发票不会被删除。',
    example:
      '平明已有 0001234 号发票；再录入他们的 0001234 号采购发票会被拒绝。',
  },
  unlinkPaymentOnCancellationOfInvoice: {
    use: '作废发票时，与它核销的付款自动解除关联，可以重新核销到别的发票。',
    change: '只适用于保存之后作废的发票。关闭时，作废前要手动逐笔解除。',
    example:
      '客户为发票 A 付了 5,000,000。作废 A：这 5,000,000 又变回未核销的款项。',
  },
  confirmBeforeResettingPostingDate: {
    use: '有些单据会自动把记账日期改成今天。开启后先询问，避免误改日期。',
    change: '从下一次修改单据起生效；旧单据不变。',
    example: '发票开于 20/10，今天 28/11：系统询问是否把记账日期改为 28/11。',
  },
  enableDiscountsAndMargin: {
    use: '开启后，单据每个商品行多出折扣和毛利率两个字段。不用的话可以关闭，让表单更简洁。',
    change: '只改变今后的录入界面。已录入的折扣数据保留。',
    example: '一个 2,000,000 的商品行折扣 10%：行金额 1,800,000。',
  },
  enableDiscountAccounting: {
    use: '开启后，折扣不再直接冲减销售发票的收入：收入保持全额，折扣借记商品行或发票上的折扣科目。没有折扣科目的行或发票沿用旧方式。',
    change:
      '只对今后审批的发票生效。已审批的发票保持原分录，直到修改其折扣科目。',
    example:
      '商品行 1,000,000，折扣 100,000，有折扣科目：贷收入 1,000,000，借折扣科目 100,000（而不是贷收入 900,000）。',
  },
  previewMode: {
    use: '开启后，保存草稿时系统试生成分录并立即报错（缺科目、借贷不平等），但不过账。',
    change: '只改变今后保存草稿时的检查。不会过账或修改任何分录。',
    example:
      '保存一张缺收入科目的销售发票草稿：立即报错，而不是等到过账才发现。',
  },
  taxSource: {
    use: '开单时系统可以自动加税行：按每个商品的税模板、按整张单据共用的一个销售或采购税模板，或交给制单人自己填。',
    change: '只有保存之后新建的单据按新来源加税。已建单据的税行不变。',
    example:
      '商品 A 税率 8%，商品 B 10%：选“按商品税模板”每行带自己的税；选“按销售税模板”整张单据用一个 10% 的税。',
  },
  roundRowWiseTax: {
    use: '开启后，每行的税先取整再相加；关闭则先相加再对税额合计取整。',
    change: '只适用于保存之后计算税额的单据。已过账的单据不变。',
    example:
      '两行税各 1,234.5：逐行取整得 1,235 + 1,235 = 2,470；先相加再取整得 2,469。',
  },
  bookTaxDiscountLoss: {
    use: '客户提前付款获得减免时，减免额包含税。开启后拆成折扣和税两部分，而不是整笔记为折扣。',
    change: '只适用于保存之后过账的分录。已过账的分录不变。',
    example:
      '减免 110,000，其中税 10,000：开启时折扣 100,000、税 10,000；关闭时折扣 110,000。',
  },
  creditController: {
    use: '拥有此角色的人，即使客户已超出信用额度，也能开销售发票。其他人被拦截。',
    change: '从下一次开发票起生效；已开发票不变。',
    example:
      '客户超出 500,000,000 的额度：“财务主管”角色可以开票，销售员不行。',
  },
  enableOverdueBillingThreshold: {
    use: '开启后，有逾期欠款的客户不能再开销售发票，除非是允许绕过的角色。',
    change: '从下一次开发票起生效；已开发票不变。',
    example: '安发还欠 8,000,000，已逾期 45 天：给他们开新的销售发票会被拦截。',
  },
  roleAllowedToBypassOverdueBilling: {
    use: '在开启拦截时，拥有此角色的人仍可给逾期欠款的客户开销售发票。',
    change: '从下一次开发票起生效。',
    example: '“总经理”角色可以给逾期客户开票；其他员工被拦截。',
  },
  showBalanceInCoa: {
    use: '开启后，科目表多一列每个科目的当前余额，不用打开报表就能核对。',
    change: '只改变科目表的显示，不改变任何数字。',
    example: '科目表直接在行上显示“111 现金，45,000,000”。',
  },
  mergeSimilarAccountHeads: {
    use: '过账时，同一科目的多行合并成一行，总账更简洁。只适用于记账凭证和付款单据。',
    change: '只适用于保存之后过账的分录。已过账的分录不变。',
    example:
      '一张凭证有两行借 111，各 1,000,000：开启时总账记一行借 111 2,000,000。',
  },
  ignoreIsOpeningCheckForReporting: {
    use: '针对旧数据：报表忽略以前录入的分录上的“期初”标记，把它们当普通分录。',
    change: '只改变报表读取数据的方式，不修改任何分录。',
    example: '年初余额分录带“期初”标记：开启后报表仍把它当作本期的普通分录。',
  },
  enableImmutableLedger: {
    use: '不可变账簿：作废单据时不删除旧分录，而是在作废日追加冲销分录，所有痕迹都留在账里。',
    change:
      '不可变账簿：开启后，作废单据不会删除旧分录，而是在作废日追加冲销分录；再关闭也不会改动已过账的分录。',
    example:
      '在 28/11 作废 20/10 的发票：账里保留 20/10 的分录，并在 28/11 追加冲销分录。',
  },
  roundingMethod: {
    use: '税、折扣和单据合计取整的规则：取最近的偶数（银行方式），或商业取整（一半进位）。',
    change: '只适用于保存之后计算的单据。已过账的单据金额不变。',
    example: '数字 2.5：银行方式得 2，商业得 3；数字 3.5 两种方式都得 4。',
  },
  defaultAgeingRange: {
    use: '在应收报表中按账龄拆分欠款：未超过 30 天、31 到 60 天……界限是递增的天数。',
    change: '只改变今后账龄报表的分栏，不改变欠款金额。',
    example: '界限 30, 60, 90, 120：逾期 45 天的欠款落在“31 到 60”这一栏。',
  },
  generalLedgerRemarksLength: {
    use: '总账每行显示备注的字符数；更长的备注显示时被截断。0 表示不限。',
    change: '只改变总账的显示；备注仍完整保存。',
    example: '设为 50：120 个字符的备注在总账中显示前 50 个。',
  },
  receivablePayableRemarksLength: {
    use: '往来账簿每行显示备注的字符数；更长的备注显示时被截断。0 表示不限。',
    change: '只改变往来账簿的显示；备注仍完整保存。',
    example: '设为 0：往来账簿显示完整备注，不论多长。',
  },
  ignoreAccountClosingBalance: {
    use: '余额报表通常读取最近结转凭证的关账余额，再加上之后的部分。开启后读取整个总账。',
    change: '只改变报表读取数据的方式：大账簿上更慢，不修改任何分录或余额。',
    example:
      '已结转到 31/12：开启后试算平衡表会从 01/01 之前的所有分录重新算期初。',
  },
  enableAccountingDimensions: {
    use: '会计维度（部门、地区等）是单据上的附加列。启用后单据表单显示维度和项目字段。',
    change: '只显示或隐藏输入项；单据和总账中已有的维度不变。',
    example: '启用：销售发票出现“会计维度”分组，可选择部门和项目。',
  },
  disableIncludeDimensions: {
    use: '总账默认不显示维度和项目列。',
    change: '只改变报表默认值，不改变任何数字。',
    example: '启用：总账打开时更简洁；筛选中的“显示维度列”开关可重新打开。',
  },
  pcvJobTimeout: {
    use: '结转期间的每一天是一个后台任务。超过这么多秒仍在运行的任务视为进程已死并被重新接手。',
    change: '只对之后的运行生效。设得太小，较慢的一天会被运行两次。',
    example: '设为 3600：运行超过 1 小时的一天会被其他进程接手。',
  },
  autoReconcilePayments: {
    use: '无需有人点击“核销”按钮，已审批的核销单会自动把付款与发票配对。',
    change: '下次检查起生效。正在运行的单据继续；关闭只阻止新的启动。',
    example: '开启：某客户已审批的自动核销单会在检查间隔内自行运行。',
  },
  autoReconciliationJobTrigger: {
    use: '系统查找已审批且仍在等待的核销单并启动它们。',
    change: '从下次检查起生效。',
    example: '设为 15：等待中的单据在审批后 15 分钟内启动。',
  },
  reconciliationQueueSize: {
    use: '每次检查最多启动这么多张等待中的单据，其余等下一次。',
    change: '从下次检查起生效。数值大会加重服务器负担。',
    example: '设为 5：12 张等待单据分三次检查运行。',
  },
  enablePartyMatching: {
    use: '银行交易的建议把同一往来方的凭证排在最前，对账单中所记客户的来款凭证位于顶部。',
    change: '从下一次建议起生效。已匹配的交易不变。',
    example: '开启：对账单所记客户的存入交易优先显示该客户的收款单。',
  },
  enableFuzzyMatching: {
    use: '找不到完全相同的名称时，对账单中的往来方按相似名称与客户和供应商比较。',
    change: '从下一次建议起生效。可能出现更多凭证，需核对往来方。',
    example: '开启：对账单中的“CTY ABC”可能找出“ABC 公司”。',
  },
  automaticallyRunRulesOnUnreconciledTransactions: {
    use: '导入对账单后，规则会自动对其中未匹配的交易运行。',
    change: '从下一次导入起生效。关闭后可手动点击“运行规则”。',
    example: '开启：对账单中“账户维护费”一行无需点击即匹配到银行费用。',
  },
  subscriptionGracePeriod: {
    use: '订阅发票逾期多少天后，订阅变为未付。',
    change: '从下次订阅扫描起生效，已有状态不会立刻改变。',
    example: '设为 3：10 日到期的发票，订阅到 13 日结束前仍为有效。',
  },
  subscriptionCancelAfterGrace: {
    use: '未付超过宽限期的订阅会自动取消，而不是保持未付。',
    change: '从下次扫描起生效。已取消的订阅可以重新启动。',
    example: '开启：未付超过 3 天宽限的订阅自动取消，下一周期不再开票。',
  },
  exceptionBudgetApproverRole: {
    use: '拥有此角色的人仍可审批超出“停止”预算的凭证，其他人会被拦截。',
    change: '对此后审批的凭证立即生效，已审批的凭证不变。',
    example: '选择总会计师角色：办公费预算设为“停止”且只剩 5,000,000，一张 6,000,000 的发票仍可由总会计师审批，并带警告。',
  },
  defaultDeferredRevenueAccount: {
    use: '存放服务提供前已收款项的负债科目，直到摊销转入收入。物料及其分组未设置科目时，开启摊销的销售发票行使用此科目。',
    example: '销售 12 个月服务 36,000,000：贷 3387（递延收入）36,000,000；每月借 3387、贷 511 共 3,000,000。',
  },
  defaultDeferredExpenseAccount: {
    use: '存放服务使用前已付款项的资产科目，直到摊销转入费用。物料及其分组未设置科目时，开启摊销的采购发票行使用此科目。',
    example: '采购 12 个月保险 12,000,000：借 242（预付费用）12,000,000；每月借 642、贷 242 共 1,000,000。',
  },
  accumulatedDepreciationAccount: {
    use: '公司的累计折旧科目 (214)。资产类别未单独设置时使用该科目。',
    change: '对此后建立的资产卡生效，已有卡片不变。',
    example: '切割机 11 月折旧 1,000,000：贷 214 1,000,000。',
  },
  depreciationExpenseAccount: {
    use: '公司的折旧费用科目 (6274, 6414, 642)，资产类别未单独设置时使用。',
    change: '对此后建立的资产卡生效，已有卡片不变。',
    example: '车间机器折旧 1,000,000：借 6274 1,000,000。',
  },
  depreciationCostCenter: {
    use: '资产卡未单独设置时承担折旧费用的成本中心。',
    change: '对此后建立的资产卡生效，已有卡片不变。',
    example: '未选成本中心的资产卡：折旧记入该成本中心。',
  },
  capitalWorkInProgressAccount: {
    use: '在建工程科目 (241)，存放尚未投入使用资产的成本。',
    change: '对此后建立的资产卡生效，已有卡片不变。',
    example: '买入 60,000,000 的机器但尚未安装完：借 241 60,000,000；安装完转入 211。',
  },
  assetReceivedButNotBilled: {
    use: '存放已收到但采购发票未到的资产价值。',
    change: '对此后建立的资产卡生效，已有卡片不变。',
    example: '机器先到、发票后到：发票到之前其价值留在该科目。',
  },
  disposalGainAccount: {
    use: '其他收入科目 (711)，记录出售、处置资产所得。ERPNext 只有一个处置损益科目；第 99 号通知要求 711 与 811 分开。',
    change: '对此后建立的资产卡生效，已有卡片不变。',
    example: '剩余价值 10,000,000 的机器以 12,000,000 出售：贷 711 12,000,000。',
  },
  disposalLossAccount: {
    use: '其他费用科目 (811)，记录出售、处置资产时的剩余价值。',
    change: '对此后建立的资产卡生效，已有卡片不变。',
    example: '剩余价值 10,000,000 的机器以 12,000,000 出售：借 811 10,000,000。',
  },
  bookAssetDepreciationEntryAutomatically: {
    use: '开启：每月末系统自动计提所有资产卡到期的折旧；关闭：会计按折旧计划逐期计提。',
    change: '对此后建立的资产卡生效，已有卡片不变。',
    example: '开启：12 月 1 日系统计提所有卡片 11 月的折旧。',
  },
  calculateDeprUsingTotalDays: {
    use: '开启：每期按该期实际天数分摊折旧；关闭：各期均等。',
    change: '对此后建立的资产卡生效，已有卡片不变。',
    example: '36,000,000 的资产分 36 个月折旧：关闭时每月 1,000,000；开启时 31 天的月份比 30 天的多。',
  },
  roleToNotifyOnDepreciationFailure: {
    use: '自动折旧在某张资产卡上失败时被通知的角色。',
    change: '对此后建立的资产卡生效，已有卡片不变。',
    example: '选择总会计师：卡片 TS-2026-00005 无法计提折旧时他们收到通知。',
  },
  automaticallyProcessDeferredAccountingEntry: {
    use: '开启：每月结束时系统为刚结束的月份创建“摊销运行”并入账到期期间；关闭：仅在会计创建该单据或点击“立即运行”时入账。',
    change: '从下一次扫描起生效，已入账的期间不变。',
    example: '开启：12 月 1 日系统为所有仍有未入账期间的发票入账 11 月。',
  },
  bookDeferredEntriesBasedOn: {
    use: '把发票行金额分摊到服务期间各月的方式：按落在各月的服务天数，或按月数平均。',
    change: '对此后入账的期间生效，已入账期间不变。',
    example: '36,000,000 自 1 月 1 日至 12 月 31 日：按天数，1 月为 3,057,534（365 天中的 31 天）；按月数，每月 3,000,000。',
  },
  bookDeferredEntriesViaJournalEntry: {
    use: '开启：每期成为一张会计凭证，与其他凭证一同列出；关闭：直接记入总账并关联发票。',
    change: '对此后入账的期间生效，已入账期间保持原方式。',
    example: '开启：发票 1 月是一张借 3387、贷 511 的会计凭证，会计可打开查看。',
  },
  submitJournalEntries: {
    use: '仅在“通过会计凭证入账”开启时出现。开启：凭证立即审核；关闭：保留为草稿，由会计复核后审核。',
    change: '对此后创建的凭证生效，已创建的不变。',
    example: '关闭：1 月凭证保持草稿，审核前收入不进入报表。',
  },
  subscriptionProrate: {
    use: '订阅期中换方案时，新方案只按本期剩余部分计费，而不是整期。',
    change: '从下次换方案起生效，已开具的发票不变。',
    example: '开启：剩半期时换方案，按新方案一半的价格开票。',
  },
  transferMatchDays: {
    use: '转账是同一金额从一个银行账户转出、到另一个账户转入。在此天数内查找对方交易。',
    change: '从下一次查找起生效。数字过大可能提供错误的配对。',
    example: '设为 3：1 日转出的款项可匹配到 4 日前的转入。',
  },
  repostAllowedTypes: {
    use: '重新过账单可以选择的单据类型。未列出的类型不能重新过账，其维度在审批后也不能修改。',
    change: '从下次保存或审批起生效。已审批的重新过账单不受影响。',
    example: '选择销售发票和日记账凭证：重新过账单只能选择这两种类型。',
  },
};
