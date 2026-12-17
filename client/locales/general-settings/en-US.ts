/** System, Selling, Buying and Stock Settings (`client/pages/settings/general`); the three languages carry the same keys. */
export const generalSettings = {
  title: 'General settings',
  description:
    'System, Selling, Buying and Stock Settings, as ERPNext keeps them.',
  on: 'On',
  off: 'Off',
  unset: 'Not set',
  digitsEmpty: 'Not set (the number format decides)',
  system: {
    tab: 'System',
    title: 'Number format',
    description:
      'How amounts are rounded and how many digits they have, for every screen.',
    roundingMethod: {
      label: 'Rounding method',
      hint: 'How the half is rounded in invoices and payments.',
      options: {
        bankers: {
          label: "Banker's Rounding",
          description: 'The half goes to the even digit: 2.5 is 2, 3.5 is 4.',
        },
        commercial: {
          label: 'Commercial Rounding',
          description: 'The half goes up, away from zero: 2.5 is 3.',
        },
      },
    },
    numberFormat: {
      label: 'How numbers are written',
      hint: 'How numbers are written and, with no currency precision, how many digits an amount has.',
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
      label: 'Use number format from currency',
      hint: 'On: a currency that has its own number format uses it for its digits (VND has none). Off: the number format above decides for every currency.',
    },
    currencyPrecision: {
      label: 'Currency precision',
      hint: 'If not set, the digits depend on the number format. When set, it decides for every currency.',
    },
    floatPrecision: {
      label: 'Float precision',
      hint: 'Digits of a number that is not money, such as a quantity. Empty is 3.',
    },
  },
  selling: {
    tab: 'Selling',
    title: 'Selling settings',
    description:
      'How a customer is named and what a new customer and a sale start with.',
    custMasterName: {
      label: 'Customer naming by',
      hint: 'By name, the customer is called by its name; a second one with the same name becomes "name - 1". By series, a number is issued.',
      options: {
        name: {
          label: 'Customer name',
          description: "The name is the customer's code.",
        },
        series: {
          label: 'Naming series',
          description: 'A number such as KH00001 is issued.',
        },
      },
    },
    customerGroup: {
      label: 'Default customer group',
      hint: 'A new customer starts in this group.',
      noun: 'customer group',
    },
    territory: {
      label: 'Default territory',
      hint: 'A new customer starts in this territory.',
      noun: 'territory',
    },
    sellingPriceList: {
      label: 'Default selling price list',
      hint: "The price list a new item's standard price is written to when the item and its group name none.",
      noun: 'price list',
    },
  },
  buying: {
    tab: 'Buying',
    title: 'Buying settings',
    description:
      'Required documents, buying price, going over the order and new suppliers.',
    sections: {
      required: 'Documents needed first',
      price: 'Buying price',
      over: 'Receiving and billing more than ordered',
      supplier: 'New suppliers',
    },
    poRequired: {
      label: 'Require a purchase order',
      hint: 'Refuses receipts and invoices not made from a purchase order, service invoices included.',
    },
    prRequired: {
      label: 'Require a goods receipt',
      hint: 'Refuses invoices not made from a receipt. An invoice that receives the goods itself is allowed.',
    },
    checkSupplierInvoiceUniqueness: {
      label: 'Check for a repeated invoice number of the same supplier',
    },
    maintainSameRate: {
      label: 'Invoice price differs from the order price',
      options: {
        off: { label: 'No check' },
        warn: { label: 'Warn' },
        block: { label: 'Refuse' },
      },
    },
    overrideRateRole: {
      label: 'Role that may confirm when refused',
    },
    autoFillLastRate: {
      label: 'Fill in the last buying price',
    },
    overReceiptAllowance: {
      label: 'Allow receiving over',
      hint: 'Against the quantity of each order line. 0 allows none.',
    },
    overReceiptRole: {
      label: 'Role that may receive more',
    },
    overBillingAllowance: {
      label: 'Allow billing over',
    },
    allowMultipleItems: {
      label: 'Allow one item on several lines',
    },
    suppMasterName: {
      label: 'Supplier naming by',
      hint: 'By name, the supplier is called by its name and a second one with the same name is refused. By series, a number is issued.',
      options: {
        name: {
          label: 'Supplier name',
          description: "The name is the supplier's code.",
        },
        series: {
          label: 'Naming series',
          description: 'A number such as NCC00001 is issued.',
        },
      },
    },
    supplierGroup: {
      label: 'Default supplier group',
      hint: 'A new supplier starts in this group.',
      noun: 'supplier group',
    },
    buyingPriceList: {
      label: 'Default buying price list',
      hint: 'The price list a purchase takes when its supplier has none.',
      noun: 'price list',
    },
  },
  stock: {
    tab: 'Stock',
    title: 'Stock settings',
    description: 'How an item is named and what a new item starts with.',
    itemNamingBy: {
      label: 'Item naming by',
      options: {
        code: {
          label: 'Item code',
          description:
            'The code is typed when the item is made and cannot repeat.',
        },
        series: {
          label: 'Naming series',
          description: 'A number such as MH00001 is issued.',
        },
      },
    },
    itemGroup: {
      label: 'Default item group',
      noun: 'item group',
    },
    stockUom: {
      label: 'Default unit of measure',
      noun: 'unit of measure',
    },
  },
} as const;
