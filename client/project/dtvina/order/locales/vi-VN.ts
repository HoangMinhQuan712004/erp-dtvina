/** The words of `client/project/dtvina/order/`. */
export const orderVi = {
  dtvOrder: {
    ship: 'Xuất kho giao khách',
    shipEarly: 'Xuất trước {{qty}} {{uom}}',
    shipEarlyAll: 'Xuất trước phần có sẵn',
    make: 'Lập lệnh sản xuất',
    openOrder: 'Mở đơn hàng',
    openWork: 'Mở lệnh',
    buy: 'Đề xuất mua {{qty}} {{uom}}',
    buyAll: 'Đề xuất mua hàng thiếu',
    receive: 'Nhập kho',
    openPurchase: 'Mở đơn mua',
    openRequest: 'Mở đề xuất mua',
    issued: 'Xuất kho',
    states: {
      ship: 'Cần xuất kho',
      short: 'Thiếu hàng',
      making: 'Đang sản xuất',
      buying: 'Chờ hàng về',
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
      buying:
        'Chờ hàng về: đang mua {{covered}} {{uom}}{{paper}}{{due}}. Không cần mua thêm, nhận hàng về là giao được.',
      requested:
        'Đã đề xuất mua {{covered}} {{uom}}{{paper}}{{due}}, chưa đặt hàng. Mua hàng xác nhận rồi đặt nhà cung cấp.',
      late: 'Không kịp ngày giao {{date}}: còn ít nhất {{days}} ngày làm.',
      lateEnd:
        'Không kịp ngày dự kiến xong {{date}}: còn ít nhất {{days}} ngày làm.',
      partly: 'Có thể giao trước {{ready}} {{uom}}.',
      elsewhere:
        '{{warehouse}} còn {{qty}} {{uom}}: chuyển kho, hoặc đổi kho trên phiếu xuất.',
      owed: 'Đã giao đủ. Khách còn nợ {{amount}} đ.',
      owes: 'Đã giao đủ. Khách chưa trả hết tiền.',
      done: 'Đơn đã xong.',
      promised: ', hẹn {{date}}',
      overdue: ', trễ {{days}} ngày',
    },
    short: {
      title: 'Thiếu nguyên liệu',
      item: '{{item}} thiếu {{missing}} {{uom}} ({{why}}).',
      need: 'cần {{qty}}',
      have: 'có {{qty}}',
      coming: 'đã đặt hoặc đề xuất {{qty}}',
      held: 'đã dành {{qty}} cho việc khác',
      buyOne: 'Đề xuất mua loại này',
      buyMany: 'Đề xuất mua {{count}} loại này',
      enoughToMake: 'Đủ nguyên liệu trong kho, lập lệnh được.',
      papers: {
        materialRequest: 'một đề xuất mua',
        purchaseOrder: 'một đơn mua',
        workOrder: 'một lệnh sản xuất',
      },
      waitsTitle: 'Chờ hàng về',
      waits:
        '{{item}}: cần {{need}} {{uom}}, kho có {{onHand}}, thiếu {{short}}.',
      waitsHeld:
        '{{item}}: cần {{need}} {{uom}}, kho có {{onHand}} nhưng {{others}} đã dành cho việc khác tới hạn trước, thiếu {{short}}.',
      thenReceive: 'Không cần mua thêm, nhận hàng về là làm được.',
      thenOrder:
        'Không cần đề xuất thêm. Mua hàng đặt nhà cung cấp, hàng về là làm được.',
      thenMade: 'Không cần mua thêm, xưởng làm xong là dùng được.',
      early:
        'Phần có trong kho xuất trước được: số lượng của dòng thiếu đã điền bằng số đang có, tích dòng đó để xuất.',
      by: {
        purchaseOrder: 'Đang về {{qty}} theo {{paper}}{{due}}.',
        materialRequest:
          'Đã đề xuất mua {{qty}} ở {{paper}}{{status}}{{due}}, chưa đặt hàng.',
        workOrder: 'Xưởng đang làm {{qty}} theo {{paper}}.',
      },
    },
    requestStates: {
      draft: 'nháp',
      returned: 'bị trả lại',
      review: 'chờ duyệt',
      approved: 'đã xác nhận, chưa đặt mua',
      active: 'đang đặt mua',
      paused: 'tạm dừng',
      completed: 'đã đặt mua xong',
    },
    work: {
      issueDraft:
        'Có phiếu xuất nháp {{papers}}, chưa xác nhận nên xưởng chưa nhận gì.',
      issueDraftMore:
        'Có phiếu xuất nháp {{papers}}, chưa xác nhận nên xưởng chưa nhận phần nguyên liệu này.',
      receivePart:
        'Nguyên liệu ở xưởng chưa đủ cho {{qty}} {{uom}} đã làm xong. Nhập phần làm được, hoặc xuất thêm nguyên liệu:',
      enough:
        'Đủ nguyên liệu trong kho. Xuất nguyên liệu cho xưởng: đưa vật tư từ kho vào xưởng để làm lệnh này.',
      issue: 'Xuất nguyên liệu cho xưởng',
      notIssued: 'Lệnh này chưa xuất nguyên liệu cho xưởng',
      partIssued: 'Nguyên liệu đã xuất chỉ đủ làm {{enough}} trên {{total}}',
      firstOnly:
        'Công đoạn đầu vẫn ghi được. Từ công đoạn thứ hai, chỉ ghi được số cái mà nguyên liệu đã xuất đủ làm.',
      shopShort: 'Kho xưởng thiếu nguyên liệu',
      cannotReceive:
        'Đã làm xong {{qty}} {{uom}} nhưng chưa nhập thành phẩm được:',
      lack: '{{item}}: cần {{need}} {{uom}}, xưởng đang có {{inShop}}, thiếu {{missing}}',
      issueHint: 'Đưa vật tư từ kho vào xưởng để làm lệnh này',
      kindsEnough: '{{count}} loại, đủ trong kho',
      inStock: 'kho có {{qty}}',
      kinds: '{{count}} loại: {{states}}',
      states: {
        issued: '{{count}} loại đã xuất hết',
        enough: '{{count}} loại đủ trong kho',
        waits: '{{count}} loại chờ hàng về',
        buy: '{{count}} loại phải mua',
      },
    },
    waiting: {
      short: '{{paper}} vẫn thiếu {{lacks}}.',
      lack: '{{qty}} {{uom}} {{item}}',
      kinds: '{{count}} loại khác',
      issue: '{{paper}} đã đủ nguyên liệu, xuất cho xưởng được.',
      confirm:
        '{{paper}} đã đủ nguyên liệu. Mở lệnh để xác nhận, rồi xuất cho xưởng.',
      make: '{{paper}} đã đủ nguyên liệu, lập lệnh sản xuất được.',
      ship: '{{paper}} đã đủ hàng, xuất kho giao khách được.',
      more: 'Còn {{count}} phiếu khác cũng chờ hàng này.',
      workOrder: 'Một lệnh sản xuất',
      salesOrder: 'Một đơn hàng',
    },
    shortages: {
      title: 'Đang thiếu {{count}} mặt hàng.',
      open: '{{count}} mặt hàng chưa có ai đề xuất đủ.',
      allAsked: 'Không cần mua thêm, tất cả đang chờ hàng về.',
      none: 'Không thiếu mặt hàng nào',
      short: 'thiếu {{qty}} {{uom}}',
      for: 'cho',
      more: 'và {{count}} phiếu khác',
      missing: 'Còn phải đề xuất {{qty}}',
      asked: 'Chờ hàng về, không cần mua thêm',
      failed: 'Chưa đọc được hàng đang thiếu. Tải lại trang.',
    },
    quotations: {
      take: 'Lấy hàng từ báo giá',
      more: 'Lấy thêm từ báo giá',
      taken: 'Đã lấy từ {{numbers}}',
      spent: 'Báo giá {{number}} đã nằm hết ở',
      gone: 'Báo giá {{number}} không còn hàng để lấy: đã nằm ở {{orders}}.',
      nothing: 'Báo giá {{number}} không còn hàng để lấy.',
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
      heldMore: 'và {{count}} phiếu khác',
      workOrder: 'một lệnh sản xuất',
      salesOrder: 'một đơn hàng',
      count: 'Mua {{count}} loại nguyên liệu',
      enough: 'Đủ trong kho, không phải mua',
      plenty: 'Đủ trong kho',
      before: 'Đơn này đã đề xuất ở',
      oneRequest: 'một phiếu bạn chưa được mở',
      beforeRest: 'Bảng dưới chỉ tính phần còn thiếu thêm.',
      make: 'Tạo đề xuất mua',
      empty: 'Đơn này không còn hàng nào xưởng phải làm.',
      failed: 'Chưa tính được nguyên liệu. Đóng rồi mở lại.',
      waits: 'Không phải mua thêm, {{count}} loại chờ hàng về',
      onItsWay: 'Chờ hàng về',
    },
    request: {
      made: 'Đã tạo đề xuất mua {{number}}, còn là nháp',
      had: 'Đơn này đã có đề xuất mua {{number}}',
      enough: 'Phần thiếu đã có đề xuất hoặc đơn mua, không phải mua thêm',
      failed: 'Chưa tạo được đề xuất mua. Thử lại.',
    },
  },
};
