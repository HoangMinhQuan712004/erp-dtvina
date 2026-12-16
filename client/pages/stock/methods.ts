import { METHOD_ORDER, SUPPORTED_METHODS } from './data.js';

/**
 * Which valuation methods a regime lets a kind of stock take (docs/design/kho-fields/k1-phuong-phap.md 1.2 and 4.10). The server holds the
 * same table (`server/stock/methods.ts`, `allowedMethods`) and refuses what it does not allow; this copy only decides what the lists OFFER
 * before a save, for the default method of Thiết lập kho, which has no item to ask. An item's list comes from the server with the item.
 */
export type Framework = string;
export type Kind = 'material' | 'tools' | 'finished' | 'goods' | 'other';
export type InventoryMethod = string;

export function allowedFor(
  framework: Framework,
  kind: Kind,
  inventory: InventoryMethod,
): readonly string[] {
  const named = kind !== 'other';
  const list: string[] = [];
  if (framework === 'tt99' || named) {
    list.push('Specific Identification');
    if (inventory === 'perpetual') list.push('Moving Average');
    list.push('Weighted Average (Period)', 'FIFO');
  }
  if (framework === 'tt99' || kind === 'goods') list.push('Retail');
  if (framework === 'tt99' && inventory === 'perpetual')
    list.push('Standard Cost');
  if (inventory === 'perpetual' && (kind === 'material' || kind === 'finished'))
    list.push('Book Rate');
  return METHOD_ORDER.filter((method) => list.includes(method));
}

/** The methods EVERY kind of stock may take: what a company-wide default can offer without the server refusing it for some item. */
export function defaultChoices(
  framework: Framework,
  inventory: InventoryMethod,
): readonly string[] {
  const kinds: readonly Kind[] =
    framework === 'tt99'
      ? ['material', 'tools', 'finished', 'goods', 'other']
      : ['material', 'tools', 'finished', 'goods'];
  return kinds
    .map((kind) => allowedFor(framework, kind, inventory))
    .reduce((left, right) => left.filter((method) => right.includes(method)))
    // A company-wide default cannot be specific identification: it needs each item kept by batch.
    .filter((method) => SUPPORTED_METHODS.includes(method) && method !== 'Specific Identification');
}
