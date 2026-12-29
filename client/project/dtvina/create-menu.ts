import { registerCreateMenuEntry } from '#lib/create-menu';

/**
 * "Tạo ▾" of a sales order asks for the right to make each paper without knowing what is closed, and an administrator holds
 * every right: the two entries of the closed papers are taken out under their own keys.
 */
export function takeOutClosedEntries(): void {
  for (const [key, creates] of [
    ['deliveryNote', 'deliveryNote'],
    ['salesInvoice', 'salesInvoice'],
  ] as const)
    registerCreateMenuEntry({
      key,
      from: 'salesOrder',
      creates,
      label: '',
      visible: () => false,
    });
}
