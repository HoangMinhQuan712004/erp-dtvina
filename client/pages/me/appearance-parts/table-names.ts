/**
 * The name a person knows each table by, for "Bảng bạn đã chỉnh cột". A table id is a code and is never written on
 * screen. A table of a document or catalog is named after its declared title (the server sends it) and the part of it;
 * every other table is listed here; an id no rule knows falls back to the name of its area.
 * A new table adds its line here (`vi`, `en`, `zh`).
 */
type Names = readonly [vi: string, en: string, zh: string];

const EXACT: Readonly<Record<string, Names>> = {
  'accounting-invoice-import': [
    'Nhập hoá đơn từ Excel',
    'Invoice import',
    '发票导入',
  ],
  'accounting.autoRepeat.runs': [
    'Lần chạy chứng từ định kỳ',
    'Recurring runs',
    '周期单据执行记录',
  ],
  'accounting.autoRepeat.schedule': [
    'Lịch chứng từ định kỳ',
    'Recurring schedule',
    '周期单据计划',
  ],
  'accounting.bankReconciliation': [
    'Đối chiếu ngân hàng',
    'Bank reconciliation',
    '银行对账',
  ],
  'accounting.budget.periods': [
    'Ngân sách theo kỳ',
    'Budget periods',
    '预算期间',
  ],
  'accounting.deferred.run.bookings': [
    'Bút toán phân bổ',
    'Deferred entries',
    '递延分录',
  ],
  'accounting.document.ledger': [
    'Bút toán của chứng từ',
    'Ledger of a document',
    '单据分录',
  ],
  'accounting.opening.created': [
    'Hoá đơn đầu kỳ',
    'Opening invoices',
    '期初发票',
  ],
  'accounting.reconciliation.invoices': [
    'Cấn trừ công nợ, hoá đơn',
    'Reconciliation invoices',
    '核销发票',
  ],
  'accounting.reconciliation.payments': [
    'Cấn trừ công nợ, phiếu tiền',
    'Reconciliation payments',
    '核销收付款',
  ],
  'accounting.reports.assetLedger': [
    'Sổ tài sản cố định',
    'Asset ledger',
    '固定资产账',
  ],
  'accounting.reports.audit.balance': [
    'Soát cân đối sổ',
    'Balance check',
    '平衡检查',
  ],
  'accounting.reports.audit.invalid': [
    'Soát bút toán sai',
    'Invalid entries',
    '无效分录',
  ],
  'accounting.reports.bankReconciliationStatement': [
    'Bảng đối chiếu ngân hàng',
    'Bank statement check',
    '银行余额调节表',
  ],
  'accounting.reports.budgetVariance': [
    'Chênh lệch ngân sách',
    'Budget variance',
    '预算差异',
  ],
  'accounting.reports.dayBook': ['Sổ nhật ký', 'Day book', '日记账'],
  'accounting.reports.dimensionBalance': [
    'Số dư theo chiều phân tích',
    'Dimension balance',
    '维度余额',
  ],
  'accounting.reports.profitability': ['Lãi lỗ', 'Profitability', '盈利分析'],
  'accounting.reports.runs': ['Lần lập báo cáo', 'Report runs', '报表生成记录'],
  'accounting.reports.trialBalance': [
    'Cân đối phát sinh',
    'Trial balance',
    '试算平衡表',
  ],
  'accounting.subscription.invoices': [
    'Hoá đơn thuê bao',
    'Subscription invoices',
    '订阅发票',
  ],
  'asset.movementLines': [
    'Điều chuyển, bảng tài sản',
    'Movement lines',
    '资产调拨明细',
  ],
  'asset-movements': ['Điều chuyển tài sản', 'Asset movements', '资产调拨'],
  'asset-movements.cards': [
    'Điều chuyển tài sản, dạng thẻ',
    'Asset movement cards',
    '资产调拨卡片',
  ],
  'asset-schedule-empty': [
    'Lịch khấu hao',
    'Depreciation schedule',
    '折旧计划',
  ],
  'assets.movementView': ['Phiếu điều chuyển', 'Movement', '调拨单'],
  'assets.reports.byLocation': [
    'Tài sản theo nơi đặt',
    'Assets by location',
    '按位置的资产',
  ],
  'assets.reports.maintenanceDue': [
    'Tài sản đến hạn bảo trì',
    'Maintenance due',
    '待维护资产',
  ],
  'company.log': ['Nhật ký công ty', 'Company log', '公司日志'],
  'customer.openInvoices': [
    'Khách hàng, hoá đơn chưa thu',
    'Customer open invoices',
    '客户未收发票',
  ],
  'customer.papers': ['Khách hàng, chứng từ', 'Customer documents', '客户单据'],
  'customer.soldItems': [
    'Khách hàng, hàng đã bán',
    'Customer sold items',
    '客户已购商品',
  ],
  'customer.waitingGoods': [
    'Khách hàng, hàng chờ giao',
    'Customer waiting goods',
    '客户待交货',
  ],
  'manufacturing.machine.work': ['Việc của máy', 'Machine work', '设备任务'],
  'me.apiKeys': ['API key của bạn', 'Your API keys', '您的 API key'],
  'me.devices.signIns': ['Lịch sử đăng nhập', 'Sign-in history', '登录记录'],
  'me.notifications.matrix': [
    'Thông báo của bạn',
    'Your notifications',
    '您的通知',
  ],
  'print.log': ['Lịch sử in', 'Print log', '打印记录'],
  'print.tags': ['Trường của mẫu in', 'Template fields', '模板字段'],
  'print.templates': ['Mẫu in', 'Print templates', '打印模板'],
  'purchaseInvoice.short': [
    'Hoá đơn mua, bảng hàng',
    'Purchase invoice lines',
    '采购发票明细',
  ],
  'purchaseInvoice.view': ['Hoá đơn mua', 'Purchase invoice', '采购发票'],
  'purchasePayment.view': ['Phiếu chi', 'Payment', '付款单'],
  'purchase.request.view': ['Yêu cầu vật tư', 'Material request', '物料申请'],
  'purchase.return.view': ['Phiếu trả hàng mua', 'Purchase return', '采购退货'],
  'purchasing.landedCharges': [
    'Chi phí mua hàng',
    'Landed charges',
    '到岸费用',
  ],
  'purchasing.landedResultView': [
    'Kết quả phân bổ chi phí',
    'Landed result',
    '费用分摊结果',
  ],
  'purchasing.orderLines': [
    'Đơn mua, bảng hàng',
    'Purchase order lines',
    '采购订单明细',
  ],
  'purchasing.payables': ['Công nợ nhà cung cấp', 'Payables', '应付账款'],
  'purchasing.payables.invoices': [
    'Công nợ, hoá đơn mua',
    'Payable invoices',
    '应付发票',
  ],
  'purchasing.payments': [
    'Trả tiền nhà cung cấp',
    'Supplier payments',
    '供应商付款',
  ],
  'purchasing.pay.owed': [
    'Trả tiền, hoá đơn còn nợ',
    'Invoices to pay',
    '待付发票',
  ],
  'purchasing.receiptCharges': [
    'Phiếu nhận, chi phí',
    'Receipt charges',
    '收货费用',
  ],
  'purchasing.receiptLines': ['Phiếu nhận hàng', 'Receipt lines', '收货明细'],
  'purchasing.reports.analysis': [
    'Phân tích mua hàng',
    'Purchase analysis',
    '采购分析',
  ],
  'purchasing.reports.itemHistory': [
    'Lịch sử mua mặt hàng',
    'Item purchase history',
    '物料采购历史',
  ],
  'purchasing.reports.itemPurchases': [
    'Mua theo mặt hàng',
    'Purchases by item',
    '按物料采购',
  ],
  'purchasing.reports.journal': [
    'Nhật ký mua hàng',
    'Purchase journal',
    '采购日记账',
  ],
  'purchasing.requestLines': [
    'Yêu cầu vật tư, bảng hàng',
    'Request lines',
    '物料申请明细',
  ],
  'purchasing.returnLines': [
    'Trả hàng mua, bảng hàng',
    'Purchase return lines',
    '采购退货明细',
  ],
  'purchasing.returns': ['Trả hàng mua', 'Purchase returns', '采购退货'],
  'purchasing.returnSources': [
    'Phiếu nguồn để trả',
    'Return sources',
    '退货来源',
  ],
  'purchasing.returnStock': ['Tồn để trả hàng', 'Stock to return', '可退库存'],
  'purchasing.returnViewLines': [
    'Phiếu trả, bảng hàng',
    'Return lines',
    '退货明细',
  ],
  'purchasing.supplier.goods': [
    'Nhà cung cấp, hàng đã mua',
    'Supplier goods',
    '供应商物料',
  ],
  'record.linkedDocuments': [
    'Chứng từ liên quan',
    'Linked documents',
    '关联单据',
  ],
  'record.log': ['Nhật ký của chứng từ', 'Document log', '单据日志'],
  'salesInvoice.short': [
    'Hoá đơn bán, bảng hàng',
    'Sales invoice lines',
    '销售发票明细',
  ],
  'salesInvoice.view': ['Hoá đơn bán', 'Sales invoice', '销售发票'],
  'sales.receipts': ['Phiếu thu', 'Receipts', '收款单'],
  'sales.receipts.owing': [
    'Thu tiền, hoá đơn còn nợ',
    'Invoices to collect',
    '待收发票',
  ],
  'sales.receipts.refundable': ['Trả lại tiền khách', 'Refundable', '可退款项'],
  'salesReceipt.view': ['Phiếu thu', 'Receipt', '收款单'],
  'sales.receivables': ['Công nợ khách hàng', 'Receivables', '应收账款'],
  'sales.receivables.invoices': [
    'Công nợ, hoá đơn bán',
    'Receivable invoices',
    '应收发票',
  ],
  'sales.returnLines': [
    'Trả hàng bán, bảng hàng',
    'Sales return lines',
    '销售退货明细',
  ],
  'sales.returnLines.short': [
    'Trả hàng bán, bảng hàng',
    'Sales return lines',
    '销售退货明细',
  ],
  'sales.returns': ['Trả hàng bán', 'Sales returns', '销售退货'],
  'sales.returnSources': [
    'Phiếu nguồn khách trả',
    'Sales return sources',
    '销售退货来源',
  ],
  'settings.ai.agents': ['Agent', 'Agents', 'Agent'],
  'settings.ai.skills': ['Kỹ năng của agent', 'Agent skills', 'Agent 技能'],
  'settings.ai.usage': ['Dùng AI', 'AI usage', 'AI 用量'],
  'settings.apiKeys.system': [
    'API key của công ty',
    'Company API keys',
    '公司 API key',
  ],
  'settings.audit.events': ['Nhật ký hệ thống', 'System log', '系统日志'],
  'settings.authentication.help': [
    'Cách xử lý đăng nhập',
    'Sign-in help',
    '登录帮助',
  ],
  'settings.authentication.methods': [
    'Cách đăng nhập',
    'Sign-in methods',
    '登录方式',
  ],
  'settings.backgroundJobs.failed': [
    'Việc nền bị lỗi',
    'Failed jobs',
    '失败任务',
  ],
  'settings.backgroundJobs.queues': ['Hàng đợi', 'Queues', '队列'],
  'settings.backgroundJobs.workers': [
    'Tiến trình chạy nền',
    'Workers',
    '后台进程',
  ],
  'settings.database.biggest': [
    'Bảng dữ liệu lớn nhất',
    'Biggest data tables',
    '最大数据表',
  ],
  'settings.fileStorage.disks': ['Nơi lưu tệp', 'File disks', '文件存储位置'],
  'settings.fileStorage.usages': ['Dung lượng tệp', 'File usage', '文件用量'],
  'settings.notificationHistory': [
    'Lịch sử thông báo',
    'Notification history',
    '通知记录',
  ],
  'settings.notifications.types': [
    'Loại thông báo',
    'Notification types',
    '通知类型',
  ],
  'settings.numbering': ['Đánh số chứng từ', 'Numbering', '编号规则'],
  'settings.org.members': ['Người trong phòng', 'Unit members', '部门成员'],
  'settings.process.delegations': ['Uỷ quyền duyệt', 'Delegations', '审批代理'],
  'settings.process.flows': ['Luồng duyệt', 'Approval flows', '审批流程'],
  'settings.process.runs': ['Lần duyệt', 'Approval runs', '审批记录'],
  'settings.roleLevels': ['Mức quyền theo vai trò', 'Role levels', '角色级别'],
  'settings.roles': ['Vai trò', 'Roles', '角色'],
  'settings.schedules.runs': ['Lần chạy lịch', 'Schedule runs', '定时执行记录'],
  'settings.schedules.tasks': ['Lịch chạy tự động', 'Schedules', '定时任务'],
  'settings.users.invitations': ['Lời mời', 'Invitations', '邀请'],
  'settings.workflow.definitions': ['Quy trình', 'Workflows', '工作流'],
  'settings.workflow.executions': [
    'Lần chạy quy trình',
    'Workflow runs',
    '工作流执行',
  ],
  'stock.countLines': ['Kiểm kê, bảng hàng', 'Stock count lines', '盘点明细'],
  'stock.countView': ['Phiếu kiểm kê', 'Stock count', '盘点单'],
  'stock.openingLines': [
    'Tồn đầu kỳ, bảng hàng',
    'Opening stock lines',
    '期初库存明细',
  ],
  'stock.openingView': ['Tồn đầu kỳ', 'Opening stock', '期初库存'],
  'stock.item.lots': ['Lô của mặt hàng', 'Item lots', '物料批次'],
  'stock.item.recent': [
    'Mặt hàng, nhập xuất gần đây',
    'Item recent moves',
    '物料近期出入',
  ],
  'stock.items.quality': ['Chất lượng mặt hàng', 'Item quality', '物料质量'],
  'stock.reports.batchBalance': ['Tồn theo lô', 'Stock by batch', '按批次库存'],
  'stock.reports.batchExpiry': [
    'Lô sắp hết hạn',
    'Expiring batches',
    '临期批次',
  ],
  'stock.reports.book': ['Sổ kho', 'Stock book', '库存账'],
  'stock.reports.comparison': [
    'So sánh tồn kho',
    'Stock comparison',
    '库存对比',
  ],
  'stock.reports.itemVariants': [
    'Tồn theo biến thể',
    'Stock by variant',
    '按变体库存',
  ],
  'stock.reports.qualitySummary': [
    'Tổng hợp chất lượng',
    'Quality summary',
    '质量汇总',
  ],
  'stock.reports.serialLedger': [
    'Sổ theo số máy',
    'Serial ledger',
    '序列号台账',
  ],
  'stock.reports.summary': ['Tổng hợp tồn kho', 'Stock summary', '库存汇总'],
  'stock.reports.trace': ['Truy vết hàng', 'Traceability', '追溯'],
  'stock.serial.history': ['Lịch sử số máy', 'Serial history', '序列号历史'],
  'stock.voucher.ledger': [
    'Sổ kho của phiếu',
    'Stock entries of a paper',
    '单据库存账',
  ],
  'stock.voucher.ledger.short': [
    'Sổ kho của phiếu',
    'Stock entries of a paper',
    '单据库存账',
  ],
  'stock.warehouseView': ['Kho', 'Warehouse', '仓库'],
  'supplier.arrivingGoods': [
    'Nhà cung cấp, hàng đang về',
    'Supplier arriving goods',
    '供应商在途货物',
  ],
  'supplier.openInvoices': [
    'Nhà cung cấp, hoá đơn chưa trả',
    'Supplier open invoices',
    '供应商未付发票',
  ],
  'view.location.assets': [
    'Tài sản ở một nơi',
    'Assets at a location',
    '位置资产',
  ],
  'view.lot.moves': ['Lô, nhập xuất', 'Lot moves', '批次出入'],
  'view.lot.stock': ['Lô, tồn kho', 'Lot stock', '批次库存'],
};

