import { underTest } from '../../../../server/features/project.js';
import { REFUSAL_PATH, REFUSALS } from './plain-errors.js';

/**
 * Nobody at DT Vina writes an invoice, a delivery note or a purchase receipt in this application: goods come in on a "Phiếu
 * nhập kho" and go out on a "Phiếu xuất kho" (`.agents/rules/project.md`). The core's screens name the papers in hundreds of
 * strings, so the words are changed here, once, for the whole language, and not screen by screen.
 *
 * The side of the business is read from where a string lives: in the words of selling an invoice is a slip of goods out, in
 * those of buying one of goods in, elsewhere just a slip. A sentence the rules make clumsy is written out in `SENTENCES`, and a
 * refusal that did not say what to do next in `REFUSALS`.
 *
 * A page is also named here as the menu names it (`dtvMenu.rows`): "Đề xuất mua hàng", "PO mua hàng".
 */
type Language = 'vi-VN' | 'en-US' | 'zh-CN';
type Side = 'out' | 'in' | 'any';
type Rule = readonly [RegExp, Readonly<Record<Side, string>>];

const same = (word: string): Readonly<Record<Side, string>> => ({
  out: word,
  in: word,
  any: word,
});

const RULES: Readonly<Record<Language, readonly Rule[]>> = {
  'vi-VN': [
    [/h(?:oá|óa) đơn bán(?: hàng)?/giu, same('phiếu xuất kho')],
    [/h(?:oá|óa) đơn mua(?: hàng)?/giu, same('phiếu nhập kho')],
    [/h(?:oá|óa) đơn trả(?: hàng)?/giu, same('phiếu trả hàng')],
    [
      /lập (?:đủ )?h(?:oá|óa) đơn/giu,
      { out: 'xuất kho', in: 'nhập kho', any: 'lập phiếu' },
    ],
    [
      /h(?:oá|óa) đơn/giu,
      { out: 'phiếu xuất', in: 'phiếu nhập', any: 'phiếu' },
    ],
    [/phiếu giao(?: hàng)?/giu, same('phiếu xuất kho')],
    [/phiếu nhận(?: hàng)?/giu, same('phiếu nhập kho')],
    [/yêu cầu vật tư/giu, same('đề xuất mua hàng')],
  ],
  'en-US': [
    [/\bsales invoice(s?)\b/giu, same('issue slip$1')],
    [/\b(?:purchase|supplier) invoice(s?)\b/giu, same('receipt slip$1')],
    [/\bdelivery note(s?)\b/giu, same('issue slip$1')],
    [/\bpurchase receipt(s?)\b/giu, same('receipt slip$1')],
    [/\bto invoice\b/giu, { out: 'to issue', in: 'to receive', any: 'to do' }],
    [/\binvoiced\b/giu, { out: 'issued', in: 'received', any: 'done' }],
    [
      /\binvoicing\b/giu,
      { out: 'issuing', in: 'receiving', any: 'moving goods' },
    ],
    [/\binvoice(s?)\b/giu, same('slip$1')],
    [/\bmaterial request(s?)\b/giu, same('purchase request$1')],
  ],
  'zh-CN': [
    [/销售发票/gu, same('出库单')],
    [/采购发票|供应商发票/gu, same('入库单')],
    [/(?:销售)?出货单|送货单|交货单/gu, same('出库单')],
    [/(?:采购)?收货单/gu, same('入库单')],
    [/开(?:具)?发?票/gu, { out: '出库', in: '入库', any: '开单' }],
    [/发票/gu, { out: '出库单', in: '入库单', any: '单据' }],
    [/物料申请/gu, same('采购申请')],
  ],
};

/** A string holding none of these is left as it is without trying the rules: the languages have tens of thousands. */
const NAMED: Readonly<Record<Language, RegExp>> = {
  'vi-VN': /h(?:oá|óa) đơn|phiếu (?:giao|nhận)|yêu cầu vật tư/iu,
  'en-US': /invoic|delivery note|purchase receipt|material request/iu,
  'zh-CN': /票|出货单|送货单|交货单|收货单|物料申请/u,
};

