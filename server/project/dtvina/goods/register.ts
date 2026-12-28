import type { Application } from '@nocobase/app-server/application';

import { postingServiceToken } from '../../../accounting/posting.js';
import { documentRegistryToken } from '../../../documents/registry.js';
import { documentServiceToken } from '../../../documents/service.js';
import type { GoodsDeps } from './hidden.js';
import { receiptRules, receiptStep } from './receipt.js';
import { DTV_GOODS_RECEIPT, goodsReceiptType } from './types.js';

/** Joins the goods slips to the application. Returns the way back. */
export function registerGoodsSlips(
  container: Application['container'],
): (() => void)[] {
  const documents = container.resolve(documentServiceToken);
  const deps: GoodsDeps = { documents: () => documents };
  return [
    container.resolve(documentRegistryToken).add(goodsReceiptType()),
    documents.useRules(DTV_GOODS_RECEIPT, receiptRules()),
    container
      .resolve(postingServiceToken)
      .useStepHandler(DTV_GOODS_RECEIPT, receiptStep(deps)),
  ];
}
