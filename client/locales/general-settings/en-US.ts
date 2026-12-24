/** System, Selling, Buying and Stock Settings (`client/pages/settings/general`); the three languages carry the same keys. */
export const generalSettings = {
  title: 'General settings',
  description:
    'System, Selling, Buying and Stock Settings, as ERPNext keeps them.',
  on: 'On',
  off: 'Off',
  unset: 'Not set',
  digitsEmpty: 'Not set (the number format decides)',
  short: {
    reset: 'Restore defaults',
    changed: '{{count}} changed',
    saved: 'Applies to documents from now on.',
    less: 'Less',
    more: 'More',
    days: 'days',
    noRoom: 'nothing over',
    selling: {
      overDeliveryAllowance: {
        title: 'Delivering more than the customer ordered',
        line: 'Within this share a delivery note can be confirmed; beyond it, it is refused',
        base: 'Ordered {{amount}}',
        reach: 'deliver up to {{amount}}',
      },
      validateSellingPrice: {
        title: 'Selling below cost',
        first: {
          word: 'Warn',
          line: 'A line sold at a loss shows in red on quotations and orders and can still be confirmed',
        },
        second: {
          word: 'Refuse',
          line: 'A line sold at a loss stops the quotation, order or invoice from being saved',
        },
      },
    },
    buying: {
      overReceiptAllowance: {
        title: 'Receiving more than was ordered',
        line: 'Within this share it goes straight into stock; beyond it you choose to return or buy it',
        base: 'Ordered {{amount}}',
        reach: 'receive up to {{amount}}',
      },
      autoFillLastRate: {
        title: 'Fill in the last buying price',
        line: 'For an item with no price list price, a purchase order takes the latest price paid',
      },
    },
    stock: {
      autoReorder: {
        title: 'Request a purchase when stock runs low',
        line: 'Every day at 6 am, items below their minimum are requested up to their maximum',
      },
      allowNegativeStock: {
        title: 'Issuing more than the warehouse holds',
        first: {
          word: 'Refuse',
          line: 'An issue of more than is in stock cannot be confirmed',
        },
        second: {
          word: 'Allow',
          line: 'It can be confirmed and the stock goes below zero',
        },
      },
      batchExpiryAlertDays: {
        title: 'Warn of expiring lots ahead by',
        line: 'Today lots expiring up to {{date}} are reported',
      },
      stockFrozenUpto: {
        title: 'Stock books locked up to',
        line: 'Documents of this day and earlier can no longer be changed',
        empty: 'Not locked',
      },
    },
    manufacturing: {
      warehouseNoun: 'warehouse',
      overproductionPercentageForWorkOrder: {
        title: 'Making more than the work order',
        line: 'Extra made within this share can still be received into stock',
        base: 'Order {{amount}}',
        reach: 'receive up to {{amount}}',
      },
      transferExtraMaterialsPercentage: {
        title: 'Extra material for waste',
        line: 'What the workshop uses beyond the bill of materials can be issued within this share',
        base: 'Needs {{amount}}',
        reach: 'issue up to {{amount}}',
      },
      defaultWipWarehouseId: {
        title: 'Workshop warehouse',
        line: 'Material issued for a work order stays here until it is used',
      },
      defaultFgWarehouseId: {
        title: 'Finished goods warehouse',
        line: 'Filled in on a new work order; each order can change it',
      },
    },
  },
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
      'Documents needed first, selling prices, going over the order, credit limit and new customers.',
    sections: {
      required: 'Documents needed first',
      price: 'Selling price',
      quote: 'Quotation',
      over: 'Over the order',
      credit: 'Credit limit',
      customer: 'New customers',
      print: 'Printing',
    },
    soRequired: {
      label: 'Require a sales order',
      hint: 'Stops a delivery note or an invoice that is not made from a sales order.',
    },
    dnRequired: {
      label: 'Require a delivery note before the invoice',
      hint: 'Stops an invoice of stock items that is not made from a delivery note. An invoice that also issues the stock, and service lines, are not stopped.',
    },
    skipDeliveryNoteForServiceItems: {
      label: 'Service lines need no delivery note',
      hint: 'An order of services only counts as delivered and goes straight to the invoice.',
    },
    allowMultipleItems: {
      label: 'Allow one item on several lines',
    },
    allowAgainstMultiplePo: {
      label: 'Allow one customer order number on several sales orders',
      hint: 'Off: a customer order number (PO) that repeats is stopped.',
    },
    sellingPriceList: {
      label: 'Default selling price list',
      hint: 'The list that takes the standard selling price of a new item when neither the item nor its group names one.',
      noun: 'price list',
    },
    fallbackToDefaultPriceList: {
      label: 'No price in the customer\'s price list: use the default list',
    },
    maintainSameRate: {
      label: 'Keep the price from quotation to invoice',
      hint: 'The price on the order, the delivery note and the invoice must equal the one on the document before.',
    },
    maintainSameRateAction: {
      label: 'When the price differs',
      options: {
        warn: { label: 'Warn' },
        block: { label: 'Stop' },
      },
    },
    overrideRateRole: {
      label: 'Role that may go on when stopped',
    },
    validateSellingPrice: {
      label: 'Do not sell below cost',
      hint: 'Compared with the cost in the stock ledger or the last buying price. Off: only a warning on the quotation and the order.',
    },
    allowNegativeRates: {
      label: 'Allow negative prices',
    },
    allowOrderFromExpiredQuotation: {
      label: 'Allow an order from an expired quotation',
      hint: 'Off: change the validity date before the sales order is made.',
    },
    overDeliveryAllowance: {
      label: 'Allow delivering over',
      hint: 'Against the quantity of each line of the sales order. 0 allows none.',
    },
    overBillingAllowance: {
      label: 'Allow invoicing over',
      hint: 'Against what was ordered or delivered.',
    },
    overDeliveryRole: {
      label: 'Role that may deliver over the allowance',
    },
    creditController: {
      label: 'Role that may confirm over the credit limit',
      hint: 'The debt counts open invoices, confirmed orders not yet invoiced and delivery notes not yet invoiced. The limit is set on each customer.',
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
    hideTaxId: {
      label: 'Hide the customer\'s tax number on printed quotations and orders',
      hint: 'Invoices always print the tax number.',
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
      invoice: 'Supplier invoices',
      over: 'Over the order',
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
    description: 'What a new item starts with.',
    itemGroup: {
      label: 'Default item group',
      noun: 'item group',
    },
    stockUom: {
      label: 'Default unit of measure',
      noun: 'unit of measure',
    },
    showBarcodeField: {
      label: 'Show the barcode scan box on vouchers',
      hint: 'Off: stock entries, counts, receipts and purchase invoices have no scan box; the barcodes of items are kept.',
    },
    doNotUpdateVariants: {
      label: 'Do not update variants when the template changes',
      hint: 'On: editing a template leaves its variants as they are.',
    },
    allowRenameAttributeValue: {
      label: 'Allow renaming a used attribute value',
      hint: 'Renaming changes every variant that uses the value.',
    },
    allowDifferentUom: {
      label: 'A variant may use another unit than its template',
      hint: 'Off: a variant always counts in the unit of its template.',
    },
  },
} as const;