/** The part of a document's page a table id ends with. */
const PARTS: Readonly<Record<string, Names>> = {
  items: ['bảng hàng', 'lines', '明细'],
  lines: ['bảng dòng', 'lines', '明细'],
  view: ['trang chi tiết', 'detail page', '详情页'],
  short: ['bảng hàng', 'lines', '明细'],
  costs: ['chi phí', 'costs', '费用'],
  operations: ['công đoạn', 'operations', '工序'],
  timeLogs: ['giờ làm', 'time logs', '工时'],
  tree: ['dạng cây', 'tree', '树形'],
  workOrders: ['lệnh sản xuất', 'work orders', '生产订单'],
};

/** What is left: the name of the area, so no code is ever written. */
const AREAS: readonly (readonly [string, Names])[] = [
  ['accounting.reports', ['Báo cáo kế toán', 'Accounting report', '会计报表']],
  ['accounting', ['Bảng kế toán', 'Accounting table', '会计表格']],
  ['purchas', ['Bảng mua hàng', 'Purchasing table', '采购表格']],
  ['sales', ['Bảng bán hàng', 'Sales table', '销售表格']],
  ['stock', ['Bảng kho', 'Stock table', '库存表格']],
  ['asset', ['Bảng tài sản', 'Asset table', '资产表格']],
  ['manufacturing', ['Bảng sản xuất', 'Manufacturing table', '生产表格']],
  ['work.', ['Việc cần làm', 'Work list', '任务列表']],
  ['search.', ['Kết quả tìm', 'Search results', '搜索结果']],
  ['settings', ['Bảng trong Cài đặt', 'Settings table', '设置表格']],
  ['view.group', ['Thành viên của nhóm', 'Group members', '组成员']],
];

