/** K57a: barcodes and item variants (docs/design/kho-ui-k57.md, mục 2 và 6). */

export const errors = {
  ACCOUNTING_STOCK_BARCODE_CHECK:
    'Số kiểm tra sai: mã {{type}} này phải tận cùng bằng {{expected}}.',
  ACCOUNTING_STOCK_BARCODE_SHAPE: 'Mã này không đúng dạng của loại {{type}}.',
  ACCOUNTING_STOCK_BARCODE_DUPLICATE:
    'Mã vạch {{barcode}} đã có ở một dòng khác của mặt hàng này.',
  ACCOUNTING_STOCK_BARCODE_TAKEN: 'Mã này đã dùng ở mặt hàng {{item}}.',
  ACCOUNTING_STOCK_BARCODE_UOM:
    'Đơn vị của mã vạch phải là đơn vị tính hoặc một đơn vị trong bảng quy đổi của mặt hàng.',
  ACCOUNTING_STOCK_ITEM_TEMPLATE:
    'Mặt hàng mẫu có biến thể không chứa hàng; hãy chọn một biến thể.',
  ACCOUNTING_STOCK_VARIANT_ATTRIBUTES_REQUIRED:
    'Biến thể phải có giá trị cho từng thuộc tính của mẫu.',
  ACCOUNTING_STOCK_VARIANT_TEMPLATE:
    'Mặt hàng này không phải mẫu có biến thể, hoặc một biến thể không thể tự có biến thể.',
  ACCOUNTING_STOCK_VARIANT_NOT_IN_TEMPLATE:
    'Thuộc tính này không nằm trong mẫu của biến thể.',
  ACCOUNTING_STOCK_VARIANT_VALUE:
    '{{value}} không phải giá trị của thuộc tính {{attribute}}.',
  ACCOUNTING_STOCK_VARIANT_RANGE:
    '{{value}} nằm ngoài khoảng của thuộc tính {{attribute}}.',
  ACCOUNTING_STOCK_VARIANT_STEP:
    '{{value}} không khớp bước của thuộc tính {{attribute}}.',
  ACCOUNTING_STOCK_VARIANT_SAME:
    'Biến thể {{item}} đã có đúng các giá trị này.',
  ACCOUNTING_STOCK_VARIANT_UOM: 'Biến thể dùng đơn vị tính của mẫu.',
  ACCOUNTING_STOCK_VARIANT_LOCKED:
    'Không đổi được thuộc tính của mẫu hoặc biến thể đang có biến thể hay phiếu kho.',
  ACCOUNTING_STOCK_VARIANT_TOO_MANY: 'Một mẫu có tối đa 500 biến thể.',
  ACCOUNTING_STOCK_ATTRIBUTE_RANGE:
    'Thuộc tính số cần khoảng giá trị: điểm đầu, điểm cuối lớn hơn và bước lớn hơn 0.',
  ACCOUNTING_STOCK_ATTRIBUTE_VALUE_TWICE:
    'Giá trị hoặc viết tắt này đã có trong thuộc tính.',
  ACCOUNTING_STOCK_ATTRIBUTE_USED:
    'Giá trị {{value}} đang được mặt hàng dùng nên không xoá được.',
  ACCOUNTING_STOCK_ATTRIBUTE_NUMERIC_LOCKED:
    'Thuộc tính đã có mặt hàng dùng nên không đổi giữa danh sách và số.',
};

export const types = {
  itemAttribute: 'Thuộc tính mặt hàng',
};

export const common = {
  itemAttribute: 'Thuộc tính mặt hàng',
};

export const catalogs = {
  itemAttribute: {
    title: 'Thuộc tính mặt hàng',
    description:
      'Màu, cỡ, dung tích: những điểm khác nhau giữa các biến thể của một mặt hàng.',
    new: 'Thêm thuộc tính',
    newTitle: 'Thuộc tính mới',
    emptyTitle: 'Chưa có thuộc tính nào',
    emptyText:
      'Thêm thuộc tính như Cỡ hoặc Màu, rồi gắn vào mặt hàng mẫu để tạo biến thể.',
  },
};

