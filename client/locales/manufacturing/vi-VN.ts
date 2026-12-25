import { mergeLocale, withDocsErrors } from './merge.js';
import { screensLocale } from './screens.js';
/** Sản xuất, đợt 0 (docs/design/san-xuat-fields/dot-0-nen.md): công tắc, hai danh mục, thiết lập, quyền, tên các chứng từ. */
const core = {
  features: {
    parts: {
      manufacturing:
        'Công đoạn, Trạm, Thiết lập sản xuất; về sau Định mức, Lệnh sản xuất, Phiếu công đoạn, Xuất nguyên liệu, Nhập thành phẩm',
    },
  },
  docs: {
    subsystems: { manufacturing: 'Sản xuất' },
  },
  catalogs: {
    modules: {
      manufacturing: {
        title: 'Sản xuất',
        titleRail: 'Sản xuất',
        description: 'Lệnh sản xuất, công đoạn, nguyên liệu và thành phẩm.',
      },
    },
    groups: {
      manufacturingDocuments: 'Chứng từ',
      manufacturingSetup: 'Danh mục',
    },
    types: {
      operation: 'Công đoạn',
      routing: 'Quy trình công đoạn',
      workstation: 'Trạm sản xuất',
    },
    operation: {
      title: 'Công đoạn',
      description: 'Các bước làm ra sản phẩm, mỗi bước có một trạm mặc định.',
      new: 'Thêm công đoạn',
      newTitle: 'Công đoạn mới',
      emptyTitle: 'Chưa có công đoạn nào',
      emptyText: 'Thêm công đoạn như Cắt, Ép, Lắp ráp để đưa vào định mức.',
    },
    routing: {
      title: 'Quy trình công đoạn',
      description:
        'Một dãy công đoạn và trạm mẫu; định mức chọn quy trình để lấy sẵn các công đoạn.',
      new: 'Thêm quy trình',
      newTitle: 'Quy trình mới',
      emptyTitle: 'Chưa có quy trình nào',
      emptyText:
        'Thêm quy trình như Trộn, Ép, Cắt bavia để định mức dùng lại.',
      operationsTab: 'Công đoạn',
    },
    workstation: {
      title: 'Trạm sản xuất',
      description: 'Máy hoặc tổ làm một công đoạn, kèm giá mỗi giờ.',
      new: 'Thêm trạm',
      newTitle: 'Trạm mới',
      emptyTitle: 'Chưa có trạm nào',
      emptyText: 'Thêm trạm như Máy in, Máy cán màng để gắn vào công đoạn.',
    },
    fields: {
      operationCount: 'Số công đoạn',
      defaultWorkstationId: 'Trạm mặc định',
      hourRate: 'Giá giờ',
      hourRateLabour: 'Nhân công',
      hourRateElectricity: 'Điện',
      hourRateRent: 'Khấu hao máy',
      hourRateConsumable: 'Vật tư phụ',
      normalCapacityHours: 'Công suất bình thường (giờ mỗi tháng)',
      operatingComponentAccountId: 'TK chi phí chế biến của trạm',
      warehouseId: 'Kho xưởng',
    },
    hints: {
      workstationHourRate:
        'Chi phí mỗi giờ chạy. Khai từng thành phần bên dưới thì giá giờ tự là tổng của chúng.',
      workstationCapacity:
        'Dùng để phân bổ chi phí sản xuất chung cố định ở Giá thành kỳ (TT99, TK 154, nguyên tắc đ).',
      workstationAccount:
        'Để trống thì dùng TK chi phí chế biến mặc định ở Thiết lập sản xuất.',
    },
  },
  catalogForm: {
    groups: {
      workstationCost: 'Giá giờ',
      workstationBooks: 'Kế toán',
    },
  },
  accounting: {
    errors: {
      ACCOUNTING_MFG_COST_NEGATIVE: 'Chi phí mỗi giờ không được âm.',
      ACCOUNTING_MFG_CAPACITY_INVALID:
        'Công suất bình thường là số giờ của một tháng, lớn hơn 0 và không quá 744.',
      ACCOUNTING_MFG_WORKSTATION_OFF: 'Trạm mặc định này đã ngừng dùng.',
      ACCOUNTING_MFG_WAREHOUSE_GROUP:
        'Kho nhóm không chứa hàng; hãy chọn một kho không phải kho nhóm.',
      ACCOUNTING_MFG_ACCOUNT_GROUP:
        'Hãy chọn tài khoản chi tiết, không chọn tài khoản nhóm.',
      ACCOUNTING_MFG_BOM_ITEM_NOT_STOCK:
        'Thành phẩm phải là mặt hàng có theo dõi tồn kho.',
      ACCOUNTING_MFG_BOM_QTY: 'Số lượng phải lớn hơn 0.',
      ACCOUNTING_MFG_BOM_NO_ITEMS: 'Định mức cần ít nhất một dòng nguyên liệu.',
      ACCOUNTING_MFG_BOM_ITEM_FIXED_ASSET:
        'Tài sản cố định không phải là nguyên liệu.',
      ACCOUNTING_MFG_BOM_LOSS_RANGE: 'Hao hụt phải từ 0 đến 100 %.',
      ACCOUNTING_MFG_BOM_LOSS_FRACTION:
        'Đơn vị của thành phẩm tính theo số nguyên, hao hụt không được có phần lẻ.',
      ACCOUNTING_MFG_BOM_NO_OPERATIONS:
        'Định mức có công đoạn cần ít nhất một công đoạn trước khi duyệt.',
      ACCOUNTING_MFG_BOM_ROW_OPERATION: 'Dòng công đoạn chưa chọn công đoạn.',
      ACCOUNTING_MFG_BOM_ROW_WORKSTATION: 'Dòng công đoạn chưa chọn trạm.',
      ACCOUNTING_MFG_OPERATION_CYCLE:
        'Các công đoạn nối thành vòng: {{operation}} và {{other}} đang chờ nhau.',
      ACCOUNTING_MFG_OPERATION_UNKNOWN:
        '{{operation}} nối sau một công đoạn không có.',
      ACCOUNTING_MFG_OPERATION_SELF:
        '{{operation}} không thể làm sau chính nó.',
      ACCOUNTING_MFG_OPERATION_TWICE:
        '{{operation}} bị nối hai lần với {{other}}.',
      ACCOUNTING_MFG_BOM_ROW_TIME:
        'Thời gian của công đoạn phải lớn hơn 0 phút.',
      ACCOUNTING_MFG_BOM_ITEM_OPERATION:
        'Nguyên liệu này gắn với một công đoạn không có trong định mức.',
      ACCOUNTING_MFG_BOM_ROW_WAREHOUSE_GROUP:
        'Kho nhóm không chứa hàng; hãy chọn kho cụ thể.',
      ACCOUNTING_MFG_BOM_NOT_FOUND: 'Không tìm thấy định mức.',
      ACCOUNTING_MFG_BOM_OPERATIONS_OFF:
        'Chưa bật được "Có công đoạn": Thiết lập sản xuất đang tắt "Cho dùng công đoạn".',
      ACCOUNTING_MFG_BOM_ROUTING_OFF: 'Quy trình công đoạn này đã ngưng dùng.',
      ACCOUNTING_MFG_ROUTING_SEQUENCE:
        'Thứ tự của dòng không được nhỏ hơn dòng trước.',
      ACCOUNTING_MFG_WO_BOM:
        'Chưa chọn được định mức cho lệnh này. Hãy chọn định mức đang dùng của mặt hàng.',
      ACCOUNTING_MFG_WO_BOM_NOT_USABLE:
        'Định mức này chưa duyệt hoặc đã ngừng dùng nên chưa lên lệnh được.',
      ACCOUNTING_MFG_WO_BOM_ITEM: 'Định mức này làm ra mặt hàng khác.',
      ACCOUNTING_MFG_WO_QTY: 'Số cần làm phải lớn hơn 0.',
      ACCOUNTING_MFG_WO_QTY_FRACTION:
        'Đơn vị của mặt hàng tính theo số nguyên, số cần làm không được có phần lẻ.',
      ACCOUNTING_MFG_WO_WAREHOUSE: 'Lệnh cần kho xưởng để chuyển nguyên liệu.',
      ACCOUNTING_MFG_WO_WAREHOUSE_GROUP:
        'Kho nhóm không chứa hàng; hãy chọn kho cụ thể.',
      ACCOUNTING_MFG_WO_SO_STATE:
        'Đơn bán này chưa xác nhận, đã đóng hoặc không giao hàng nên chưa lên lệnh được.',
      ACCOUNTING_MFG_WO_SO_ITEM:
        'Dòng đơn bán không thuộc đơn này hoặc không phải mặt hàng của lệnh.',
      ACCOUNTING_MFG_WO_HAS_ENTRIES:
        'Lệnh đã xuất nguyên liệu hoặc nhập thành phẩm nên chưa huỷ được. Hãy huỷ các phiếu đó trước.',
      ACCOUNTING_MFG_WO_PICK_NOTHING: 'Chưa chọn dòng nào.',
      ACCOUNTING_MFG_PAPER_WO_MISSING:
        'Không tìm thấy lệnh sản xuất của phiếu này.',
      ACCOUNTING_MFG_PAPER_WO_STATE:
        'Chỉ xuất hoặc tiêu hao nguyên liệu cho lệnh đang ở trạng thái Chưa bắt đầu hoặc Đang làm.',
      ACCOUNTING_MFG_PAPER_RETURN_STATE:
        'Chỉ trả nguyên liệu khi lệnh đã Hoàn thành hoặc Đã đóng.',
      ACCOUNTING_MFG_PAPER_NO_ROWS: 'Phiếu chưa có dòng nào.',
      ACCOUNTING_MFG_PAPER_QTY: 'Số lượng của mỗi dòng phải lớn hơn 0.',
      ACCOUNTING_MFG_PAPER_ITEM:
        'Mặt hàng của dòng này không nằm trong nguyên liệu của lệnh.',
      ACCOUNTING_MFG_PAPER_WAREHOUSE: 'Mỗi dòng cần có kho.',
      ACCOUNTING_MFG_PAPER_TRANSFER_EXCESS:
        'Không xuất hoặc dùng được {{qty}} {{item}}: lệnh chỉ còn cho tối đa {{pending}} (số cần của lệnh cộng phần trăm được xuất thêm, trừ phần đã xuất). Muốn xuất nhiều hơn, chỉnh "% được xuất thêm so với số cần của lệnh" trong Thiết lập sản xuất.',
      ACCOUNTING_MFG_PAPER_ADDITIONAL_EXCESS:
        'Số xuất thêm vượt tỷ lệ nguyên liệu thêm cho phép trong Thiết lập sản xuất.',
      ACCOUNTING_MFG_PAPER_RETURN_EXCESS:
        'Số trả vượt số nguyên liệu còn lại ở kho xưởng.',
      ACCOUNTING_MFG_PAPER_PRODUCED_EXCESS:
        'Số thành phẩm nhập vượt số lượng của lệnh (kể cả mức vượt cho phép).',
      ACCOUNTING_MFG_PAPER_ENTRY_DUPLICATE:
        'Các phiếu nhập đã có đã đủ số lượng của lệnh này.',
      ACCOUNTING_MFG_PAPER_OPERATIONS_NOT_DONE:
        'Có công đoạn của lệnh chưa làm đủ số lượng này.',
      ACCOUNTING_MFG_PAPER_LOSS: 'Hao hụt phải nhỏ hơn số lượng đã làm.',
      ACCOUNTING_MFG_ENTRY_OPERATING_ACCOUNT:
        'Chi phí công đoạn của phiếu này chưa có tài khoản để ghi sổ. Chọn "Tài khoản chi phí chế biến mặc định" trong Thiết lập sản xuất (hoặc tài khoản của trạm), rồi xác nhận lại.',
      ACCOUNTING_MFG_PAPER_CONSUMPTION_OFF:
        'Chỉ lập phiếu tiêu hao khi thiết lập "Tiêu hao nguyên liệu" đang bật.',
      ACCOUNTING_MFG_JOB_CARD_WO_MISSING:
        'Không tìm thấy phiếu công đoạn hoặc lệnh của phiếu.',
      ACCOUNTING_MFG_JOB_CARD_OPERATION:
        'Dòng công đoạn của lệnh mà phiếu này làm không còn tồn tại.',
      ACCOUNTING_MFG_JOB_CARD_WO_CLOSED:
        'Lệnh đã đóng hoặc đã dừng nên không sửa được phiếu công đoạn.',
      ACCOUNTING_MFG_JOB_CARD_TIME: 'Giờ bắt đầu phải trước giờ kết thúc.',
      ACCOUNTING_MFG_JOB_CARD_OVERLAP:
        'Một người làm hai việc trong cùng một khoảng giờ trên phiếu này.',
      ACCOUNTING_MFG_JOB_CARD_PENDING:
        'Số còn dở vượt số còn lại sau phần đã làm.',
      ACCOUNTING_MFG_JOB_CARD_QTY:
        'Tổng số lượng các phiếu của công đoạn này vượt số lượng của lệnh. Giảm số lượng, hoặc đặt mức vượt cho phép trong Thiết lập sản xuất.',
      ACCOUNTING_MFG_JOB_CARD_NO_TIME_LOGS:
        'Phiếu cần ít nhất một dòng nhật ký thời gian.',
      ACCOUNTING_MFG_JOB_CARD_PAUSED:
        'Phiếu đang tạm dừng: hãy tiếp tục và làm xong trước khi duyệt.',
      ACCOUNTING_MFG_JOB_CARD_NOT_ADDING_UP:
        'Số đã làm, hao hụt và số còn dở phải cộng lại bằng số lượng cần làm.',
      ACCOUNTING_MFG_JOB_CARD_PREVIOUS_NOT_DONE:
        'Công đoạn sau chờ công đoạn trước: hãy hoàn thành công đoạn trước đã.',
      ACCOUNTING_MFG_JOB_CARD_MORE_THAN_PREVIOUS:
        'Số đã làm của công đoạn này không được hơn số của công đoạn trước nó.',
      ACCOUNTING_MFG_JOB_CARD_LATER_OPERATIONS:
        'Công đoạn sau đã làm hoặc hao hụt nhiều hơn số này. Huỷ phiếu của công đoạn sau trước.',
      ACCOUNTING_MFG_JOB_CARD_OVERPRODUCTION:
        'Số đã làm không được hơn số lượng cần sản xuất của lệnh.',
      ACCOUNTING_MFG_JOB_CARD_HAS_ENTRIES:
        'Phiếu này đã được dùng để tính giá thành thành phẩm đã nhập. Huỷ các phiếu nhập thành phẩm của lệnh trước.',
      ACCOUNTING_MFG_COSTING_PERIOD:
        'Kỳ giá thành cần ngày đầu và ngày cuối, ngày cuối không trước ngày đầu.',
      ACCOUNTING_MFG_COSTING_ENDING:
        'Tỷ lệ hoàn thành của dở dang cuối kỳ phải từ 0 đến 100.',
      ACCOUNTING_MFG_COSTING_OVERLAP:
        'Đã có phiếu giá thành được duyệt cho một ngày trong kỳ này; chi phí sẽ bị tính hai lần.',
      ACCOUNTING_MFG_COSTING_NO_LINES:
        'Trong kỳ này chưa có lệnh nào phát sinh chi phí hoặc nhập thành phẩm.',
      ACCOUNTING_MFG_COSTING_NO_BASIS:
        'Có chi phí cần phân bổ nhưng không có giờ của phiếu công đoạn hay thành phẩm để chia.',
      ACCOUNTING_MFG_COSTING_ACCOUNT:
        'Hệ thống tài khoản thiếu tài khoản 154, 632, (TT99) 621 hoặc (TT133, kiểm kê định kỳ) 631.',
      ACCOUNTING_MFG_COSTING_NOT_DRAFT:
        'Chỉ chạy lại giá thành của phiếu còn nháp.',
      ACCOUNTING_MFG_COSTING_PERIOD_COSTED:
        'Phiếu của kỳ đã có giá thành duyệt: huỷ giá thành trước rồi mới huỷ phiếu.',
    },
  },
  generalSettings: {
    manufacturing: {
      tab: 'Sản xuất',
      title: 'Thiết lập sản xuất',
      description:
        'Xuất nguyên liệu, nhập thành phẩm và kho mặc định của lệnh.',
      sections: {
        issue: 'Xuất nguyên liệu',
        receive: 'Nhập thành phẩm',
        warehouses: 'Kho mặc định cho lệnh mới',
        books: 'Kế toán',
      },
      enableOperationsAndJobCards: {
        label: 'Cho dùng công đoạn',
        hint: 'Cho phép định mức có công đoạn. Lệnh sản xuất lập phiếu công đoạn cho các công đoạn này. Định mức đã có công đoạn thì vẫn giữ khi tắt.',
      },
      transferExtraMaterialsPercentage: {
        label: 'Cho xuất thêm so với số cần của lệnh',
        hint: 'Dùng khi xưởng hao nhiều hơn định mức. 0 là khoá Xuất thêm trên lệnh.',
      },
      backflushRawMaterialsBasedOn: {
        label: 'Khi nhập thành phẩm, nguyên liệu dùng điền theo',
        hint: 'Theo số đã xuất: phiếu cuối của lệnh lấy hết phần còn ở kho xưởng.',
        options: {
          bom: { label: 'Định mức (BOM)' },
          transferred: { label: 'Số đã xuất' },
        },
      },
      materialConsumption: {
        label: 'Phiếu tiêu hao riêng',
        hint: 'Ghi tiêu hao nguyên liệu bằng phiếu riêng trong lúc làm, không chờ phiếu nhập thành phẩm.',
      },
      validateComponentsQuantitiesPerBom: {
        label: 'Không cho dùng ít hơn định mức',
        hint: 'Chặn phiếu nhập thành phẩm có dòng nguyên liệu thấp hơn định mức.',
      },
      overproductionPercentageForWorkOrder: {
        label: 'Cho làm vượt số của lệnh',
        hint: 'Ví dụ lệnh 20.000 cái, {{percent}} % cho nhập tới {{limit}}.',
      },
      defaultWipWarehouseId: {
        label: 'Kho xưởng',
        noun: 'kho xưởng',
        hint: 'Nơi để nguyên liệu đã xuất cho lệnh.',
        hintBooks:
          'Nơi để nguyên liệu đã xuất cho lệnh. Cùng TK kho với kho nguyên liệu nên chuyển kho không có bút toán.',
      },
      defaultFgWarehouseId: {
        label: 'Kho thành phẩm',
        noun: 'kho thành phẩm',
      },
      defaultOperatingCostAccountId: {
        label: 'TK chi phí chế biến mặc định',
        noun: 'tài khoản',
        hint: 'Dùng khi trạm chưa khai TK theo thành phần chi phí.',
      },
    },
  },
  manufacturing: {
    routing: { lines: { operations: 'Công đoạn' } },
    bom: {
      fields: {
        itemId: 'Thành phẩm',
        itemName: 'Tên thành phẩm',
        quantity: 'Tính cho',
        uomId: 'Đơn vị',
        isActive: 'Đang dùng',
        isDefault: 'Mặc định',
        withOperations: 'Có công đoạn',
        processLossPercentage: 'Hao hụt thành phẩm (%)',
        processLossQty: 'Hao hụt',
        currency: 'Tiền tệ',
        rawMaterialCost: 'Nguyên liệu',
        operatingCost: 'Chế biến',
        totalCost: 'Giá định mức',
        operationCount: 'Số công đoạn',
        materialSummary: 'Nguyên liệu',
        description: 'Ghi chú',
        routingId: 'Quy trình công đoạn',
        qty: 'Số lượng',
        rate: 'Đơn giá',
        amount: 'Thành tiền',
        sourceWarehouseId: 'Kho xuất',
        sequence: 'Thứ tự',
        operationId: 'Công đoạn',
        workstationId: 'Trạm',
        timeInMins: 'Thời gian (phút)',
        hourRate: 'Giá giờ',
        conversionFactor: 'Hệ số quy đổi',
        stockUomId: 'Đơn vị kho',
        stockQty: 'Số lượng theo đơn vị kho',
        includeItemInManufacturing: 'Dùng khi sản xuất',
        postingDate: 'Ngày lập',
        remarks: 'Ghi chú',
      },
      lines: { items: 'Nguyên liệu', operations: 'Công đoạn' },
    },
    workOrder: {
      fields: {
        postingDate: 'Ngày lập',
        itemId: 'Mặt hàng',
        itemName: 'Tên mặt hàng',
        bomId: 'Định mức',
        qty: 'Số cần làm',
        uomId: 'ĐVT',
        producedQty: 'Đã nhập kho',
        processLossQty: 'Hao hụt',
        materialTransferredForManufacturing: 'Nguyên liệu đã xuất',
        additionalTransferredQty: 'Nguyên liệu xuất thêm',
        wipWarehouseId: 'Kho xưởng',
        fgWarehouseId: 'Nhập thành phẩm vào',
        sourceWarehouseId: 'Lấy nguyên liệu từ',
        skipTransfer: 'Không qua kho xưởng',
        transferMaterialAgainst: 'Chuyển nguyên liệu theo',
        withOperations: 'Có công đoạn',
        plannedStartDate: 'Dự kiến bắt đầu',
        expectedEndDate: 'Dự kiến xong',
        plannedOperatingCost: 'Chế biến kế hoạch',
        actualOperatingCost: 'Chế biến thực tế',
        additionalOperatingCost: 'Chi phí thêm',
        totalOperatingCost: 'Tổng chi phí chế biến',
        salesOrderId: 'Đơn bán',
        salesOrderLineId: 'Dòng đơn bán',
        operationCount: 'Số công đoạn',
        remarks: 'Ghi chú',
        requiredQty: 'Cần',
        conversionFactor: 'Hệ số quy đổi',
        stockUomId: 'Đơn vị kho',
        requiredStockQty: 'Cần theo đơn vị kho',
        transferredQty: 'Đã xuất',
        consumedQty: 'Đã dùng',
        returnedQty: 'Đã trả',
        operationId: 'Công đoạn',
        includeItemInManufacturing: 'Dùng khi sản xuất',
        rate: 'Giá',
        sequence: 'Thứ tự',
        workstationId: 'Trạm',
        timeInMins: 'Thời gian (phút)',
        hourRate: 'Giá giờ',
        completedQty: 'Đạt',
        status: 'Trạng thái',
      },
      lines: { items: 'Nguyên liệu', operations: 'Công đoạn' },
      options: {
        transferAgainst: { workOrder: 'Lệnh', jobCard: 'Phiếu công đoạn' },
        operationStatus: {
          pending: 'Chưa làm',
          inProgress: 'Đang làm',
          completed: 'Hoàn thành',
        },
      },
      parts: { produced: 'Đã nhập kho' },
    },
    groups: { price: 'Giá và chi phí' },
    permissions: {
      section: 'Sản xuất',
      settings: 'Thiết lập sản xuất',
      fixedOverheads: 'Chi phí chung cố định',
      actions: { read: 'Xem', update: 'Sửa' },
    },
    docs: {
      bom: { title: 'Định mức' },
      workOrder: { title: 'Lệnh sản xuất' },
      jobCard: { title: 'Phiếu công đoạn' },
      manufactureTransfer: { title: 'Phiếu xuất nguyên liệu' },
      manufactureEntry: { title: 'Phiếu nhập thành phẩm' },
      manufactureConsumption: { title: 'Phiếu tiêu hao' },
      productionCosting: { title: 'Giá thành kỳ' },
    },
  },
  manufacturingScreens: {
    operations: {
      operation: 'Công đoạn',
      workstation: 'Trạm',
      time: 'Thời gian (phút)',
      hourRate: 'Giá giờ',
      cost: 'Chi phí',
      timeFor: 'Thời gian cho {{per}}',
      hours: '{{count}} giờ',
      minutes: '{{count}} phút',
      total: 'Cộng',
      add: 'Thêm công đoạn',
      pickOperation: 'Chọn công đoạn',
      pickWorkstation: 'Chọn trạm',
      rowLabel: 'Dòng {{number}}',
    },
    bom: {
      title: 'Định mức nguyên vật liệu (BOM)',
      menu: 'Định mức (BOM)',
      kind: 'Định mức nguyên vật liệu',
      new: 'Tạo định mức',
      newTitle: 'Định mức mới',
      tabs: {
        active: 'Đang dùng',
        draft: 'Nháp',
        stopped: 'Ngừng dùng',
        all: 'Tất cả',
      },
      stages: {
        draft: 'Nháp',
        review: 'Đang duyệt',
        returned: 'Bị trả lại',
        cancelled: 'Đã huỷ',
        active: 'Đang dùng',
        stopped: 'Ngừng dùng',
      },
      default: 'Mặc định',
      list: {
        number: 'Số',
        item: 'Thành phẩm',
        status: 'Trạng thái',
        quantity: 'Tính cho',
        uom: 'ĐVT',
        operations: 'Công đoạn',
        none: 'Không có',
        search: 'Số định mức, thành phẩm',
        cost: 'Giá định mức',
      },
      empty: {
        title: 'Chưa có định mức nào',
        description:
          'Định mức cho biết một thành phẩm cần những nguyên liệu và công đoạn nào.',
      },
      parts: {
        materials: 'Nguyên liệu',
        operations: 'Công đoạn',
        workOrders: 'Lệnh sản xuất',
      },
      head: {
        item: 'Thành phẩm',
        quantity: 'Tính cho',
        loss: 'Hao hụt thành phẩm',
        lossLine: '{{percent}} %, đạt {{good}} {{uom}}',
        pickItem: 'Chọn thành phẩm',
      },
      noOperationsNote:
        'Định mức không có công đoạn: lệnh không có phiếu công đoạn, nhập thành phẩm ngay sau khi xuất nguyên liệu. Chi phí chế biến chỉ gồm chi phí thêm của lệnh.',
      operationsOffNote:
        'Muốn bật "Có công đoạn", hãy bật "Cho dùng công đoạn" ở Thiết lập, Sản xuất.',
      withOperations: 'Có công đoạn',
      withOperationsHint:
        'Bật khi thành phẩm đi qua các công đoạn và trạm, để tính chi phí chế biến.',
      isDefault: 'Định mức mặc định của thành phẩm',
      columns: {
        material: 'Nguyên liệu',
        qty: 'Số lượng',
        uom: 'ĐVT',
        warehouse: 'Kho xuất',
        rate: 'Đơn giá',
        amount: 'Thành tiền',
        number: '#',
        operation: 'Công đoạn',
        workstation: 'Trạm',
        time: 'Thời gian (phút)',
        hourRate: 'Giá giờ',
        cost: 'Chi phí',
        total: 'Cộng',
      },
      addMaterial: 'Thêm nguyên liệu',
      addOperation: 'Thêm công đoạn',
      pickRouting: 'Chọn quy trình công đoạn',
      pickMaterial: 'Chọn nguyên liệu',
      pickOperation: 'Chọn công đoạn',
      pickWorkstation: 'Chọn trạm',
      rowLabel: 'Dòng {{number}}',
      rowError: 'Dòng {{row}}, {{field}}: {{message}}',
      lineCount: '{{count}} dòng',
      saveDraft: 'Lưu nháp',
      cost: {
        title: 'Giá định mức',
        materials: 'Nguyên liệu',
        processing: 'Chế biến',
        perUnit: 'Một {{uom}} đạt',
        note: 'Giá nguyên liệu theo giá bình quân kho và giá giờ của trạm tại lúc lưu hoặc lần cập nhật giá gần nhất. Chia cho {{good}} {{uom}} đạt sau hao hụt.',
      },
      used: {
        title: 'Dùng',
        approved: 'Duyệt',
        open: 'Lệnh đang làm',
        doneMonth: 'Lệnh đã xong tháng này',
      },
      other: 'Khác',
      remarksHint: 'Ghi chú cho người dùng định mức này',
      stop: 'Ngừng dùng',
      resume: 'Dùng lại',
      updateCost: 'Cập nhật giá',
      costUpdated: 'Đã cập nhật giá định mức.',
      makeDefault: 'Đặt làm mặc định',
      stopped: 'Đã ngừng dùng định mức.',
      resumed: 'Đã dùng lại định mức.',
      madeDefault: 'Đã đặt làm định mức mặc định.',
      changeFailed: 'Chưa đổi được. Thử lại.',
      createFailed: 'Chưa tạo được định mức.',
      saveFirstFailed: 'Chưa lưu được nháp nên chưa gửi duyệt.',
      makeOrder: 'Lập lệnh sản xuất',
      workOrdersEmpty: 'Chưa có lệnh sản xuất nào làm theo định mức này.',
    },
    workOrder: {
      title: 'Lệnh sản xuất',
      menu: 'Lệnh sản xuất',
      kind: 'Lệnh sản xuất',
      new: 'Tạo lệnh',
      newTitle: 'Lệnh sản xuất mới',
      confirm: 'Xác nhận',
      saveDraft: 'Lưu nháp',
      draftNote: 'Lưu nháp chưa tạo phiếu công đoạn',
      saveFirstFailed: 'Chưa lưu được nháp nên chưa xác nhận.',
      yes: 'Có',
      no: 'Không',
      rowLabel: 'Dòng {{number}}',
      lateBy: '{{date}}, trễ {{days}} ngày',
      noOperationsNote: 'Lệnh này không có công đoạn.',
      materialsNote:
        'Lấy từ định mức {{bom}}, tính cho {{qty}} {{uom}}. Muốn đổi nguyên liệu thì sửa định mức.',
      status: {
        draft: 'Nháp',
        review: 'Đang duyệt',
        returned: 'Bị trả lại',
        approved: 'Chưa bắt đầu',
        active: 'Đang làm',
        paused: 'Tạm dừng',
        completed: 'Hoàn thành',
        closed: 'Đã đóng',
        cancelled: 'Đã huỷ',
      },
      tabs: {
        all: 'Tất cả',
        active: 'Đang làm',
        late: 'Trễ hạn',
        draft: 'Nháp',
      },
      list: {
        number: 'Số',
        item: 'Mặt hàng',
        status: 'Trạng thái',
        qty: 'Cần làm',
        produced: 'Đã nhập kho',
        uom: 'ĐVT',
        expectedEnd: 'Dự kiến xong',
        plannedStart: 'Bắt đầu',
        search: 'Số lệnh, mặt hàng',
      },
      empty: {
        title: 'Chưa có lệnh sản xuất nào',
        description:
          'Tạo lệnh từ một định mức đang dùng để biết cần xuất những nguyên liệu nào.',
      },
      parts: { materials: 'Nguyên liệu', operations: 'Công đoạn' },
      head: {
        item: 'Mặt hàng',
        bom: 'Định mức',
        qty: 'Số cần làm',
        pickBom: 'Chọn định mức',
        fromBom: 'Theo định mức {{bom}}, tính cho {{qty}} {{uom}}.',
      },
      progress: {
        done: 'Đã nhập kho {{made}} trên {{qty}} {{uom}}',
        left: 'còn {{left}} {{uom}}',
      },
      groups: {
        plan: 'Kế hoạch',
        warehouse: 'Kho',
        setup: 'Định mức',
        cost: 'Chi phí',
      },
      columns: {
        material: 'Nguyên liệu',
        forOperation: 'công đoạn {{operation}}',
        required: 'Cần',
        uom: 'ĐVT',
        transferred: 'Đã xuất',
        consumed: 'Đã dùng',
        returned: 'Đã trả',
        value: 'Giá trị đã dùng',
        onHand: 'Tồn',
        surplus: 'thừa {{qty}}',
        surplusHead: 'Thừa',
        shortHead: 'Thiếu',
        short: 'thiếu {{qty}}',
        total: 'Cộng',
        operation: 'Công đoạn, trạm',
        completed: 'Đạt',
        loss: 'Hao hụt',
        time: 'Thời gian kế hoạch',
        hours: 'Giờ',
        state: 'Trạng thái',
        hourRate: 'Giá giờ',
        cost: 'Chi phí',
      },
      duration: { hours: '{{count}} giờ', minutes: '{{count}} phút' },
    },
    fromOrder: {
      kind: 'Đơn bán',
      workOrder: {
        title: 'Lệnh sản xuất',
        hint: 'Chọn dòng cần làm. Mỗi dòng lên một lệnh nháp theo định mức mặc định của mặt hàng.',
        line: 'Định mức {{bom}}, đặt {{ordered}} {{uom}}, đã lên lệnh {{made}}',
        qty: 'Số làm',
        make: 'Tạo lệnh nháp',
        done: 'Đã tạo {{count}} lệnh nháp.',
        empty:
          'Không có dòng nào cần lên lệnh: dòng phải có định mức mặc định và còn số chưa lên lệnh.',
        failed: 'Chưa tạo được lệnh. Thử lại.',
      },
      rawMaterial: {
        title: 'Yêu cầu nguyên liệu',
        hint: 'Chọn dòng cần mua nguyên liệu. Nguyên liệu còn trong kho được trừ; chỉ phần thiếu mới vào yêu cầu.',
        line: 'Định mức {{bom}}, đặt {{ordered}} {{uom}}',
        make: 'Tạo yêu cầu nháp',
        done: 'Đã tạo yêu cầu {{number}}.',
        enough: 'Không lập yêu cầu vì nguyên liệu trong kho đã đủ.',
        empty:
          'Không có dòng nào để tính nguyên liệu: dòng phải có định mức mặc định.',
        failed: 'Chưa tạo được yêu cầu. Thử lại.',
      },
    },
  },
};

/** The core words, with the screens of dots 3 to 6 (`./screens.ts`) merged in. */
export const manufacturingVi = withDocsErrors(
  mergeLocale(core, screensLocale('vi')),
);
