/** K57a: barcodes and item variants (docs/design/kho-ui-k57.md, mục 2 và 6). */

export const errors = {
  ACCOUNTING_STOCK_BARCODE_CHECK:
    '校验位错误：该 {{type}} 码必须以 {{expected}} 结尾。',
  ACCOUNTING_STOCK_BARCODE_SHAPE: '该码不符合 {{type}} 的格式。',
  ACCOUNTING_STOCK_BARCODE_DUPLICATE: '条码 {{barcode}} 已在该物料的另一行。',
  ACCOUNTING_STOCK_BARCODE_TAKEN: '该码已用于物料 {{item}}。',
  ACCOUNTING_STOCK_BARCODE_UOM: '条码的单位必须是物料单位或其换算表中的单位。',
  ACCOUNTING_STOCK_ITEM_TEMPLATE: '有变体的模板不存放库存，请选择其变体。',
  ACCOUNTING_STOCK_VARIANT_ATTRIBUTES_REQUIRED:
    '变体必须为模板的每个属性取值。',
  ACCOUNTING_STOCK_VARIANT_TEMPLATE:
    '该物料不是有变体的模板，或变体本身不能再有变体。',
  ACCOUNTING_STOCK_VARIANT_NOT_IN_TEMPLATE: '该属性不在变体的模板中。',
  ACCOUNTING_STOCK_VARIANT_VALUE: '{{value}} 不是属性 {{attribute}} 的值。',
  ACCOUNTING_STOCK_VARIANT_RANGE: '{{value}} 超出属性 {{attribute}} 的范围。',
  ACCOUNTING_STOCK_VARIANT_STEP: '{{value}} 不符合属性 {{attribute}} 的步长。',
  ACCOUNTING_STOCK_VARIANT_SAME: '变体 {{item}} 已有相同的取值。',
  ACCOUNTING_STOCK_VARIANT_UOM: '变体使用模板的单位。',
  ACCOUNTING_STOCK_VARIANT_LOCKED:
    '模板已有变体或变体已有库存单据时，不能修改属性。',
  ACCOUNTING_STOCK_VARIANT_TOO_MANY: '一个模板最多 500 个变体。',
  ACCOUNTING_STOCK_ATTRIBUTE_RANGE:
    '数值属性需要范围：起点、更大的终点和大于 0 的步长。',
  ACCOUNTING_STOCK_ATTRIBUTE_VALUE_TWICE: '该值或缩写已在属性中。',
  ACCOUNTING_STOCK_ATTRIBUTE_USED: '值 {{value}} 已被物料使用，不能删除。',
  ACCOUNTING_STOCK_ATTRIBUTE_NUMERIC_LOCKED:
    '已被物料使用的属性不能在列表和数值之间切换。',
};

export const types = {
  itemAttribute: '物料属性',
};

export const common = {
  itemAttribute: '物料属性',
};

export const catalogs = {
  itemAttribute: {
    title: '物料属性',
    description: '颜色、尺寸、烘焙度：同一物料的变体之间的差异。',
    new: '添加属性',
    newTitle: '新属性',
    emptyTitle: '还没有属性',
    emptyText: '添加如尺寸或颜色的属性，再挂到模板物料上即可生成变体。',
  },
};

export const fields = {
  hasVariants: '有变体',
  variantOf: '变体所属模板',
  variantBasedOn: '变体依据',
  numericValues: '数值属性',
  fromRange: '从',
  increment: '步长',
  toRange: '到',
  barcode: '条码',
  barcodeType: '码制',
  attribute: '属性',
  attributeValue: '值',
  abbr: '缩写',
  scanMode: '扫码模式',
  hasItemScanned: '已扫码',
};

export const lines = {
  attributeValues: '值',
  barcodes: '条码',
  variantAttributes: '变体的属性',
  values: '属性的值',
};