export const fields = {
  hasVariants: 'Có biến thể',
  variantOf: 'Biến thể của',
  variantBasedOn: 'Biến thể theo',
  numericValues: 'Thuộc tính số',
  fromRange: 'Từ',
  increment: 'Bước',
  toRange: 'Đến',
  barcode: 'Mã vạch',
  barcodeType: 'Loại mã',
  attribute: 'Thuộc tính',
  attributeValue: 'Giá trị',
  abbr: 'Viết tắt',
  scanMode: 'Chế độ quét',
  hasItemScanned: 'Đã quét',
};

export const lines = {
  attributeValues: 'Giá trị',
  barcodes: 'Mã vạch',
  variantAttributes: 'Thuộc tính của biến thể',
  values: 'Giá trị của thuộc tính',
};

export const options = {
  variantBasedOn: {
    itemAttribute: 'Thuộc tính mặt hàng',
  },
  barcodeType: {
    ean: 'EAN',
    upcA: 'UPC-A',
    code39: 'Code 39',
    ean13: 'EAN-13',
    ean8: 'EAN-8',
    gs1: 'GS1',
    gtin: 'GTIN',
    gtin14: 'GTIN-14',
    isbn: 'ISBN',
    isbn10: 'ISBN-10',
    isbn13: 'ISBN-13',
    issn: 'ISSN',
    jan: 'JAN',
    pzn: 'PZN',
    upc: 'UPC',
  },
};

export const formGroups = {
  variants: 'Biến thể',
};