/**
 * Where an invoice is a real one: the paper a supplier sends, with its own number and day, an electronic invoice, and what the
 * tax law says of them. Those words stay. By the name of a field wherever it stands, then by the place of a sentence.
 */
export const REAL_INVOICE = new RegExp(
  [
    String.raw`(?:^|\.)(?:billNo|billDate|billNoHint|billTaken|billTakenHidden|billSection|supplierBill|supplierInvoiceDate|bySupplierInvoiceDate|checkSupplierInvoiceUniqueness|internalNote|hideTaxId)(?:\.|$)`,
    String.raw`[eE]invoice|EINVOICE`,
    String.raw`^purchasingPay\.cashNote\.`,
    String.raw`^purchasingPay\.home\.items\.awaitingAdjustment$`,
    String.raw`^purchasingLanded\.reminders\.makeBuyingList$`,
    String.raw`^purchasingScreens\.invoice\.(?:buyingList\.noTax$|short\.|adjust\.|status\.awaitingAdjustment$)`,
    String.raw`^purchasingReturns\.(?:adjustment\.|bill\.|(?:form|view)\.taxLater$)`,
    String.raw`^shortForms\.pay\.cash$`,
    String.raw`^generalSettings\.buying\.sections\.invoice$`,
    String.raw`^sales\.screens\.delivery\.unbilled\.rule$`,
    String.raw`^catalogs\.businessLocation\.codeHint$`,
    String.raw`^settingsAttention\.company\.effect$`,
    String.raw`ACCOUNTING_PI_BILL_NO_DUPLICATE$|PURCHASING_RETURN_ADJUSTMENT$`,
  ].join('|'),
  'u',
);

