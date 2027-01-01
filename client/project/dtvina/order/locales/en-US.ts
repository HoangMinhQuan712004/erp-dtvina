/** The words of `client/project/dtvina/order/`. */
export const orderEn = {
  dtvOrder: {
    ship: 'Issue goods to customer',
    shipEarly: 'Issue {{qty}} {{uom}} now',
    shipEarlyAll: 'Issue what is in stock',
    make: 'Make work order',
    openOrder: 'Open sales order',
    openWork: 'Open work order',
    buy: 'Request to buy {{qty}} {{uom}}',
    buyAll: 'Request to buy what is missing',
    receive: 'Receive goods',
    openPurchase: 'Open purchase order',
    openRequest: 'Open purchase request',
    issued: 'Issued',
    states: {
      ship: 'To issue',
      short: 'Short of goods',
      making: 'In production',
      buying: 'Waiting for goods',
    },
    next: {
      title: 'What to do next',
      doneBy: '{{department}} does this step',
      departments: {
        stock: 'The warehouse',
        production: 'Production',
        buying: 'Purchasing',
        accounting: 'Accounting',
      },
      paper: ', {{number}}',
      papers: ', {{number}} and {{more}} more',
      due: ', needed on {{date}}',
      ship: 'The warehouse has all {{left}} {{uom}}. Issue the goods to the customer.',
      service:
        'This is a service, nothing leaves the warehouse. Once done, issue it to charge the customer.',
      lacks: '{{left}} {{uom}} needed, {{missing}} still missing.',
      kept: '{{qty}} {{uom}} in the warehouse are kept for {{papers}}.',
      short:
        '{{left}} {{uom}} needed, {{onHand}} in stock, {{missing}} missing.',
      make: 'The workshop makes this item: make a work order.',
      makeRest:
        'The workshop is making {{covered}}{{paper}}; {{rest}} have no work order yet: make another one.',
      making:
        'The workshop is making {{covered}} {{uom}}{{paper}}, {{done}} of {{operations}} operations done.',
      makingPlain: 'The workshop is making {{covered}} {{uom}}{{paper}}.',
      makingDone:
        'The workshop has done every operation of {{covered}} {{uom}}{{paper}}. Receive the finished goods, then issue them to the customer.',
      makingDraft:
        'There is a work order for {{covered}} {{uom}}{{paper}}, not confirmed yet, so the workshop has not begun. Open it to confirm.',
      buy: 'This item is bought to be sold: request to buy more.',
      buyRest:
        '{{covered}} being bought{{paper}}; nobody buys the other {{rest}} yet: request to buy more.',
      buying:
        'Waiting for goods: {{covered}} {{uom}} being bought{{paper}}{{due}}. Nothing more to buy, it can go out once received.',
      requested:
        '{{covered}} {{uom}} asked for{{paper}}{{due}}, not ordered yet. Purchasing confirms it and orders from a supplier.',
      late: 'The delivery day {{date}} cannot be met: at least {{days}} days of work are left.',
      lateEnd:
        'The planned end {{date}} cannot be met: at least {{days}} days of work are left.',
      partly: '{{ready}} {{uom}} can be delivered now.',
      elsewhere:
        '{{warehouse}} holds {{qty}} {{uom}}: transfer them, or change the warehouse on the issue slip.',
      owed: 'All delivered. The customer still owes {{amount}} đ.',
      owes: 'All delivered. The customer has not paid everything.',
      done: 'This order is done.',
      promised: ', promised for {{date}}',
      overdue: ', {{days}} days late',
    },
    short: {
      title: 'Materials missing',
      item: '{{item}}: {{missing}} {{uom}} missing ({{why}}).',
      need: '{{qty}} needed',
      have: '{{qty}} in stock',
      coming: '{{qty}} ordered or asked for',
      held: '{{qty}} kept for other work',
      buyOne: 'Request to buy it',
      buyMany: 'Request to buy these {{count}}',
      enoughToMake:
        'All materials are in the warehouse, a work order can be made.',
      papers: {
        materialRequest: 'a purchase request',
        purchaseOrder: 'a purchase order',
        workOrder: 'a work order',
      },
      waitsTitle: 'Waiting for goods',
      shared: '{{item}}: {{onHand}} {{uom}} in the warehouse, enough to issue.',
      moreOne: 'Request {{qty}} {{uom}} more',
      moreMany: 'Request more of {{count}} kinds',
      waits:
        '{{item}}: {{need}} {{uom}} needed, {{onHand}} in the warehouse, {{short}} short.',
      thenReceive: 'Nothing more to buy, work can go on once it is received.',
      thenOrder:
        'Nothing more to ask for. Purchasing orders it, and work can go on once it is in.',
      thenMade: 'Nothing more to buy, it can be used once made.',
      early:
        'What is in the warehouse can go ahead: a short line is filled in with what is there, tick it to issue that.',
      by: {
        purchaseOrder: '{{qty}} on its way on {{paper}}{{due}}.',
        materialRequest:
          '{{qty}} asked for on {{paper}}{{status}}{{due}}, not ordered yet.',
        workOrder: 'The workshop is making {{qty}} on {{paper}}.',
      },
    },
    requestStates: {
      draft: 'draft',
      returned: 'sent back',
      review: 'waiting for approval',
      approved: 'confirmed, not ordered yet',
      active: 'being ordered',
      paused: 'on hold',
      completed: 'ordered',
    },
    work: {
      issueDraft:
        'There is a draft issue {{papers}}: not confirmed, so the workshop has received nothing.',
      issueDrafts:
        'There are {{count}} drafts of an issue, none confirmed, so the workshop has received nothing from them. Use the newest, {{newest}}. To delete: {{older}}.',
      issueDraftMore:
        'There is a draft issue {{papers}}: not confirmed, so the workshop has not received this material.',
      receivePart:
        'The workshop has too little material for the {{qty}} {{uom}} already made. Take in the part it covers, or issue more material:',
      issue: 'Issue materials to the workshop',
      notIssued: 'No material was issued to the workshop for this work order',
      partIssued:
        'The material issued is enough for {{enough}} of {{total}} only',
      firstOnly:
        'The first operation can still be recorded. From the second on, only as many pieces as the material issued is enough for.',
      shopShort: 'The workshop is short of material',
      cannotReceive: '{{qty}} {{uom}} are made but cannot be received yet:',
      lack: '{{item}}: {{need}} {{uom}} needed, {{inShop}} in the workshop, {{missing}} missing',
      kindsEnough: '{{count}} kinds, all in stock',
      inStock: '{{qty}} in stock',
      kinds: '{{count}} kinds: {{states}}',
      states: {
        issued: '{{count}} issued in full',
        enough: '{{count}} in the warehouse',
        waits: '{{count}} waiting for goods',
        buy: '{{count}} to buy',
      },
    },
    rivals: {
      earlier:
        '{{paper}} is due earlier and needs {{qty}} too: issue it here and that one waits for goods.',
      own: '{{paper}} needs {{qty}} too and some of it was bought or made for it: issue it here and that one waits for goods.',
      many: '{{papers}} need it too: issue it here and they wait for goods.',
      more: '{{count}} more',
    },
    waiting: {
      short: '{{paper}} still misses {{lacks}}.',
      lack: '{{qty}} {{uom}} of {{item}}',
      kinds: '{{count}} more kinds',
      issue: '{{paper}} has all its materials: issue them to the workshop.',
      confirm:
        '{{paper}} has all its materials. Open it to confirm, then issue them to the workshop.',
      make: '{{paper}} has all its materials: a work order can be made.',
      ship: '{{paper}} has all its goods: issue them to the customer.',
      more: '{{count}} more papers wait for these goods.',
      workOrder: 'A work order',
      salesOrder: 'A sales order',
    },
    shortages: {
      title: 'Items missing: {{count}}.',
      open: '{{count}} not fully requested yet.',
      allAsked: 'Nothing more to buy, all of it is on its way.',
      none: 'Nothing is missing',
      short: '{{qty}} {{uom}} missing',
      for: 'for',
      more: 'and {{count}} more',
      missing: '{{qty}} still to request',
      asked: 'Waiting for goods, nothing more to buy',
      failed: 'What is missing could not be read. Reload the page.',
    },
    quotations: {
      take: 'Take goods from a quotation',
      more: 'Take more from a quotation',
      taken: 'Taken from {{numbers}}',
      spent: 'Quotation {{number}} is all on',
      gone: 'Nothing is left of quotation {{number}}: it is on {{orders}}.',
      nothing: 'Nothing is left of quotation {{number}}.',
    },
    menu: {
      rawMaterial: 'Request to buy materials',
      buyGoods: 'Request to buy goods',
      hints: {
        workOrder: 'Have the workshop make goods for this order',
        rawMaterial: 'Buy what the workshop needs for this order',
        buyGoods: 'Buy more of the goods that are sold as bought',
        advance: 'The customer pays before delivery',
      },
    },
    materials: {
      lines: 'Buy materials to make',
      line: '{{item}}, {{qty}} {{uom}}',
      rule: 'To buy = needed, less what is free (stock + coming - kept). Coming includes requests not ordered yet.',
      item: 'Material',
      need: 'Needed',
      onHand: 'Stock',
      held: 'Kept',
      coming: 'Coming',
      missing: 'To buy',
      heldBy: 'Kept for',
      heldMore: 'and {{count}} more',
      workOrder: 'a work order',
      salesOrder: 'a sales order',
      count: '{{count}} materials to buy',
      enough: 'All in the warehouse, nothing to buy',
      plenty: 'In the warehouse',
      before: 'This order is already requested on',
      oneRequest: 'a request you may not open',
      beforeRest: 'The table counts only what is still missing.',
      make: 'Make the request',
      empty: 'The workshop has nothing left to make for this order.',
      failed: 'The materials could not be counted. Close and open again.',
      waits: 'Nothing more to buy, {{count}} waiting for goods',
      onItsWay: 'Waiting for goods',
    },
    request: {
      made: 'Purchase request {{number}} made, still a draft',
      had: 'This order already has purchase request {{number}}',
      enough: 'What is missing is already requested or ordered',
      failed: 'The purchase request was not made. Try again.',
    },
  },
};
