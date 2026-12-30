import { underTest } from '../../../../server/features/project.js';

/**
 * Nobody at DT Vina writes an invoice, a delivery note or a purchase receipt in this application: goods come in on a "Phiếu
 * nhập kho" and go out on a "Phiếu xuất kho" (`.agents/rules/project.md`). The core's screens name the papers in hundreds of
 * strings, so the words are changed here, once, for the whole language, and not screen by screen.
 *
 * The side of the business is read from where a string lives: in the words of selling an invoice is a slip of goods out, in
 * those of buying one of goods in, elsewhere just a slip. A sentence the rules make clumsy is written out in `SENTENCES`.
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
      'navigation.home': 'Home',
      'catalogs.modules.sales.title': 'CRM',
      'moduleMap.fixedAssets': 'Machines',
      'sales.screens.order.status.toDeliverAndBill': 'To issue',
      'sales.screens.order.update.progress': '{{delivered}} issued',
      'salesCollect.payables.unbilledLead': 'Ordered, not issued yet',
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
      'navigation.home': '首页',
      'catalogs.modules.sales.title': '客户关系',
      'moduleMap.fixedAssets': '设备',
      'sales.screens.order.status.toDeliverAndBill': '待出库',
      'sales.screens.order.update.progress': '已出库 {{delivered}}',
      'salesCollect.payables.unbilledLead': '已下单，未出库',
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