/** By path: what is said in place of a sentence the rules would make say the same thing twice, or of a name. */
const SENTENCES: Readonly<Record<Language, Readonly<Record<string, string>>>> =
  {
    'vi-VN': {
      'manufacturingScreens.fromOrder.rawMaterial.enough':
        'Không phải mua thêm: nguyên liệu đã có trong kho, hoặc phần thiếu đang về theo đơn mua đã đặt.',
      // The warehouse of the workshop, by its one name; pages with nothing on them yet say where to begin.
      'manufacturingShort.wo.wip': 'Kho xưởng',
      'manufacturingShort.view.wip': 'Kho xưởng',
      // The day it is due; when the plan ends is said over its steps.
      'manufacturingShort.wo.end': 'Hạn',
      'manufacturingShort.view.end': 'Hạn',
      'manufacturing.workOrder.fields.expectedEndDate': 'Hạn',
      'manufacturingScreens.workOrder.list.expectedEnd': 'Hạn',
      'manufacturingShort.paper.workshopLeft': 'Kho xưởng chỉ còn {{qty}}',
      'manufacturingShort.paper.workshopNone': 'Kho xưởng không còn món này',
      'recordPage.again.materialRequest.closed.label': 'Mở lại đề xuất',
      'recordPage.again.materialRequest.closed.text':
        'Đề xuất mở lại thì đặt mua tiếp được phần còn thiếu.',
      'recordPage.again.materialRequest.paused.label': 'Tiếp tục đề xuất',
      'recordPage.again.materialRequest.paused.text':
        'Đề xuất hoạt động trở lại: đặt mua tiếp được phần còn thiếu.',
      'sales.returns.pick.empty':
        'Chưa có phiếu xuất kho nào còn hàng để trả. Chỉ trả được hàng đã xuất kho.',
      'sales.returns.list.empty.description':
        'Khách trả hàng thì mở phiếu xuất kho đã xác nhận, bấm Trả hàng.',
      'sales.screens.links.empty': 'Chưa có chứng từ nào lập từ chứng từ này.',
      'sales.screens.take.empty':
        'Không có báo giá nào còn dùng được. Lập báo giá trước, hoặc thêm hàng thẳng vào đơn.',
      'sales.screens.order.empty.title': 'Chưa có đơn hàng',
      'sales.screens.order.empty.description':
        'Khách đặt hàng thì bấm Lập đơn bán, hoặc mở báo giá đã xác nhận rồi lập đơn từ đó.',
      'sales.screens.delivery.empty.description':
        'Khi giao hàng, mở đơn hàng rồi bấm Xuất kho giao khách.',
      'sales.screens.takeOrder.empty':
        'Không có đơn hàng nào còn chờ xuất kho. Đơn phải được xác nhận thì mới hiện ở đây.',
      'sales.screens.takeOrder.nothing':
        'Các đơn này đã xuất kho đủ, không còn dòng nào để lấy. Chọn đơn khác.',
      'salesCollect.empty.description':
        'Khách trả tiền thì lập phiếu thu ở đây, hoặc bấm Thu tiền trên phiếu xuất kho.',
      'purchasingPay.empty.title': 'Chưa có phiếu chi',
      'purchasingPay.empty.description':
        'Trả tiền nhà cung cấp thì lập phiếu chi ở đây.',
      'purchasingPay.payables.empty.description':
        'Phiếu nhập kho chưa trả tiền sẽ hiện ở đây.',
      'purchasingReturns.list.empty.description':
        'Trả hàng cho nhà cung cấp thì mở phiếu nhập kho đã xác nhận, bấm Trả hàng.',
      'purchasingReturns.pick.empty':
        'Chưa có phiếu nhập kho nào còn hàng để trả. Chỉ trả được hàng đã nhập kho.',
      'purchasingScreens.request.take.nothing':
        'Không có đề xuất nào còn dòng cần mua của nhà cung cấp này. Thêm hàng thẳng vào PO.',
      'purchasingScreens.links.empty':
        'Chưa có chứng từ nào lập từ chứng từ này.',
      'purchasingScreens.order.empty.title': 'Chưa có PO mua hàng',
      'purchasingScreens.order.empty.description':
        'Mở đề xuất mua hàng đã xác nhận rồi bấm Lập đơn mua, hoặc lập PO ngay ở đây.',
      'purchasingScreens.receipt.empty.description':
        'Hàng về thì mở PO mua hàng, bấm Nhập kho.',
      'manufacturingScreens.fromOrder.workOrder.empty':
        'Đơn này không còn hàng nào để lập lệnh: hàng đã có lệnh đủ số, hoặc chưa có định mức mặc định. Chưa có định mức thì lập ở trang Định mức BOM.',
      'manufacturingScreens.fromOrder.rawMaterial.empty':
        'Không tính được nguyên liệu vì hàng của đơn chưa có định mức mặc định. Lập định mức ở trang Định mức BOM trước.',
      'manufacturingScreens.workOrder.empty.description':
        'Mở đơn hàng rồi bấm Lập lệnh sản xuất, hoặc tạo lệnh ngay ở đây từ một định mức đang dùng.',
      'manufacturingScreens.paper.list.empty':
        'Chưa có phiếu nào. Mở một lệnh sản xuất để lập.',
      // The groups of the menu (`dtvMenu.groups`), so that the trail over a page says the same.
      'navigation.home': 'Trang đầu',
      'catalogs.modules.sales.title': 'CRM',
      'moduleMap.fixedAssets': 'Máy móc',
      'sales.screens.order.status.toDeliverAndBill': 'Cần xuất kho',
      'sales.screens.order.update.progress': 'Đã xuất kho {{delivered}}',
      'salesCollect.payables.unbilledLead': 'Đã đặt, chưa xuất kho',
      'purchasingPay.home.items.unbilledReceipts': 'Hàng chưa nhập kho',
      // Máy móc: the states of a machine, and its repair.
      'accounting.asset.options.assetStatus.submitted': 'Đang chạy',
      'accounting.asset.options.assetStatus.outOfOrder': 'Đang sửa',
      'accounting.asset.options.assetStatus.inMaintenance': 'Tới hạn bảo trì',
      'accounting.assetRepair.title': 'Sửa chữa máy',
      'accounting.assetRepair.fields.asset': 'Máy',
      'accounting.assetRepair.fields.assetName': 'Máy',
      'accounting.assetRepair.options.repairStatus.pending': 'Đang sửa',
      'accounting.assetRepair.options.repairStatus.completed': 'Đã sửa xong',
      // The buttons and the column of an order (`client/project/dtvina/order/`).
      'shortForms.order.fromQuotation': 'Lấy hàng từ báo giá',
      'sales.screens.take.nothing':
        'Báo giá vừa chọn không còn hàng để lấy: đã nằm hết ở đơn hàng khác. Mở báo giá, xem tab Chứng từ để biết đơn nào.',
      'shortForms.view.makeDelivery': 'Xuất kho giao khách',
      'manufacturingScreens.fromOrder.workOrder.title': 'Lập lệnh sản xuất',
      'sales.screens.order.deliveredColumn': 'Đã xuất kho',
      // The button of a work order; the page of the menu keeps its name.
      'manufacturingScreens.workOrder.overview.issue':
        'Xuất nguyên liệu cho xưởng',
      'manufacturingScreens.workOrder.create.issue':
        'Xuất nguyên liệu cho xưởng',
      'purchasingScreens.order.receive': 'Nhập kho',
      // Job cards have no page: the way out is a button of the order.
      'accounting.errors.ACCOUNTING_MFG_PAPER_OPERATIONS_NOT_DONE':
        'Có công đoạn của lệnh chưa làm đủ số lượng này. Bấm Ghi sản lượng trên lệnh trước.',
      'docs.errors.ACCOUNTING_MFG_PAPER_OPERATIONS_NOT_DONE':
        'Có công đoạn của lệnh chưa làm đủ số lượng này. Bấm Ghi sản lượng trên lệnh trước.',
      // Money in and out, by the names of the menu.
      'sales.payment.listTitle': 'Phiếu thu',
      'moduleMap.entries.collections': 'Phiếu thu',
      'salesCollect.title': 'Phiếu thu',
      'salesCollect.modes.orders': 'Đặt cọc theo đơn hàng',
      'shortForms.view.advanceReceipt': 'Thu tiền cọc',
      'purchasingPay.title': 'Phiếu chi',
      // Mua hàng, by the names of the menu.
      'purchasingScreens.request.new': 'Lập đề xuất',
      'purchasingScreens.order.title': 'PO mua hàng',
      'purchasingScreens.order.kind': 'PO mua hàng',
      'purchasingScreens.order.newTitle': 'PO mua hàng mới',
      'shortForms.titles.purchaseOrder': 'PO mua hàng mới',
      'purchasingDocs.order.title': 'PO mua hàng',
      'purchasingPay.supplierPage.types.purchaseOrder': 'PO mua hàng',
      'purchasingScreens.invoice.sources.order': 'PO mua hàng',
      'accounting.paymentEntry.options.referenceDoctype.purchaseOrder':
        'PO mua hàng',
      // A machine is not moved here.
      'features.parts.fixedAssetsNoBooks': 'Máy, Sửa chữa, Bảo trì',
      'assetsOwn.homeText': 'Danh sách máy, sửa chữa và bảo trì.',
      'loginPage.slides.approve.body':
        'Đơn mua, đề nghị thanh toán, phiếu kho: mở ra xem, duyệt một lần cho nhiều phiếu.',
    },
    'en-US': {
      'manufacturingScreens.fromOrder.rawMaterial.enough':
        'Nothing more to buy: the materials are in the warehouse, or what is short is already on order.',
      // The warehouse of the workshop, by its one name; pages with nothing on them yet say where to begin.
      'manufacturingShort.wo.wip': 'Workshop',
      'manufacturingShort.view.wip': 'Workshop',
      'manufacturingShort.paper.workshopLeft':
        'The workshop has only {{qty}} left',
      'manufacturingShort.paper.workshopNone': 'None left in the workshop',
      'sales.returns.pick.empty':
        'No issue slip has goods left to return. Only goods already issued can come back.',
      'sales.returns.list.empty.description':
        'When a customer returns goods, open the confirmed issue slip and press Return.',
      'sales.screens.links.empty': 'Nothing was made from this paper yet.',
      'sales.screens.take.empty':
        'There is no quotation to take from. Make one first, or add the goods to the order directly.',
      'sales.screens.order.empty.description':
        'Make an order when a customer orders, or from a confirmed quotation.',
      'sales.screens.delivery.empty.description':
        'To deliver, open the sales order and press Issue goods to customer.',
      'sales.screens.takeOrder.empty':
        'No order waits for goods. An order shows here once it is confirmed.',
      'sales.screens.takeOrder.nothing':
        'These orders are issued in full, no line is left. Choose another order.',
      'salesCollect.empty.description':
        'Make a receipt here when a customer pays, or from the issue slip.',
      'purchasingPay.empty.description':
        'Make a payment here when a supplier is paid.',
      'purchasingPay.payables.empty.description':
        'Receipt slips not paid yet show here.',
      'purchasingReturns.list.empty.description':
        'To return goods to a supplier, open the confirmed receipt slip and press Return.',
      'purchasingReturns.pick.empty':
        'No receipt slip has goods left to return. Only goods already received can go back.',
      'purchasingScreens.request.take.nothing':
        'No request has a line left to buy from this supplier. Add the goods to the order directly.',
      'purchasingScreens.links.empty': 'Nothing was made from this paper yet.',
      'purchasingScreens.order.empty.description':
        'Open a confirmed purchase request and make the order from it, or make one here.',
      'purchasingScreens.receipt.empty.description':
        'When goods arrive, open the purchase order and receive from it.',
      'manufacturingScreens.fromOrder.workOrder.empty':
        'Nothing on this order needs a work order: the goods have one for the whole quantity, or have no default BOM yet. Make the BOM on the BOM page.',
      'manufacturingScreens.fromOrder.rawMaterial.empty':
        'The materials cannot be counted: the goods of this order have no default BOM. Make it on the BOM page first.',
      'manufacturingScreens.workOrder.empty.description':
        'Open a sales order and press Make work order, or make one here from a BOM in use.',
      'manufacturingScreens.paper.list.empty':
        'Nothing yet. Open a work order to make one.',
      'navigation.home': 'Home',
      'catalogs.modules.sales.title': 'CRM',
      'moduleMap.fixedAssets': 'Machines',
      'sales.screens.order.status.toDeliverAndBill': 'To issue',
      'sales.screens.order.update.progress': '{{delivered}} issued',
      'salesCollect.payables.unbilledLead': 'Ordered, not issued yet',
      'shortForms.order.fromQuotation': 'Take goods from a quotation',
      'sales.screens.take.nothing':
        'Nothing is left of the quotation chosen: other orders have it all. Open the quotation, its related papers name them.',
      'shortForms.view.makeDelivery': 'Issue goods to customer',
      'manufacturingScreens.fromOrder.workOrder.title': 'Make work order',
      'sales.screens.order.deliveredColumn': 'Issued',
      'manufacturingScreens.workOrder.overview.issue':
        'Issue materials to the workshop',
      'manufacturingScreens.workOrder.create.issue':
        'Issue materials to the workshop',
      'purchasingPay.home.items.unbilledReceipts': 'Goods not received yet',
      'accounting.errors.ACCOUNTING_MFG_PAPER_OPERATIONS_NOT_DONE':
        'An operation of the work order has not made this quantity yet. Press Record output on the work order first.',
      'docs.errors.ACCOUNTING_MFG_PAPER_OPERATIONS_NOT_DONE':
        'An operation of the work order has not made this quantity yet. Press Record output on the work order first.',
      'accounting.asset.options.assetStatus.submitted': 'Running',
      'accounting.asset.options.assetStatus.outOfOrder': 'Under repair',
      'accounting.asset.options.assetStatus.inMaintenance': 'Maintenance due',
      'accounting.assetRepair.title': 'Machine repairs',
      'accounting.assetRepair.fields.asset': 'Machine',
      'accounting.assetRepair.fields.assetName': 'Machine',
      'accounting.assetRepair.options.repairStatus.pending': 'Under repair',
      'accounting.assetRepair.options.repairStatus.completed': 'Repaired',
      'salesCollect.title': 'Receipts',
      'salesCollect.modes.orders': 'Deposits on orders',
      'shortForms.view.advanceReceipt': 'Take a deposit',
      'features.parts.fixedAssetsNoBooks': 'Machines, Repairs, Maintenance',
      'assetsOwn.homeText': 'Machines, repairs and maintenance.',
    },
    'zh-CN': {
      'manufacturingScreens.fromOrder.rawMaterial.enough':
        '无需再买：原料已在库，或所缺部分已下单在途。',
      // The warehouse of the workshop, by its one name; pages with nothing on them yet say where to begin.
      'manufacturingShort.wo.wip': '车间仓库',
      'manufacturingShort.view.wip': '车间仓库',
      // The day it is due; when the plan ends is said over its steps.
      'manufacturingShort.wo.end': '截止日期',
      'manufacturingShort.view.end': '截止日期',
      'manufacturing.workOrder.fields.expectedEndDate': '截止日期',
      'manufacturingScreens.workOrder.list.expectedEnd': '截止日期',
      'manufacturingShort.paper.workshopLeft': '车间仓库只剩 {{qty}}',
      'manufacturingShort.paper.workshopNone': '车间仓库已无此物料',
      'sales.returns.pick.empty':
        '没有可退货的出库单。只有已出库的货物才能退回。',
      'sales.returns.list.empty.description':
        '客户退货时，请打开已确认的出库单并点“退货”。',
      'sales.screens.links.empty': '尚未从此单据生成其他单据。',
      'sales.screens.take.empty':
        '没有可用的报价单。请先新建报价单，或直接在订单上添加货品。',
      'sales.screens.order.empty.description':
        '客户下单时新建订单，或从已确认的报价单生成。',
      'sales.screens.delivery.empty.description':
        '交货时，请打开订单并点“出库给客户”。',
      'sales.screens.takeOrder.empty':
        '没有待出库的订单。订单确认后才会显示在这里。',
      'sales.screens.takeOrder.nothing':
        '这些订单已全部出库，没有可取的行。请选择其他订单。',
      'salesCollect.empty.description':
        '客户付款时在此新建收款单，或从出库单收款。',
      'purchasingPay.empty.description': '向供应商付款时在此新建付款单。',
      'purchasingPay.payables.empty.description':
        '未付款的入库单会显示在这里。',
      'purchasingReturns.list.empty.description':
        '向供应商退货时，请打开已确认的入库单并点“退货”。',
      'purchasingReturns.pick.empty':
        '没有可退货的入库单。只有已入库的货物才能退回。',
      'purchasingScreens.request.take.nothing':
        '没有申请包含该供应商待采购的行。请直接在采购订单上添加货品。',
      'purchasingScreens.links.empty': '尚未从此单据生成其他单据。',
      'purchasingScreens.order.empty.description':
        '打开已确认的采购申请生成采购订单，或在此直接新建。',
      'purchasingScreens.receipt.empty.description':
        '货物到达时，请打开采购订单并点“入库”。',
      'manufacturingScreens.fromOrder.workOrder.empty':
        '此订单没有需要开工单的货品：已有足量工单，或还没有默认物料清单。没有清单时请先在物料清单页面新建。',
      'manufacturingScreens.fromOrder.rawMaterial.empty':
        '无法计算原料：此订单的货品没有默认物料清单。请先在物料清单页面新建。',
      'manufacturingScreens.workOrder.empty.description':
        '打开订单并点“开工单”，或在此从在用的物料清单新建。',
      'manufacturingScreens.paper.list.empty': '还没有单据。请打开工单新建。',
      'navigation.home': '首页',
      'catalogs.modules.sales.title': '客户关系',
      'moduleMap.fixedAssets': '设备',
      'sales.screens.order.status.toDeliverAndBill': '待出库',
      'sales.screens.order.update.progress': '已出库 {{delivered}}',
      'salesCollect.payables.unbilledLead': '已下单，未出库',
      'shortForms.order.fromQuotation': '从报价单取货品',
      'sales.screens.take.nothing':
        '所选报价单已无可取货品：已全部在其他订单上。请打开报价单，在相关单据中查看是哪张订单。',
      'shortForms.view.makeDelivery': '出库给客户',
      'manufacturingScreens.fromOrder.workOrder.title': '开工单',
      'sales.screens.order.deliveredColumn': '已出库',
      'manufacturingScreens.workOrder.overview.issue': '向车间发料',
      'manufacturingScreens.workOrder.create.issue': '向车间发料',
      'purchasingScreens.order.receive': '入库',
      'purchasingPay.home.items.unbilledReceipts': '未入库的货物',
      'accounting.errors.ACCOUNTING_MFG_PAPER_OPERATIONS_NOT_DONE':
        '工单有工序尚未完成此数量。请先在工单上点“记录产量”。',
      'docs.errors.ACCOUNTING_MFG_PAPER_OPERATIONS_NOT_DONE':
        '工单有工序尚未完成此数量。请先在工单上点“记录产量”。',
      'accounting.asset.options.assetStatus.submitted': '运行中',
      'accounting.asset.options.assetStatus.outOfOrder': '维修中',
      'accounting.asset.options.assetStatus.inMaintenance': '保养到期',
      'accounting.assetRepair.title': '设备维修',
      'accounting.assetRepair.fields.asset': '设备',
      'accounting.assetRepair.fields.assetName': '设备',
      'accounting.assetRepair.options.repairStatus.pending': '维修中',
      'accounting.assetRepair.options.repairStatus.completed': '已修好',
      'sales.payment.listTitle': '收款单',
      'moduleMap.entries.collections': '收款单',
      'salesCollect.title': '收款单',
      'salesCollect.modes.orders': '订单定金',
      'shortForms.view.advanceReceipt': '收定金',
      'purchasingPay.title': '付款单',
      'features.parts.fixedAssetsNoBooks': '设备、维修、保养',
      'assetsOwn.homeText': '设备清单、维修和保养。',
    },
  };

