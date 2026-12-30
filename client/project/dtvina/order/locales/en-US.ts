/** The words of `client/project/dtvina/order/`. */
export const orderEn = {
  dtvOrder: {
    ship: 'Issue goods to customer',
    shipEarly: 'Issue {{qty}} {{uom}} now',
    shipEarlyAll: 'Issue what is in stock',
    make: 'Make work order',
    openWork: 'Open work order',
    buy: 'Request to buy {{qty}} {{uom}}',
    buyAll: 'Request to buy what is missing',
    openPurchase: 'Open purchase order',
    openRequest: 'Open purchase request',
    issued: 'Issued',
    states: {
      ship: 'To issue',
      short: 'Short of goods',
      making: 'In production',
      buying: 'Being bought',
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
      short:
        '{{left}} {{uom}} needed, {{onHand}} in stock, {{missing}} missing.',
      shortHeld:
        '{{left}} {{uom}} needed, {{onHand}} in stock but {{held}} kept for work due earlier, {{missing}} missing.',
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
      buying: '{{covered}} {{uom}} being bought{{paper}}{{due}}.',
      requested:
        '{{covered}} {{uom}} requested{{paper}}{{due}}. Purchasing confirms it, then orders from a supplier.',
      partly: '{{ready}} {{uom}} can be delivered now.',
      elsewhere:
        '{{warehouse}} holds {{qty}} {{uom}}: transfer them, or change the warehouse on the issue slip.',
      owed: 'All delivered. The customer still owes {{amount}} đ.',
      owes: 'All delivered. The customer has not paid everything.',
      done: 'This order is done.',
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
      asked: 'This order already requested {{qty}}',
      heldMore: 'and {{count}} more',
      workOrder: 'a work order',
      salesOrder: 'a sales order',
      count: '{{count}} materials to buy',
      enough: 'Enough materials, nothing to buy',
      plenty: 'Enough',
      before: 'This order is already requested on',
      oneRequest: 'a request you may not open',
      beforeRest: 'The table counts only what is still missing.',
      make: 'Make the request',
      empty: 'The workshop has nothing left to make for this order.',
      failed: 'The materials could not be counted. Close and open again.',
    },
    request: {
      made: 'Purchase request {{number}} made, still a draft',
      had: 'This order already has purchase request {{number}}',
      enough: 'What is missing is already requested or ordered',
      failed: 'The purchase request was not made. Try again.',
    },
  },
};