export const k57 = {
  attribute: {
    facts: {
      values: 'Giá trị',
      usedIn: 'Dùng ở',
      usedInValue: '{{templates}} mẫu, {{variants}} biến thể',
    },
    numeric: 'Thuộc tính số',
    usedBy: 'Biến thể dùng',
    addHint:
      'Viết tắt đi vào mã biến thể, không trùng nhau. Giá trị đã có biến thể dùng thì không xoá được.',
    side: {
      kind: 'Kiểu giá trị',
      numeric: 'Giá trị số',
      yes: 'Có',
      no: 'Không',
      lockedNote: 'Đã dùng ở mẫu nên không đổi được.',
      usedIn: 'Dùng ở',
      template: 'Mặt hàng mẫu',
      variants: 'Biến thể',
    },
  },
  receipt: {
    covered: {
      title: 'Nhận hàng',
      label: 'Dòng nhận đủ',
      value: '{{done}} trên {{all}}',
    },
    scanShort: 'Còn thiếu {{count}} theo đơn.',
    scanEnough: 'Đủ theo đơn.',
  },
  barcodeLines: {
    add: 'Thêm mã vạch',
  },
  barcodes: {
    tab: 'Mã vạch',
    missingTitle: '{{units}} chưa có mã vạch.',
    failedTitle: 'Chưa lưu được: {{count}} mã vạch sai.',
    failedText: 'Sửa dòng {{lines}} rồi lưu lại.',
    blankRow: 'Quét hoặc gõ mã',
    addHint:
      'Có khai loại mã thì máy kiểm số kiểm tra. Không khai thì không kiểm.',
    missingText:
      'Quét mã in trên bao bì vào dòng trống để thủ kho quét đúng đơn vị này khi nhập.',
    thisUnit: 'đơn vị này',
  },
  camera: {
    button: 'Máy ảnh',
    title: 'Quét bằng máy ảnh',
    hint: 'Đưa mã vạch vào khung, máy tự đọc.',
    unsupported:
      'Trình duyệt này chưa đọc được mã vạch bằng máy ảnh. Gõ mã hoặc dùng máy quét.',
    denied:
      'Không mở được máy ảnh. Cho phép dùng máy ảnh cho trang này rồi thử lại.',
    torch: 'Đèn pin',
  },
  variants: {
    parentLabel: 'Biến thể của',
    facts: {
      issued: 'Xuất 30 ngày',
      variants: 'Biến thể',
      variantsValue: '{{made}} trên {{all}} tổ hợp',
      stock: 'Tồn các biến thể',
    },
    templateNote:
      'Mặt hàng mẫu không có tồn và không chọn được trên chứng từ. Nhập, xuất, kiểm kê theo từng biến thể.',
    reportLink: 'Báo cáo chi tiết biến thể',
    makeThis: 'Tạo',
    issued30: 'Xuất 30 ngày: {{qty}}',
    templateKind: 'Mặt hàng mẫu',
    codesMore: 'và {{count}} mã nữa',
    codesNote: 'Mã lấy theo trang đánh số, chỉ xem trước nên chưa dùng số nào.',
    headCreate: 'Tạo biến thể',
    headStock: 'Xem sổ kho',
    reorderTitle:
      '{{code}} còn {{stock}} {{unit}}, 30 ngày qua xuất {{out}} {{unit}}:',
    reorderText:
      'khoảng {{days}} ngày nữa hết, là biến thể bán chạy nhất của mẫu này.',
    reorderButton: 'Lập yêu cầu mua hàng',
    side: {
      title: 'Biến thể',
      variantTitle: 'Thuộc tính và mẫu',
      has: 'Có biến thể',
      yes: 'Có',
      locked: 'Đã có biến thể nên không tắt được.',
      basedOn: 'Biến thể theo',
      byAttribute: 'Thuộc tính',
      attributes: 'Thuộc tính',
      numeric: 'số từ {{from}} đến {{to}}, bước {{step}}',
      values: '{{count}} giá trị',
      templateCode: 'Mã mẫu',
      codeNote: 'Mã mỗi biến thể lấy từ trang đánh số, không ghép từ mã mẫu.',
      attributesTitle: 'Thuộc tính',
      fromTemplate: 'Từ mẫu',
      method: 'Cách tính giá',
      followTemplate: 'Sửa ở mẫu thì các biến thể đổi theo.',
      sameTitle: 'Biến thể cùng mẫu',
      unit: 'Đơn vị tính',
      unitHint: 'Mỗi đơn vị tính của mặt hàng và số đơn vị kho nó bằng.',
      unitBase: 'đơn vị kho',
    },
    isVariant: 'Biến thể',
    manyIntro:
      'Chọn các giá trị cần; máy tạo mọi tổ hợp còn thiếu. Tổ hợp đã có thì bỏ qua.',
    numericHint: 'số, bước {{step}}',
    previewNew: 'Sẽ tạo {{count}} biến thể mới',
    previewSkipped: '{{count}} tổ hợp đã có được bỏ qua.',
    copyNote:
      'Biến thể mới chép từ mẫu: nhóm hàng, đơn vị tính, cách tính giá, tài khoản. Không chép mã vạch, giá vốn và tồn đầu kỳ.',
    overLimit: '{{formula}} = {{count}} tổ hợp, quá {{max}} biến thể một lần.',
    overLimitHint:
      'Bỏ bớt giá trị rồi tạo làm nhiều đợt, ví dụ mỗi lần một giá trị của thuộc tính cuối.',
    parentOf: 'Biến thể của {{name}}',
    parentOfPlain: 'Xem mặt hàng mẫu',
    inBackground:
      'Đang tạo {{count}} biến thể ở nền, đã xong {{made}}. Danh sách tự cập nhật.',
    tab: 'Biến thể',
    title: 'Biến thể theo thuộc tính',
    count: '{{count}} biến thể',
    create: 'Tạo biến thể',
    createTitle: 'Tạo nhiều biến thể',
    createMany: 'Tạo nhiều biến thể',
    createOne: 'Tạo một biến thể',
    createOneTitle: 'Tạo một biến thể',
    pickValue: 'Chọn {{name}}',
    exists: 'Đã có biến thể {{code}} với đúng các giá trị này.',
    existsStock: 'Còn {{qty}} {{unit}}.',
    openExisting: 'Mở {{code}}',
    createCount: 'Tạo {{count}} biến thể',
    createFailed: 'Không tạo được biến thể. Thử lại sau.',
    tooMany: 'Còn chỗ cho {{room}} biến thể nữa, mỗi mẫu tối đa 500.',
    allExist: 'Mọi tổ hợp đã chọn đều có rồi.',
    preview: 'Sẽ tạo {{fresh}} biến thể mới, {{existing}} đã có.',
    noValues: 'Thuộc tính này chưa có giá trị.',
    limit:
      'Mỗi mẫu tối đa {{max}} biến thể, hiện có {{made}}. Bỏ bớt giá trị đã chọn.',
    someExist: '{{count}} tổ hợp đã có nên được bỏ qua.',
    notMade: 'Chưa tạo',
    noAttributes: 'Mẫu chưa có thuộc tính',
    noAttributesText:
      'Thêm thuộc tính vào mặt hàng mẫu ở tab Thông tin rồi lưu, biến thể mới tạo được.',
    columns: {
      item: 'Biến thể',
      stock: 'Tồn',
    },
    report: {
      avgRate: 'Giá mua bình quân',
      export: 'Xuất Excel',
      footnote:
        'Xuất 30 ngày là số lượng xuất kho trong 30 ngày gần nhất. Đủ bán = tồn chia tốc độ xuất. Giá mua bình quân = giá trị tồn chia số lượng tồn; dòng mẫu cộng các biến thể.',
      footnoteNoPrice:
        'Xuất 30 ngày là số lượng xuất kho trong 30 ngày gần nhất. Đủ bán = tồn chia tốc độ xuất; dòng mẫu cộng các biến thể.',
      template: 'Mặt hàng mẫu',
      allTemplates: 'Mọi mẫu',
      group: 'Nhóm mặt hàng',
      allGroups: 'Mọi nhóm',
      warehouse: 'Kho',
      allWarehouses: 'Mọi kho',
      attributes: 'Thuộc tính',
      title: 'Chi tiết biến thể',
      name: 'Mặt hàng',
      stock: 'Tồn',
      issued: 'Xuất 30 ngày',
      cover: 'Đủ bán',
      noMovement: 'Chưa xuất',
      days: '{{count}} ngày',
      search: 'Tìm mẫu hoặc biến thể',
      empty: 'Chưa có mẫu hàng nào có biến thể.',
    },
  },
  scan: {
    bookOnConfirm: 'Tính khi xác nhận',
    notCalculated: 'Chưa tính',
    label: 'Quét mã',
    placeholder: 'Quét hoặc gõ mã vạch, mã hàng, số lô rồi nhấn Enter',
    into: 'Kho quét',
    warehouse: 'Đang quét vào kho {{name}}',
    added: 'Đã thêm dòng {{line}}: {{name}}, {{qty}} {{unit}}',
    counted:
      'Đã cộng {{step}} {{unit}} vào dòng {{line}}, nay {{qty}} {{unit}}',
    notFound: 'Không có mặt hàng, lô hay kho nào mang mã {{code}}.',
    several: 'Mã này khớp {{count}} thứ, chọn một.',
    failed: 'Không tra được mã. Thử lại.',
    mode: 'Chế độ quét',
    modeNote:
      'Chế độ quét: không nạp sẵn số sổ sách, mỗi lần quét cộng một đơn vị.',
    source: {
      barcode: 'Mã vạch, {{unit}}',
      itemCode: 'Mã mặt hàng',
      batch: 'Số lô {{batch}}',
      serial: 'Số sê-ri {{serial}}',
      warehouse: 'Kho',
    },
  },
};