export const options = {
  variantBasedOn: {
    itemAttribute: '物料属性',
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
  variants: '变体',
};

export const k57 = {
  attribute: {
    facts: {
      values: '值',
      usedIn: '用于',
      usedInValue: '{{templates}} 个模板，{{variants}} 个变体',
    },
    numeric: '数值属性',
    usedBy: '使用的变体',
    addHint: '缩写会进入变体编码，不可重复。已有变体使用的值不能删除。',
    side: {
      kind: '值的类型',
      numeric: '数值',
      yes: '是',
      no: '否',
      lockedNote: '已用于模板，无法更改。',
      usedIn: '用于',
      template: '模板物料',
      variants: '变体',
    },
  },
  receipt: {
    covered: {
      title: '收货',
      label: '已收齐的行',
      value: '{{all}} 行中的 {{done}} 行',
    },
    scanShort: '距订单还差 {{count}}。',
    scanEnough: '与订单一致。',
  },
  barcodeLines: {
    add: '添加条码',
  },
  barcodes: {
    tab: '条码',
    missingTitle: '{{units}}还没有条码。',
    failedTitle: '未能保存：{{count}} 个条码有误。',
    failedText: '请修改第 {{lines}} 行后重新保存。',
    blankRow: '扫描或输入条码',
    addHint: '填写码类型时会校验检查位，不填则不校验。',
    missingText: '把包装上印的码扫入空行，收货时仓管员就能扫这个单位。',
    thisUnit: '该单位',
  },
  camera: {
    button: '相机',
    title: '用相机扫码',
    hint: '把条码放入取景框，会自动识别。',
    unsupported: '此浏览器无法用相机读取条码。请输入编码或使用扫码枪。',
    denied: '无法打开相机。请允许此页面使用相机后重试。',
    torch: '手电筒',
  },
  variants: {
    parentLabel: '变体所属模板',
    facts: {
      issued: '30 天出库',
      variants: '变体',
      variantsValue: '{{all}} 个组合中的 {{made}} 个',
      stock: '变体库存',
    },
    templateNote:
      '模板物料没有库存，也不能在单据上选择。请按变体收货、发货、盘点。',
    reportLink: '变体明细报表',
    makeThis: '创建',
    issued30: '30 天出库：{{qty}}',
    templateKind: '模板物料',
    codesMore: '另有 {{count}} 个',
    codesNote: '编码取自编号页，仅为预览，不占用号码。',
    headCreate: '创建变体',
    headStock: '查看库存账',
    reorderTitle:
      '{{code}} 还剩 {{stock}} {{unit}}，近 30 天出库 {{out}} {{unit}}：',
    reorderText: '大约 {{days}} 天后用完，是该模板出库最快的变体。',
    reorderButton: '创建采购申请',
    side: {
      title: '变体',
      variantTitle: '属性与模板',
      has: '有变体',
      yes: '是',
      locked: '已有变体，无法关闭。',
      basedOn: '变体依据',
      byAttribute: '属性',
      attributes: '属性',
      numeric: '数值，从 {{from}} 到 {{to}}，步长 {{step}}',
      values: '{{count}} 个值',
      templateCode: '模板编码',
      codeNote: '每个变体的编码取自编号页，不由模板编码拼接。',
      attributesTitle: '属性',
      fromTemplate: '来自模板',
      method: '计价方法',
      followTemplate: '在模板上修改，变体随之变化。',
      sameTitle: '同模板的变体',
      unit: '计量单位',
      unitHint: '物料的每个计量单位及其等于多少库存单位。',
      unitBase: '库存单位',
    },
    isVariant: '变体',
    manyIntro: '选择需要的值；系统创建所有缺少的组合，已有的组合会跳过。',
    numericHint: '数字，步长 {{step}}',
    previewNew: '将创建 {{count}} 个新变体',
    previewSkipped: '{{count}} 个已有组合被跳过。',
    copyNote:
      '新变体复制模板的物料组、单位、计价方法和科目，不复制条码、估值单价和期初库存。',
    overLimit: '{{formula}} = {{count}} 个组合，一次超过 {{max}} 个变体。',
    overLimitHint: '去掉一些值后分多次创建，例如每次只取最后一个属性的一个值。',
    parentOf: '{{name}}的变体',
    parentOfPlain: '打开模板物料',
    inBackground:
      '正在后台创建 {{count}} 个变体，已完成 {{made}} 个。列表会自动更新。',
    tab: '变体',
    title: '按属性的变体',
    count: '{{count}} 个变体',
    create: '创建变体',
    createTitle: '创建多个变体',
    createMany: '创建多个变体',
    createOne: '创建一个变体',
    createOneTitle: '创建一个变体',
    pickValue: '选择{{name}}',
    exists: '变体 {{code}} 已有完全相同的值。',
    existsStock: '库存 {{qty}} {{unit}}。',
    openExisting: '打开 {{code}}',
    createCount: '创建 {{count}} 个变体',
    createFailed: '无法创建变体，请重试。',
    tooMany: '还能再建 {{room}} 个变体，每个模板最多 500 个。',
    allExist: '所选组合都已存在。',
    preview: '将新建 {{fresh}} 个变体，{{existing}} 个已存在。',
    noValues: '该属性还没有值。',
    limit: '每个模板最多 {{max}} 个变体，当前已有 {{made}} 个。请减少所选值。',
    someExist: '{{count}} 个组合已存在，已跳过。',
    notMade: '未创建',
    noAttributes: '模板没有属性',
    noAttributesText: '在“信息”页为模板添加属性并保存，即可创建变体。',
    columns: {
      item: '变体',
      stock: '库存',
    },
    report: {
      avgRate: '平均采购价',
      export: '导出 Excel',
      footnote:
        '近30天出库为最近30天的出库数量。可售天数 = 库存除以出库速度。平均采购价 = 库存价值除以库存数量；模板行汇总其变体。',
      footnoteNoPrice:
        '近30天出库为最近30天的出库数量。可售天数 = 库存除以出库速度；模板行汇总其变体。',
      template: '模板物料',
      allTemplates: '所有模板',
      group: '物料组',
      allGroups: '所有组',
      warehouse: '仓库',
      allWarehouses: '所有仓库',
      attributes: '属性',
      title: '变体明细',
      name: '物料',
      stock: '库存',
      issued: '30 天出库',
      cover: '可售',
      noMovement: '无出库',
      days: '{{count}} 天',
      search: '查找模板或变体',
      empty: '还没有带变体的模板。',
    },
  },
  scan: {
    bookOnConfirm: '确认时计算',
    notCalculated: '未计算',
    label: '扫码',
    placeholder: '扫描或输入条码、物料编码、批号，然后按 Enter',
    into: '扫描入库',
    warehouse: '正在扫入仓库 {{name}}',
    added: '已添加第 {{line}} 行：{{name}}，{{qty}} {{unit}}',
    counted: '已向第 {{line}} 行加 {{step}} {{unit}}，现为 {{qty}} {{unit}}',
    notFound: '没有物料、批次或仓库的编码是 {{code}}。',
    several: '该码匹配 {{count}} 项，请选择一项。',
    failed: '无法查询该码，请重试。',
    mode: '扫码模式',
    modeNote: '扫码模式：不预载账面数量，每扫一次加一个单位。',
    source: {
      barcode: '条码，{{unit}}',
      itemCode: '物料编码',
      batch: '批号 {{batch}}',
      serial: '序列号 {{serial}}',
      warehouse: '仓库',
    },
  },
};
