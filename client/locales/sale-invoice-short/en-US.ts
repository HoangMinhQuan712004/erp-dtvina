/** Words of the short sales invoice (a project with `fullEntry` off). */
export const messages = {
  headWarehouse: 'Issue warehouse',
  onHand: 'In stock',
  shortBy: '{{qty}} short',
  lot: 'Lot',
  lotAuto: 'First expiring lot',
  lotUntil: 'until {{date}}',
  take: 'Take from delivery notes and orders',
  takeCount: 'Take {{count}} documents',
  takeHint: 'Only what has not been invoiced is added',
  number: 'Document',
  kind: 'Kind',
  date: 'Date',
  left: 'Lines left',
  all: 'Select all',
  orders: '{{count}} sales orders',
  notes: '{{count}} delivery notes',
  and: '{{first}} and {{last}}',
  owed: 'To collect',
  total: 'Total',
  goods: 'Goods',
  advance: 'Take off the advance',
  debt: 'Customer debt, this invoice included',
  discount: 'Discount',
  overTitle:
    'Over the credit limit by {{amount}}. It cannot be confirmed; the draft can be saved.',
  overController_manager:
    'Over the credit limit by {{amount}}. You have the Manage level in Sales and can still confirm it.',
  overController:
    'Over the credit limit by {{amount}}. You can still confirm it as a credit controller.',
  overBody:
    'The customer owes {{owes}}; with this invoice, {{adds}}, it is {{sum}}, over the limit of {{limit}}.',
  collect: 'Receive from this customer',
  collectShort: 'Receive',
  askController_manager:
    'Someone with the Manage level in Sales has to confirm.',
  askController: 'Ask a credit limit controller to confirm it.',
  scanOutside: 'This code is not in the documents being invoiced.',
  scanFull: 'Line {{line}} already holds all that is left ({{qty}}).',
};
