/**
 * Refusals of the core, met on the way from an order to its money, that said what is wrong and not what to do about it. Each says
 * what, then what to press or whom to ask, by the names of the menu and of the buttons. A refusal lives under `docs.errors` and
 * again under `sales.errors` or `accounting.errors`; `plain-words.ts` puts the one sentence in every place its code is found.
 *
 * What is filled in (`{{item}}`) is what the core fills in, and "Not enough stock" keeps its beginning up to `{{detail}}`: the
 * forms of the core look for it.
 */
export const REFUSALS: Readonly<
  Record<string, readonly [vi: string, en: string, zh: string]>
> = {
  // Stock.
  ACCOUNTING_STOCK_NEGATIVE: [
    'Không đủ hàng trong kho (đang có / cần): {{detail}}. Giảm số lượng, hoặc chờ nhập thêm hàng rồi xác nhận lại.',
    'Not enough stock (there / needed): {{detail}}. Lower the quantity, or confirm again once more goods are in.',
    '库存不足（现有 / 需要）：{{detail}}。请减少数量，或等货物入库后再确认。',
  ],
  ACCOUNTING_STOCK_FROZEN: [
    'Sổ kho đã khoá tới sau ngày ghi trên phiếu. Đổi ngày phiếu sang ngày chưa khoá, hoặc nhờ quản trị mở khoá ở Thiết lập kho.',
    'Stock is locked past the date of this slip. Take a later date, or ask the administrator to unlock it in the stock settings.',
    '库存账已锁定到此单日期之后。请改用未锁定的日期，或请管理员在库存设置中解锁。',
  ],
  ACCOUNTING_STOCK_BACKDATED: [
    'Bạn không được ghi phiếu kho lùi ngày. Đổi ngày phiếu thành hôm nay, hoặc nhờ người được ghi lùi ngày.',
    'You may not write stock papers for a past day. Set the date to today, or ask someone who may.',
    '您不能补记过去日期的库存单。请把日期改为今天，或请有权限的人处理。',
  ],
  ACCOUNTING_STOCK_CLOSED: [
    'Sổ kho đã khoá tới sau ngày ghi trên phiếu. Đổi ngày phiếu sang ngày sau ngày khoá, hoặc nhờ người khoá sổ kho mở lại.',
    'Stock is closed past the date of this slip. Take a day after the closing, or ask whoever closed it to open it again.',
    '库存已结账到此单日期之后。请改用结账日之后的日期，或请结账人重新打开。',
  ],
  ACCOUNTING_STOCK_EMPTY: [
    'Phiếu chưa có dòng hàng nào. Thêm ít nhất một mặt hàng và số lượng.',
    'The slip has no line yet. Add at least one item and its quantity.',
    '单据还没有任何行。请至少添加一种物料和数量。',
  ],
  ACCOUNTING_STOCK_NOT_STOCK_ITEM: [
    'Mặt hàng này không theo dõi tồn kho nên không nhập, xuất được. Bỏ dòng này, hoặc bật "Quản lý tồn kho" trên thẻ mặt hàng.',
    'No stock is kept of this item, so it cannot move in or out. Take the line off, or switch stock keeping on in the item card.',
    '此物料不管理库存，不能出入库。请删除此行，或在物料卡上启用库存管理。',
  ],
  ACCOUNTING_STOCK_ITEM_EXPIRED: [
    'Mặt hàng đã ngừng dùng từ ngày ghi trên thẻ. Chọn mặt hàng khác, hoặc sửa ngày "Ngừng dùng từ" trên thẻ mặt hàng.',
    'The item is out of use since the day on its card. Choose another item, or change that day on the card.',
    '此物料已按卡上日期停用。请选择其他物料，或在物料卡上修改停用日期。',
  ],
  ACCOUNTING_STOCK_RATE_MISSING: [
    'Mặt hàng chưa có giá vốn vì chưa nhập kho lần nào có giá. Điền đơn giá ở dòng này, hoặc nhập kho có giá trước.',
    'The item has no cost: nothing came in at a price yet. Fill in the rate on this line, or receive some at a price first.',
    '此物料没有成本价：还没有带价入库。请在此行填写单价，或先带价入库。',
  ],

  // Selling.
  SALES_QUOTATION_LOST: [
    'Báo giá {{number}} đã báo mất nên không dùng tiếp được. Lập báo giá mới cho khách.',
    'Quotation {{number}} is marked lost and cannot be used. Make a new one for the customer.',
    '报价单 {{number}} 已标记丢单，不能继续使用。请为客户新建报价单。',
  ],
  SALES_QUOTATION_MISMATCH: [
    'Đơn khác khách hàng hoặc khác loại tiền với báo giá {{number}}. Chọn đúng khách và loại tiền của báo giá, hoặc bỏ các dòng lấy từ báo giá này.',
    'The order has another customer or currency than quotation {{number}}. Take those of the quotation, or remove the lines taken from it.',
    '订单的客户或币种与报价单 {{number}} 不同。请选用报价单的客户和币种，或删除取自该报价单的行。',
  ],
  SALES_QUOTATION_HAS_ORDER: [
    'Báo giá {{number}} đã có đơn hàng nên không báo mất hay báo giá lại được. Muốn đổi hàng hoặc giá thì sửa trên đơn hàng.',
    'Quotation {{number}} already has an order, so it cannot be lost or quoted again. Change the goods or prices on the order.',
    '报价单 {{number}} 已有订单，不能标记丢单或重新报价。如需更改货品或价格，请在订单上修改。',
  ],
  SALES_PRICE_BELOW_COST: [
    'Giá bán của {{item}} thấp hơn giá vốn hoặc giá mua gần nhất. Tăng đơn giá, hoặc nhờ quản trị đổi "Bán dưới giá vốn" ở Thiết lập bán hàng.',
    '{{item}} sells below its cost or its last buying price. Raise the price, or ask the administrator to allow it in the selling settings.',
    '{{item}} 的售价低于成本或最近采购价。请提高单价，或请管理员在销售设置中允许低于成本销售。',
  ],
  SALES_ORDER_CLOSED: [
    'Đơn {{number}} đã đóng nên không sửa được. Mở đơn, bấm Mở lại đơn rồi sửa.',
    'Order {{number}} is closed and cannot be changed. Open it, press Reopen, then change it.',
    '订单 {{number}} 已关闭，不能修改。请打开订单并重新开启后再修改。',
  ],
  SALES_ORDER_ON_HOLD: [
    'Đơn {{number}} đang tạm dừng hoặc đã đóng nên chưa xuất kho được. Nhờ Kinh doanh mở đơn, bấm Tiếp tục đơn hoặc Mở lại đơn.',
    'Order {{number}} is paused or closed, so nothing can be issued. Ask Sales to resume or reopen the order.',
    '订单 {{number}} 已暂停或关闭，暂不能出库。请让销售继续或重新开启订单。',
  ],
  SALES_ORDER_NOT_DELIVERABLE: [
    'Đơn {{number}} chưa xác nhận hoặc đã huỷ nên chưa xuất kho được. Nhờ Kinh doanh xác nhận đơn trước.',
    'Order {{number}} is not confirmed or is cancelled, so nothing can be issued. Ask Sales to confirm it first.',
    '订单 {{number}} 未确认或已取消，暂不能出库。请先让销售确认订单。',
  ],
  SALES_OVER_DELIVERY: [
    '{{item}}: xuất {{qty}} nhưng đơn chỉ còn chờ {{remaining}}. Giảm số lượng, hoặc nhờ Kinh doanh bấm Sửa đơn để tăng số đặt.',
    '{{item}}: {{qty}} is issued but the order waits for {{remaining}} only. Lower the quantity, or ask Sales to raise it on the order.',
    '{{item}}：出库 {{qty}}，但订单只剩 {{remaining}} 待出。请减少数量，或请销售在订单上增加数量。',
  ],
  SALES_ORDER_MISMATCH: [
    'Dòng hàng khác khách, mặt hàng hoặc đơn vị tính so với đơn bán. Xoá dòng này rồi lấy lại hàng từ đơn.',
    'The line has another customer, item or unit than the order. Remove it and take the goods from the order again.',
    '此行的客户、物料或单位与订单不同。请删除此行，再从订单重新取货。',
  ],
  SALES_QTY_BELOW_DELIVERED: [
    'Số lượng {{item}} không được nhỏ hơn số đã xuất kho ({{delivered, number}}). Nhập từ số đó trở lên; muốn giảm nữa thì trả hàng trước.',
    'The quantity of {{item}} cannot be below what was issued ({{delivered, number}}). Enter that or more; to go lower, return the goods first.',
    '{{item}} 的数量不能小于已出库数（{{delivered, number}}）。请填写不小于该数的数量；如需再减，请先办理退货。',
  ],

  // Buying.
  PURCHASING_PO_NO_ITEMS: [
    'PO chưa có dòng hàng nào. Thêm mặt hàng, hoặc bấm Lấy từ đề xuất mua hàng.',
    'The order has no line yet. Add an item, or take the lines from a purchase request.',
    '采购订单还没有任何行。请添加物料，或从采购申请取行。',
  ],
  PURCHASING_PO_SUPPLIER_HOLD: [
    'Nhà cung cấp {{supplier}} đang bị tạm khoá giao dịch. Chọn nhà cung cấp khác, hoặc nhờ người quản lý mua hàng bỏ "Tạm khoá giao dịch" trên thẻ nhà cung cấp.',
    'Supplier {{supplier}} is on hold. Choose another one, or ask the buying manager to take the hold off the supplier.',
    '供应商 {{supplier}} 已暂停交易。请选择其他供应商，或请采购主管在供应商卡上取消暂停。',
  ],
  PURCHASING_PO_ON_HOLD: [
    'PO {{number}} đang tạm giữ nên chưa nhập kho được. Nhờ Mua hàng mở PO, bấm Tiếp tục đơn.',
    'Purchase order {{number}} is on hold, so nothing can be received. Ask Purchasing to resume it.',
    '采购订单 {{number}} 已暂停，暂不能入库。请让采购继续该订单。',
  ],
  PURCHASING_PO_CLOSED: [
    'PO {{number}} đã đóng. Muốn làm tiếp thì mở PO, bấm Mở lại đơn.',
    'Purchase order {{number}} is closed. To go on with it, open it and press Reopen.',
    '采购订单 {{number}} 已关闭。如需继续，请打开并重新开启。',
  ],
  PURCHASING_PO_NOT_APPROVED: [
    'PO {{number}} chưa xác nhận hoặc đã huỷ. Nhờ Mua hàng xác nhận PO trước.',
    'Purchase order {{number}} is not confirmed or is cancelled. Ask Purchasing to confirm it first.',
    '采购订单 {{number}} 未确认或已取消。请先让采购确认。',
  ],
  PURCHASING_PO_LINE_IN_USE: [
    '{{item}}: dòng này đã nhập kho nên không bỏ được. Giữ dòng và giảm số lượng về đúng số đã nhập.',
    '{{item}}: goods of this line already came in, so it cannot be removed. Keep it and lower its quantity to what came in.',
    '{{item}}：此行已有入库，不能删除。请保留此行，把数量减到已入库数。',
  ],
  PURCHASING_PO_OVER_REQUEST: [
    '{{item}}: đặt {{qty}} nhưng đề xuất chỉ còn {{remaining}}. Giảm số lượng, phần mua thêm thì ghi ở một dòng riêng.',
    '{{item}}: {{qty}} is ordered but the request has {{remaining}} left. Lower the quantity; put what is bought besides on a line of its own.',
    '{{item}}：订购 {{qty}}，但申请只剩 {{remaining}}。请减少数量，额外采购的部分另起一行。',
  ],
  PURCHASING_PR_RATE_REQUIRED: [
    '{{item}}: chưa có đơn giá. Điền giá mua, hoặc nhờ Mua hàng điền giá trên PO.',
    '{{item}} has no price yet. Fill in the buying price, or ask Purchasing to put it on the purchase order.',
    '{{item}} 还没有单价。请填写采购价，或请采购在采购订单上填写。',
  ],
  PURCHASING_PR_OVER_ORDER: [
    '{{item}}: nhập {{qty}} nhưng PO chỉ còn chờ {{remaining}}. Giảm số lượng, hoặc nhờ Mua hàng tăng số đặt trên PO.',
    '{{item}}: {{qty}} comes in but the purchase order waits for {{remaining}} only. Lower the quantity, or ask Purchasing to raise it on the order.',
    '{{item}}：入库 {{qty}}，但采购订单只剩 {{remaining}} 待收。请减少数量，或请采购增加订购数量。',
  ],
  PURCHASING_PR_PO_REQUIRED: [
    '{{item}}: phải có PO mua hàng mới nhập kho được. Nhờ Mua hàng lập PO, rồi bấm Nhập kho trên PO đó.',
    '{{item}} can only come in on a purchase order. Ask Purchasing to make one, then receive from it.',
    '{{item}} 必须有采购订单才能入库。请让采购先开采购订单，再从该订单入库。',
  ],
  PURCHASING_MR_NO_ITEMS: [
    'Đề xuất chưa có dòng hàng nào. Thêm mặt hàng cần mua và số lượng.',
    'The request has no line yet. Add what has to be bought and how much.',
    '申请还没有任何行。请添加要采购的物料和数量。',
  ],
  PURCHASING_MR_CLOSED: [
    'Đề xuất {{number}} đã đóng. Muốn mua tiếp thì mở đề xuất, bấm Mở lại đề xuất, hoặc lập đề xuất mới.',
    'Request {{number}} is closed. To go on buying, open it and press Reopen, or make a new one.',
    '申请 {{number}} 已关闭。如需继续采购，请重新开启，或新建申请。',
  ],
  PURCHASING_MR_NOT_APPROVED: [
    'Đề xuất {{number}} chưa xác nhận hoặc đã huỷ nên chưa đặt mua được. Mở đề xuất để xác nhận trước.',
    'Request {{number}} is not confirmed or is cancelled, so nothing can be ordered from it. Open it and confirm it first.',
    '申请 {{number}} 未确认或已取消，暂不能下单。请先打开并确认。',
  ],
  PURCHASING_MR_NOTHING_LEFT: [
    'Đề xuất này đã đặt mua đủ, không còn dòng nào để lập PO. Cần thêm thì lập đề xuất mới.',
    'Everything on this request is ordered. If more is needed, make a new request.',
    '此申请已全部下单。如需更多，请新建申请。',
  ],

  // Production.
  ACCOUNTING_MFG_WO_BOM_NOT_USABLE: [
    'Định mức này chưa xác nhận hoặc đã ngừng dùng nên chưa lập lệnh được. Mở định mức để xác nhận, hoặc chọn định mức khác.',
    'This BOM is not confirmed or is out of use, so no work order can be made from it. Confirm it, or choose another one.',
    '此物料清单未确认或已停用，不能开工单。请先确认，或选择其他清单。',
  ],
  ACCOUNTING_MFG_WO_BOM_ITEM: [
    'Định mức này làm ra mặt hàng khác. Chọn định mức của đúng mặt hàng trên lệnh.',
    'This BOM makes another item. Choose a BOM of the item on the order.',
    '此物料清单生产的是其他物料。请选择工单物料对应的清单。',
  ],
  ACCOUNTING_MFG_WO_SO_STATE: [
    'Đơn hàng này chưa xác nhận, đang tạm dừng hoặc đã đóng nên chưa lập lệnh được. Nhờ Kinh doanh xác nhận hoặc mở lại đơn trước.',
    'This order is not confirmed, is paused or is closed, so no work order can be made for it. Ask Sales to confirm or reopen it first.',
    '此订单未确认、已暂停或已关闭，不能开工单。请先让销售确认或重新开启订单。',
  ],
  ACCOUNTING_MFG_PAPER_WO_STATE: [
    'Lệnh này chưa xác nhận, đã xong, đang tạm dừng hoặc đã đóng nên không xuất hay nhập được. Mở lệnh để xác nhận, hoặc bấm Tiếp tục lệnh hay Mở lại lệnh.',
    'This work order is not confirmed, or is done, paused or closed, so nothing goes in or out. Open it to confirm, resume or reopen it.',
    '此工单未确认、已完成、已暂停或已关闭，不能出入库。请打开工单确认、继续或重新开启。',
  ],
  ACCOUNTING_MFG_PAPER_RETURN_STATE: [
    'Lệnh còn đang làm nên chưa trả nguyên liệu thừa được. Nhập đủ thành phẩm hoặc đóng lệnh trước, rồi trả về kho.',
    'The work order is still going, so nothing is left over yet. Take in all the finished goods or close it, then return the rest.',
    '工单仍在生产，暂不能退回余料。请先入库全部成品或关闭工单，再退料。',
  ],
  ACCOUNTING_MFG_PAPER_ENTRY_DUPLICATE: [
    'Các phiếu nhập thành phẩm đã lập đủ số lượng của lệnh này. Mở tab Chứng từ của lệnh, xác nhận phiếu nháp nếu còn.',
    'The entries already made cover the whole quantity of this work order. Look at its related papers and confirm any draft left.',
    '已开的成品入库单已满足此工单的全部数量。请查看工单的相关单据，如有草稿请确认。',
  ],
  ACCOUNTING_MFG_PAPER_PRODUCED_EXCESS: [
    'Số thành phẩm nhập nhiều hơn số lượng của lệnh. Giảm số lượng, phần làm dư thì lập lệnh khác.',
    'More finished goods come in than the work order makes. Lower the quantity, and make another work order for the rest.',
    '入库成品多于工单数量。请减少数量，多出的部分另开工单。',
  ],

  // Money.
  SALES_RECEIPT_ORDER_CLOSED: [
    'Đơn {{number}} đã đóng hoặc đã xuất kho đủ nên không thu cọc nữa. Thu tiền theo phiếu xuất kho của đơn.',
    'Order {{number}} is closed or issued in full, so it takes no more deposit. Collect on its issue slips.',
    '订单 {{number}} 已关闭或已全部出库，不再收定金。请按该订单的出库单收款。',
  ],
  SALES_RECEIPT_EXCEEDS_OUTSTANDING: [
    'Số thu nhiều hơn số khách còn nợ của phiếu {{number}}. Nhập đúng số còn nợ, phần dư thì ghi là tiền khách trả trước.',
    'More is collected than slip {{number}} still owes. Enter what is owed, and take the rest as paid in advance.',
    '收款多于单据 {{number}} 的未收金额。请填写未收金额，多余部分记为客户预付。',
  ],
  SALES_RECEIPT_CUSTOMER_MISMATCH: [
    'Chứng từ {{number}} là của khách hàng khác. Bỏ chọn chứng từ này, hoặc chọn lại khách hàng.',
    '{{number}} belongs to another customer. Take it off, or choose the customer again.',
    '单据 {{number}} 属于其他客户。请取消选择，或重新选择客户。',
  ],
  SALES_RECEIPT_AMOUNT_SHORT: [
    'Số tiền thu ít hơn tổng các phiếu đã chọn. Bỏ bớt phiếu, hoặc sửa số tiền ở từng phiếu cho bằng số thu.',
    'Less is collected than the slips chosen add up to. Take some off, or change their amounts to match.',
    '收款少于所选单据合计。请减少所选单据，或修改各单金额使其相符。',
  ],
  PURCHASING_PAY_NOTHING: [
    'Phiếu đã chọn không còn gì để trả, hoặc chưa chọn phiếu nào. Chọn phiếu nhập kho hay PO còn nợ rồi nhập số tiền.',
    'The paper chosen has nothing left to pay, or none is chosen. Choose a receipt slip or purchase order still owed and enter the amount.',
    '所选单据已无应付金额，或尚未选择。请选择仍有欠款的入库单或采购订单，并填写金额。',
  ],
  PURCHASING_PAY_OVER: [
    'Số trả nhiều hơn số còn nợ của {{number}}. Nhập nhiều nhất bằng số còn nợ.',
    'More is paid than {{number}} still owes. Enter what is owed at most.',
    '付款多于 {{number}} 的未付金额。请填写不超过未付的金额。',
  ],

  // Any paper.
  SOURCE_NOT_READY: [
    'Chứng từ gốc chưa xác nhận, hoặc đã đóng hay huỷ. Mở chứng từ gốc để xác nhận trước, rồi làm lại bước này.',
    'The paper this is made from is not confirmed, or is closed or cancelled. Open and confirm it first, then try again.',
    '来源单据未确认，或已关闭、取消。请先打开并确认来源单据，再重试。',
  ],
  SOURCE_NOT_FOUND: [
    'Không tìm thấy chứng từ gốc, hoặc bạn không có quyền xem. Kiểm tra lại số chứng từ, hoặc nhờ quản trị cấp quyền xem.',
    'The paper this is made from was not found, or you may not view it. Check its number, or ask the administrator for the right.',
    '找不到来源单据，或您无权查看。请核对单号，或请管理员授予查看权限。',
  ],
  DOC_NOT_FOUND: [
    'Không tìm thấy chứng từ, hoặc bạn không có quyền xem. Kiểm tra lại số chứng từ, hoặc nhờ quản trị cấp quyền xem.',
    'The paper was not found, or you may not view it. Check its number, or ask the administrator for the right.',
    '找不到单据，或您无权查看。请核对单号，或请管理员授予查看权限。',
  ],
};

/** The places a refusal is worded: its code follows. */
export const REFUSAL_PATH = /^(?:docs|sales|accounting)\.errors\.(\w+)$/u;
