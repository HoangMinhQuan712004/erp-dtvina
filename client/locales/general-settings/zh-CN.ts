/** System, Selling, Buying and Stock Settings (`client/pages/settings/general`); the three languages carry the same keys. */
export const generalSettings = {
  title: '通用设置',
  description: '系统、销售、采购和库存设置，与 ERPNext 一致。',
  on: '开',
  off: '关',
  unset: '未设置',
  digitsEmpty: '未设置（由数字格式决定）',
  short: {
    reset: '恢复默认',
    changed: '已修改 {{count}} 处',
    saved: '从现在起对单据生效。',
    less: '减少',
    more: '增加',
    days: '天',
    noRoom: '不允许超出',
    selling: {
      overDeliveryAllowance: {
        title: '超出客户订购数量发货',
        line: '在此比例内发货单可以确认，超出则拒绝',
        base: '订购 {{amount}}',
        reach: '最多发 {{amount}}',
      },
      validateSellingPrice: {
        title: '低于成本价销售',
        first: {
          word: '提醒',
          line: '亏本行在报价单和订单上显示红字，仍可确认',
        },
        second: {
          word: '禁止',
          line: '有亏本行时无法保存报价单、订单和发票',
        },
      },
    },
    buying: {
      overReceiptAllowance: {
        title: '超出订购数量收货',
        line: '在此比例内直接入库，超出时选择退回或一并购买',
        base: '订购 {{amount}}',
        reach: '最多收 {{amount}}',
      },
      autoFillLastRate: {
        title: '自动填入上次采购价',
        line: '价格表中没有的物料，采购订单取最近一次采购价',
      },
    },
    stock: {
      autoReorder: {
        title: '库存不足时自动生成采购申请',
        line: '每天早上 6 点，低于最低库存的物料补购到最高库存',
      },
      allowNegativeStock: {
        title: '库存不足时出库',
        first: {
          word: '禁止',
          line: '出库数量超过库存时无法确认',
        },
        second: {
          word: '允许',
          line: '单据仍可确认，库存记为负数',
        },
      },
      batchExpiryAlertDays: {
        title: '批次到期提前提醒',
        line: '今天提醒到 {{date}} 为止到期的批次',
      },
      stockFrozenUpto: {
        title: '库存账锁定至',
        line: '该日及之前的单据不能再修改',
        empty: '未锁定',
      },
    },
    manufacturing: {
      warehouseNoun: '仓库',
      overproductionPercentageForWorkOrder: {
        title: '超出工单数量生产',
        line: '在此比例内多做的部分仍可入库',
        base: '工单 {{amount}}',
        reach: '最多入 {{amount}}',
      },
      transferExtraMaterialsPercentage: {
        title: '损耗时追加领料',
        line: '车间用量超过定额时，在此比例内可追加领用',
        base: '需要 {{amount}}',
        reach: '最多领 {{amount}}',
      },
      defaultWipWarehouseId: {
        title: '车间仓库',
        line: '为工单发出的原料在用完前存放于此',
      },
      defaultFgWarehouseId: {
        title: '成品入库仓库',
        line: '新建工单时自动填入，每张工单可修改',
      },
    },
  },
  system: {
    tab: '系统',
    title: '数字格式',
    description: '金额的舍入方式与小数位数，适用于所有页面。',
    roundingMethod: {
      label: '舍入方式',
      hint: '发票和付款中恰好一半时的舍入方式。',
      options: {
        bankers: {
          label: '银行家舍入',
          description: '恰好一半时取偶数：2.5 为 2，3.5 为 4。',
        },
        commercial: {
          label: '商业舍入',
          description: '恰好一半时向上取整（远离零）：2.5 为 3。',
        },
      },
    },
    numberFormat: {
      label: '数字写法',
      hint: '数字的写法；未设置货币小数位时，也决定金额的小数位数。',
      options: {
        commaDot2: {
          label: '#,###.##',
        },
        dotComma2: {
          label: '#.###,##',
        },
        spaceDot2: {
          label: '# ###.##',
        },
        spaceComma2: {
          label: '# ###,##',
        },
        apostropheDot2: {
          label: "#'###.##",
        },
        commaSpaceDot2: {
          label: '#, ###.##',
        },
        indian: {
          label: '#,##,###.##',
        },
        commaDot3: {
          label: '#,###.###',
        },
        dot0: {
          label: '#.###',
        },
        comma0: {
          label: '#,###',
        },
      },
    },
    useNumberFormatFromCurrency: {
      label: '使用货币自身的数字格式',
      hint: '开启：有自己数字格式的货币按其格式取小数位（越南盾无小数）。关闭：所有货币按上面的数字格式。',
    },
    currencyPrecision: {
      label: '货币小数位数',
      hint: '不设置则由数字格式决定；设置后对所有货币生效。',
    },
    floatPrecision: {
      label: '浮点数小数位数',
      hint: '非金额数字（如数量）的小数位数；为空则为 3。',
    },
  },
  selling: {
    tab: '销售',
    title: '销售设置',
    description:
      '必须先有的单据、销售价格、超出订单、信用额度和新客户。',
    sections: {
      required: '必须先有的单据',
      price: '销售价格',
      quote: '报价单',
      over: '超出订购数量',
      credit: '信用额度',
      customer: '新客户',
      print: '打印',
    },
    soRequired: {
      label: '必须有销售订单',
      hint: '发货单和发票不是由销售订单生成时将被拦截。',
    },
    dnRequired: {
      label: '开票前必须有发货单',
      hint: '含库存商品的发票不是由发货单生成时将被拦截。同时出库的发票和服务行不受限。',
    },
    skipDeliveryNoteForServiceItems: {
      label: '服务行无需发货单',
      hint: '只含服务的订单视为已发货，直接开票。',
    },
    allowMultipleItems: {
      label: '允许同一商品出现在多行',
    },
    allowAgainstMultiplePo: {
      label: '允许同一客户订单号用于多张销售订单',
      hint: '关闭时，重复的客户订单号（PO）将被拦截。',
    },
    sellingPriceList: {
      label: '默认销售价格表',
      hint: '商品和商品组都未指定价格表时，新商品的标准售价记入此价格表。',
      noun: '价格表',
    },
    fallbackToDefaultPriceList: {
      label: '客户价格表没有该商品的价格时，取默认价格表',
    },
    maintainSameRate: {
      label: '报价到发票保持同一价格',
      hint: '订单、发货单、发票的价格必须与上一张单据相同。',
    },
    maintainSameRateAction: {
      label: '价格不同时',
      options: {
        warn: { label: '提示' },
        block: { label: '拦截' },
      },
    },
    overrideRateRole: {
      label: '被拦截时可继续的角色',
    },
    validateSellingPrice: {
      label: '不允许低于成本销售',
      hint: '与库存账成本或最近采购价比较。关闭时，仅在报价单和订单上提示。',
    },
    allowNegativeRates: {
      label: '允许负单价',
    },
    allowOrderFromExpiredQuotation: {
      label: '允许从已过期的报价单下订单',
      hint: '关闭时，须先修改有效期才能生成销售订单。',
    },
    overDeliveryAllowance: {
      label: '允许超发',
      hint: '相对于销售订单每行的数量。0 表示不允许超发。',
    },
    overBillingAllowance: {
      label: '允许超开票',
      hint: '相对于已订购或已发货的数量。',
    },
    overDeliveryRole: {
      label: '可超出允许范围发货的角色',
    },
    creditController: {
      label: '超出信用额度时可确认的角色',
      hint: '欠款包含未结清发票、已确认未开票的订单和未开票的发货单。额度设在每个客户上。',
    },
    customerGroup: {
      label: '默认客户组',
      hint: '新客户从此组开始。',
      noun: '客户组',
    },
    territory: {
      label: '默认区域',
      hint: '新客户从此区域开始。',
      noun: '区域',
    },
    hideTaxId: {
      label: '打印的报价单和订单上隐藏客户税号',
      hint: '发票始终打印税号。',
    },
  },
  buying: {
    tab: '采购',
    title: '采购设置',
    description: '必须先有的单据、采购价格、超订单和新供应商。',
    sections: {
      required: '必须先有的单据',
      price: '采购价格',
      invoice: '供应商发票',
      over: '超出订购数量',
      supplier: '新供应商',
    },
    poRequired: {
      label: '必须有采购订单',
      hint: '不是从采购订单生成的收货单和发票（含服务发票）将被拒绝。',
    },
    prRequired: {
      label: '必须有收货单',
      hint: '不是从收货单生成的发票将被拒绝。发票直接入库的不受限制。',
    },
    checkSupplierInvoiceUniqueness: {
      label: '检查同一供应商的发票号是否重复',
    },
    maintainSameRate: {
      label: '发票价格与订单价格不同',
      options: {
        off: { label: '不检查' },
        warn: { label: '提醒' },
        block: { label: '拦截' },
      },
    },
    overrideRateRole: {
      label: '被拦截时可确认的角色',
    },
    autoFillLastRate: {
      label: '自动填入最近采购价',
    },
    overReceiptAllowance: {
      label: '允许超收',
      hint: '按采购订单每行数量计算。0 表示不允许超收。',
    },
    overReceiptRole: {
      label: '可超量收货的角色',
    },
    overBillingAllowance: {
      label: '允许超额开票',
    },
    allowMultipleItems: {
      label: '允许同一物料占多行',
    },
    supplierGroup: {
      label: '默认供应商组',
      hint: '新供应商默认属于该组。',
      noun: '供应商组',
    },
    buyingPriceList: {
      label: '默认采购价格表',
      hint: '供应商没有价格表时采购所用的价格表。',
      noun: '价格表',
    },
  },
  stock: {
    tab: '库存',
    title: '库存设置',
    description: '新物料的默认值。',
    itemGroup: {
      label: '默认物料组',
      noun: '物料组',
    },
    stockUom: {
      label: '默认计量单位',
      noun: '计量单位',
    },
    showBarcodeField: {
      label: '在单据上显示扫码框',
      hint: '关闭后，出入库单、盘点、收货和采购发票没有扫码框；物料条码仍保留。',
    },
    doNotUpdateVariants: {
      label: '修改模板时不更新变体',
      hint: '开启后，修改模板不会改动已建立的变体。',
    },
    allowRenameAttributeValue: {
      label: '允许重命名已使用的属性值',
      hint: '重命名会同步修改所有使用该值的变体。',
    },
    allowDifferentUom: {
      label: '变体可使用与模板不同的单位',
      hint: '关闭后，变体始终使用模板的单位。',
    },
  },
} as const;
