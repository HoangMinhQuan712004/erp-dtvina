/** The words of `client/project/dtvina/order/`. */
export const orderVi = {
  dtvOrder: {
    ship: 'Xuất kho giao khách',
    shipEarly: 'Xuất trước {{qty}} {{uom}}',
    shipEarlyAll: 'Xuất trước phần có sẵn',
    make: 'Lập lệnh sản xuất',
    openWork: 'Mở lệnh',
    buy: 'Đề xuất mua {{qty}} {{uom}}',
    buyAll: 'Đề xuất mua hàng thiếu',
    openPurchase: 'Mở đơn mua',
    openRequest: 'Mở đề xuất mua',
    issued: 'Xuất kho',
    states: {
      ship: 'Cần xuất kho',
      short: 'Thiếu hàng',
      making: 'Đang sản xuất',
      buying: 'Đang mua hàng',
    },
    next: {
      title: 'Việc tiếp theo',
      doneBy: 'Bộ phận {{department}} làm bước này',
      departments: {
        stock: 'Kho',
        production: 'Sản xuất',
        buying: 'Mua hàng',
        accounting: 'Kế toán',
      },
      paper: ', {{number}}',
      papers: ', {{number}} và {{more}} phiếu khác',
      due: ', cần hàng ngày {{date}}',
      ship: 'Kho có đủ {{left}} {{uom}}. Xuất kho giao khách.',
      service:
        'Đây là dịch vụ, không lấy hàng trong kho. Làm xong thì xuất kho để tính tiền khách.',
      short: 'Cần {{left}} {{uom}}, kho có {{onHand}}, thiếu {{missing}}.',
      shortHeld:
        'Cần {{left}} {{uom}}, kho có {{onHand}} nhưng {{held}} đã dành cho việc khác tới hạn trước, thiếu {{missing}}.',
      make: 'Hàng này xưởng tự làm: lập lệnh sản xuất.',
      makeRest:
        'Xưởng đang làm {{covered}}{{paper}}, còn {{rest}} chưa có lệnh: lập thêm lệnh sản xuất.',
      making:
        'Xưởng đang làm {{covered}} {{uom}}{{paper}}, xong {{done}} trên {{operations}} công đoạn.',
      makingPlain: 'Xưởng đang làm {{covered}} {{uom}}{{paper}}.',
      makingDone:
        'Xưởng đã xong các công đoạn của {{covered}} {{uom}}{{paper}}. Nhập thành phẩm vào kho rồi xuất kho giao khách.',
      makingDraft:
        'Đã lập lệnh làm {{covered}} {{uom}}{{paper}}, nhưng lệnh chưa xác nhận nên xưởng chưa làm. Mở lệnh để xác nhận.',
      buy: 'Hàng này mua về bán: đề xuất mua thêm.',
      buyRest:
        'Đang mua {{covered}}{{paper}}, còn {{rest}} chưa ai mua: đề xuất mua thêm.',
      buying: 'Đang mua {{covered}} {{uom}}{{paper}}{{due}}.',
      requested:
        'Đã đề xuất mua {{covered}} {{uom}}{{paper}}{{due}}. Mua hàng xác nhận rồi đặt nhà cung cấp.',
      partly: 'Có thể giao trước {{ready}} {{uom}}.',
      elsewhere:
        '{{warehouse}} còn {{qty}} {{uom}}: chuyển kho, hoặc đổi kho trên phiếu xuất.',
      owed: 'Đã giao đủ. Khách còn nợ {{amount}} đ.',
      owes: 'Đã giao đủ. Khách chưa trả hết tiền.',
      done: 'Đơn đã xong.',
    },
    menu: {
      rawMaterial: 'Đề xuất mua nguyên liệu',
      buyGoods: 'Đề xuất mua hàng bán',
      hints: {
        workOrder: 'Giao xưởng làm hàng cho đơn này',
        rawMaterial: 'Mua vật tư để xưởng làm đơn này',
        buyGoods: 'Mua thêm hàng bán thẳng đang thiếu',
        advance: 'Khách trả trước khi giao hàng',
      },
    },
    materials: {
      lines: 'Mua nguyên liệu để làm',
      line: '{{item}}, {{qty}} {{uom}}',
      rule: 'Phải mua = cần, trừ phần còn dùng được (tồn + đang về - đang giữ). Đang về gồm cả đề xuất chưa đặt hàng.',
      item: 'Nguyên liệu',
      need: 'Cần',
      onHand: 'Tồn',
      held: 'Đang giữ',
      coming: 'Đang về',
      missing: 'Phải mua',
      heldBy: 'Đang giữ cho',
      asked: 'Đơn này đã đề xuất mua {{qty}}',
      heldMore: 'và {{count}} phiếu khác',
      workOrder: 'một lệnh sản xuất',
      salesOrder: 'một đơn hàng',
      count: 'Mua {{count}} loại nguyên liệu',
      enough: 'Đủ nguyên liệu, không phải mua',
      plenty: 'Đủ',
      before: 'Đơn này đã đề xuất ở',
      oneRequest: 'một phiếu bạn chưa được mở',
      beforeRest: 'Bảng dưới chỉ tính phần còn thiếu thêm.',
      make: 'Tạo đề xuất mua',
      empty: 'Đơn này không còn hàng nào xưởng phải làm.',
      failed: 'Chưa tính được nguyên liệu. Đóng rồi mở lại.',
    },
    request: {
      made: 'Đã tạo đề xuất mua {{number}}, còn là nháp',
      had: 'Đơn này đã có đề xuất mua {{number}}',
      enough: 'Phần thiếu đã có đề xuất hoặc đơn mua, không phải mua thêm',
      failed: 'Chưa tạo được đề xuất mua. Thử lại.',
    },
  },
};
