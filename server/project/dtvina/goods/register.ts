import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';

import { postingServiceToken } from '../../../accounting/posting.js';
import { documentRegistryToken } from '../../../documents/registry.js';
import { documentServiceToken } from '../../../documents/service.js';
import { assignmentServiceToken } from '../../../assignment/service.js';
import { excelServiceToken } from '../../../excel/service.js';
import { featuresServiceToken } from '../../../features/service.js';
import { numberingServiceToken } from '../../../numbering/service.js';
import { processEngineToken } from '../../../process/engine.js';
import { namingSlip, wearSlips } from './face.js';
import { guardHidden, type GoodsDeps } from './hidden.js';
import { issueRules, issueStep } from './issue.js';
import { receiptRules, receiptStep } from './receipt.js';
import {
  DTV_GOODS_ISSUE,
  DTV_GOODS_RECEIPT,
  GOODS_ISSUES,
  GOODS_RECEIPTS,
  goodsIssueType,
  goodsReceiptType,
} from './types.js';

/** Joins the goods slips to the application. Returns the way back. */
export function registerGoodsSlips(
  container: Application['container'],
): (() => void)[] {
  const documents = container.resolve(documentServiceToken);
  const registry = container.resolve(documentRegistryToken);
  const posting = container.resolve(postingServiceToken);
  const deps: GoodsDeps = {
    documents: () => documents,
    posting: () => posting,
  };
  const connection = () => container.resolve(databaseManagerToken).connection();
  return [
    wearSlips({
      documents,
      registry,
      numbering: container.resolve(numberingServiceToken),
      excel: container.resolve(excelServiceToken),
      work: container.resolve(assignmentServiceToken),
      process: container.resolve(processEngineToken),
      closed: () => container.resolve(featuresServiceToken).closed(),
    }),
    ...guardHidden({ ...deps, connection }, [GOODS_RECEIPTS, GOODS_ISSUES]),
    registry.add(goodsReceiptType()),
    documents.useRules(DTV_GOODS_RECEIPT, receiptRules()),
    posting.useStepHandler(
      DTV_GOODS_RECEIPT,
      namingSlip(DTV_GOODS_RECEIPT, receiptStep(deps)),
    ),
    registry.add(goodsIssueType()),
    documents.useRules(DTV_GOODS_ISSUE, issueRules()),
    posting.useStepHandler(
      DTV_GOODS_ISSUE,
      namingSlip(DTV_GOODS_ISSUE, issueStep(deps)),
    ),
  ];
}
