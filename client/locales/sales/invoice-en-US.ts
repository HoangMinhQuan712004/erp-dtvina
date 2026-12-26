/** Hoá đơn bán, phần đợt 3 (docs/design/ban-hang-fields/dot-3-hoa-don.md): tiêu đề trường riêng của Bán hàng, lỗi và cảnh báo. */
export const invoice = {
  docs: {
    salesInvoice: {
      fields: {
        updateStock: 'Take stock out',
        setWarehouse: 'Warehouse',
        businessLocation: 'Business location',
        taxIndustryGroup: 'Tax industry group',
        salesOrder: 'Sales order',
        deliveryNote: 'Delivery note',
        updateOrderInvoiced: 'Deduct from order',
        costOfGoods: 'Cost of goods sold',
        soDetail: 'Order line',
        dnDetail: 'Delivery note line',
        warehouse: 'Warehouse',
        batchNo: 'Batch',
        serialNo: 'Serial no.',
        incomingRate: 'Cost rate',
        deliveredQty: 'Delivered',
        expenseAccount: 'Cost of goods account',
        returnReason: 'Return reason',
        returnKind: 'Kind of return',
        einvoiceRefNumber: 'Adjusted invoice number',
        einvoiceRefSeries: 'Adjusted invoice series',
        einvoiceRefDate: 'Adjusted invoice date',
        progressReturned: 'Returned (%)',
        returnedQty: 'Returned',
      },
      options: {
        returnKind: { goods: 'Goods returned', discount: 'Price reduction' },
      },
    },
  },
  errors: {
    SALES_RETURN_QTY_EXCEEDS:
      '{{item}}: only {{remaining}} can still be returned ({{delivered}} sold or delivered).',
    SALES_RETURN_RATE_EXCEEDS:
      '{{item}}: the price of a return cannot be higher than the selling price {{rate}}.',
    SALES_RETURN_NEEDS_WAREHOUSE:
      '{{item}}: choose the warehouse that takes the goods back.',
    SALES_RETURN_AGAINST_CANCELLED:
      'Document {{number}} is cancelled: nothing can be returned against it.',
    SALES_RETURN_NEGATIVE_ONLY:
      '{{item}}: the quantity of a return is negative.',
    SALES_RETURN_SOURCE:
      'Document {{number}} is not confirmed, is cancelled or is a return itself: nothing can be returned against it.',
    SALES_RETURN_REASON: 'Enter the reason for the return.',
    SALES_RETURN_DATE:
      'The return cannot be dated before the document it returns.',
    SALES_RETURN_PAIR:
      'This return note was made with return invoice {{number}}: cancel the invoice and the note goes with it.',
    SALES_RETURN_BATCH:
      '{{item}}: choose the batch that comes back, from the ones delivered.',
    SALES_RETURN_FLOW:
      'Delivery notes go through an approval flow: make the return note first and confirm the return invoice once it is approved.',
    SALES_RETURN_SERIALS:
      '{{item}}: name {{qty}} serial numbers among the ones delivered.',
    SALES_RETURN_DISCOUNT_EXCEEDS:
      '{{item}}: the reduction cannot be more than what the row is still worth ({{remaining}}).',
    SALES_RETURN_STOCK_OFF:
      'The original invoice did not take stock out: return the goods with a return delivery note.',
    SALES_DELIVERY_REQUIRED:
      'A delivery note is required for {{item}}: bill from a delivery note, or take the stock out with the invoice.',
    SALES_UPDATE_STOCK_WITH_DN:
      'An invoice that takes the stock out cannot name delivery notes that did ({{list}}).',
    SALES_DELIVERY_NOT_APPROVED:
      'Delivery note {{number}} is not approved or was cancelled, so it cannot be billed yet.',
    SALES_ORDER_CLOSED_UNDELIVERED:
      'Order {{number}} is closed, so goods not delivered are not billed. Open the order again first.',
    SALES_ORDER_PAUSED_UNDELIVERED:
      'Order {{number}} is on hold, so goods not delivered are not billed. Resume the order first.',
    SALES_DELIVERY_CLOSED:
      'Delivery note {{number}} is closed and cannot be billed.',
    SALES_DELIVERY_BILLED:
      'A line of delivery note {{number}} is already billed by another invoice.',
    SALES_OVER_INVOICED:
      '{{item}}: billing {{qty}} is over what is left ({{remaining}}).',
    SALES_TAX_NOT_ALLOWED:
      'This invoice does not show VAT: remove the VAT line.',
    SALES_INVOICE_LINE_MISMATCH:
      'The invoice line does not match the line of the order or the delivery note.',
  },
  screens: {
    invoice: {
      makeFromOrder: 'Sales invoice',
      makeFromNote: 'Sales invoice',
      sources: {
        stoppedClosed:
          'Order {{number}} is closed, so goods not delivered are not billed. Open the order again first.',
        stoppedPaused:
          'Order {{number}} is on hold, so goods not delivered are not billed. Resume the order first.',
        take: 'Take lines from',
        eyebrow: 'Sales invoice',
        add: 'Add lines',
        hint: 'Pick the delivery notes or orders that still have goods to invoice. Each line takes what is left.',
        deliveryNote: 'Delivery note',
        salesOrder: 'Sales order',
        lines: '{{count}} lines left',
      },
      chain: {
        order: 'Sales order',
        note: 'Delivery note',
        customer: 'Customer',
        deliveredOn: 'Delivered on',
      },
      notices: {
        undelivered:
          'Order {{order}} still has {{list}} to deliver. This invoice bills only the goods delivered in {{notes}}.',
        lateHead: 'Invoice made {{days}} days after delivery.',
        lateBody:
          'Delivery note {{number}} left on {{left}}, the invoice is dated {{day}}. Decree 254/2026 Article 9 clause 1: the invoice for goods is due when ownership or the right to use passes to the buyer, whether or not it was paid.',
        notMovedHead: 'The goods have not left the warehouse.',
        notMovedBody: 'No delivery note: {{items}}.',
        more: 'More',
        less: 'Less',
        rateHead: 'Price differs from the order.',
        rateBody: 'The price of {{items}} differs from the sales order.',
        onlyWarning:
          'This is only a warning; the invoice can still be confirmed.',
      },
      head: {
        invoiceDate: 'Invoice date',
        dueDate: 'Due date',
        dueDateHint: '{{days}} days from the invoice day',
        currency: 'Currency',
        note: 'Note',
        notePlaceholder: 'Typed for the customer',
        taxMode: 'Tax method',
        taxModeHint: 'Set by the company, cannot be changed',
        businessLocation: 'Place of sale',
        businessLocationHint: 'Empty takes the head office',
        businessLocationEmpty: 'Choose a place',
        takesStock: 'Also issue stock',
        warehouse: 'Warehouse',
      },
      columns: {
        onHand: 'In stock',
        deliveryNote: 'Delivery note',
        grandTotal: 'Total',
        outstandingAmount: 'Receivable',
      },
      bar: { summary: '{{count}} lines', saveDraft: 'Save draft' },
      totals: { receivable: 'Receivable' },
      pay: {
        amount: 'Amount taken',
        now: 'Take the money now',
        source: 'Money goes to',
        cash: 'Cash',
        whole: 'Leave empty to take all {{amount}}',
      },
      journal: {
        posted: 'Entries written',
        title: 'Entries when approved',
        debit: 'Dr',
        credit: 'Cr',
        none: 'No item line yet to make an entry from.',
        noContra:
          'TT133 has no account 521, so the reduction is booked straight to {{account}}.',
        unbalanced:
          'The entry is not balanced yet: Dr {{debit}}, Cr {{credit}}.',
      },
      paymentNotice: {
        paid: 'Paid in full on {{day}}.',
        early: '{{days}} days before the due day.',
        late: '{{days}} days after the due day.',
        overdueHead: '{{days}} days past due.',
        overdueBody:
          '{{customer}} has {{count}} invoices past due, {{total}} in all.',
      },
      groups: { payment: 'Payment', rare: 'Seldom used' },
      taxModePlain: 'No VAT split',
      plainNote:
        'The company pays value added tax by the direct method, so this is a sales invoice: the price includes tax and there is no VAT line.',
      einvoice: {
        labels: {
          einvoiceStatus: 'Status',
          einvoiceKind: 'Type',
          einvoiceTemplateCode: 'Template symbol',
          einvoiceSeries: 'Series',
          einvoiceNumber: 'Invoice number',
          einvoiceTaxCode: 'Tax authority code',
          einvoiceIssuedAt: 'Issued at',
          einvoiceSignedAt: 'Signed at',
        },
        title: 'Electronic invoice',
        draftNote:
          'The number is typed after the invoice is confirmed and issued. No electronic invoice provider is connected.',
        viewNote: 'Typed by hand. No electronic invoice provider is connected.',
      },
    },
  },
  warnings: {
    SALES_STOCK_NOT_MOVED:
      'The goods have not left the warehouse: the invoice does not take them out and there is no delivery note.',
    SALES_LATE_INVOICE: 'The invoice is late against the delivery date.',
    SALES_RATE_CHANGED: 'The price differs from the order.',
  },
} as const;