/** Where a language stands in `REFUSALS`. */
const AT: Readonly<Record<Language, 0 | 1 | 2>> = {
  'vi-VN': 0,
  'en-US': 1,
  'zh-CN': 2,
};

const sideOf = (root: string): Side =>
  /^sale/u.test(root) ? 'out' : /^purchas/u.test(root) ? 'in' : 'any';

/** The new words with the capitals of the old: "HOÁ ĐƠN", "Hoá đơn", "hoá đơn". */
function cased(old: string, word: string): string {
  if (old === old.toLowerCase()) return word;
  if (old.length > 1 && old === old.toUpperCase()) return word.toUpperCase();
  return old[0] === old[0].toLowerCase()
    ? word
    : word[0].toUpperCase() + word.slice(1);
}

/** What i18next fills in: `{{invoice}}` is a name, not a word. */
const FILLED = /(\{\{[^}]*\}\}|\$t\([^)]*\))/u;

function said(text: string, language: Language, side: Side): string {
  if (!NAMED[language].test(text)) return text;
  const words = (part: string): string =>
    RULES[language].reduce(
      (now, [pattern, word]) =>
        now.replace(pattern, (old: string, plural?: unknown) =>
          cased(
            old,
            word[side].replace('$1', typeof plural === 'string' ? plural : ''),
          ),
        ),
      part,
    );
  return text
    .split(FILLED)
    .map((part, at) => (at % 2 ? part : words(part)))
    .join('');
}

/** The language with the slips' words. The same object where nothing changes. */
export function plainWords<T>(resource: T, language: Language): T {
  const walk = (value: unknown, path: string, side: Side): unknown => {
    if (typeof value === 'string')
      return (
        SENTENCES[language][path] ??
        REFUSALS[REFUSAL_PATH.exec(path)?.[1] ?? '']?.[AT[language]] ??
        (REAL_INVOICE.test(path) ? value : said(value, language, side))
      );
    if (Array.isArray(value))
      return value.map((item, at) => walk(item, `${path}.${at}`, side));
    if (!value || typeof value !== 'object') return value;
    let copy: Record<string, unknown> | undefined;
    for (const [key, inner] of Object.entries(value)) {
      const next = walk(
        inner,
        path ? `${path}.${key}` : key,
        path ? side : sideOf(key),
      );
      if (next !== inner) (copy ??= { ...value })[key] = next;
    }
    return copy ?? value;
  };
  return walk(resource, '', 'any') as T;
}

/** What the language files export: the core's own tests read the core's words. */
export const activeWords = <T>(resource: T, language: Language): T =>
  underTest ? resource : plainWords(resource, language);
