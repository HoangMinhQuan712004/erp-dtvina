/** System, Selling, Buying and Stock Settings (`client/pages/settings/general`); the three languages carry the same keys. */
export const generalSettings = {
  title: '通用设置',
  description: '系统、销售、采购和库存设置，与 ERPNext 一致。',
  on: '开',
  off: '关',
  unset: '未设置',
  digitsEmpty: '未设置（由数字格式决定）',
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
    description: '客户的命名方式，以及新客户和销售的默认值。',
    custMasterName: {
      label: '客户命名方式',
      hint: '按名称：客户以名称命名，重名时变为“名称 - 1”。按编号：自动编号。',
      options: {
        name: {
          label: '客户名称',
          description: '名称即客户编号。',
        },
        series: {
          label: '编号系列',
          description: '自动编号，如 KH00001。',
        },
      },
    },
    customerGroup: {
      label: '默认客户组',
      hint: '新客户默认属于该组。',
      noun: '客户组',
    },
    territory: {
      label: '默认区域',
      hint: '新客户默认属于该区域。',
      noun: '区域',
    },
    sellingPriceList: {
      label: '默认销售价格表',
      hint: '当物料及其物料组都未指定时，新物料的标准售价写入此价格表。',
      noun: '价格表',
    },
  },
  buying: {
    tab: '采购',
    title: '采购设置',
    description: '必须先有的单据、采购价格、超订单和新供应商。',
    sections: {
      required: '必须先有的单据',
      price: '采购价格',
      over: '超订单收货与开票',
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
    suppMasterName: {
      label: '供应商命名方式',
      hint: '按名称：供应商以名称命名，重名将被拒绝。按编号：自动编号。',
      options: {
        name: {
          label: '供应商名称',
          description: '名称即供应商编号。',
        },
        series: {
          label: '编号系列',
          description: '自动编号，如 NCC00001。',
        },
      },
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
    description: '物料的命名方式和新物料的默认值。',
    itemNamingBy: {
      label: '物料命名方式',
      options: {
        code: {
          label: '物料编码',
          description: '创建物料时输入编码，不得重复。',
        },
        series: {
          label: '编号系列',
          description: '自动编号，如 MH00001。',
        },
      },
    },
    itemGroup: {
      label: '默认物料组',
      noun: '物料组',
    },
    stockUom: {
      label: '默认计量单位',
      noun: '计量单位',
    },
  },
} as const;
