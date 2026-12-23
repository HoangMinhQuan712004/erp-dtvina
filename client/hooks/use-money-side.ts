import { useDocumentCan } from '../routing/document-view-access.js';

/**
 * Whether the person may collect from customers (`collect`) or pay suppliers (`pay`): the two rights of a payment
 * (server: documents/service.ts). A screen offers no button or switch of a side the person does not hold.
 */
export function useMoneySide(side: 'collect' | 'pay'): boolean {
  const whole = useDocumentCan('paymentEntry', side).can;
  const create = useDocumentCan('paymentEntry', `${side}_create`).can;
  return whole || create;
}