/** `title` is the declared name of the document or catalog the table belongs to, already translated. */
export function tableName(
  tableId: string,
  title: string | undefined,
  language: string,
): string {
  const column = language.startsWith('vi')
    ? 0
    : language.startsWith('zh')
      ? 2
      : 1;
  const exact = EXACT[tableId];
  if (exact) return exact[column];
  const part = PARTS[tableId.split('.').at(-1) ?? ''];
  const area = AREAS.find(([prefix]) => tableId.startsWith(prefix))?.[1];
  const base =
    title ?? area?.[column] ?? ['Bảng khác', 'Other table', '其他表格'][column];
  return part ? `${base}, ${part[column]}` : base;
}

/** Where a table sits, said only when two listed tables would otherwise read the same. */
export function tablePlace(tableId: string, language: string): string {
  const column = language.startsWith('vi')
    ? 0
    : language.startsWith('zh')
      ? 2
      : 1;
  const place: Names = /view/iu.test(tableId)
    ? ['trang chi tiết', 'detail page', '详情页']
    : tableId.endsWith('.short')
      ? ['màn lập ngắn', 'short form', '简易录入']
      : tableId.endsWith('.items') || tableId.endsWith('Lines')
        ? ['màn lập đầy đủ', 'full form', '完整录入']
        : /^(documents|catalogs)\.[^.]+$/u.test(tableId)
          ? ['danh sách', 'list', '列表']
          : ['bảng phụ', 'side table', '附表'];
  return place[column];
}
