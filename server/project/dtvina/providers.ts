import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';

import {
  documentServiceToken,
  type BeforeApprovalHook,
} from '../../documents/service.js';
import { MANUFACTURE_ENTRY } from '../../manufacturing/finished-goods.js';
import { MANUFACTURE_TRANSFER } from '../../manufacturing/material-types.js';
import { CRM_PARTS } from './crm.js';
import { figuresMiddleware, slipOfRoutes } from './goods/face.js';
import { lineFactsRoutes } from './goods/line-facts.js';
import { registerGoodsSlips } from './goods/register.js';
import { checkIssued } from './output/gate.js';
import { outputRoutes } from './output/routes.js';
import { machineRoutes } from './machines/routes.js';
import { checkIssue } from './order/issue-gate.js';
import { orderRoutes } from './order/routes.js';
import { planRoutes } from './plan/routes.js';
import { qualityPart } from './quality/register.js';
import { stockRoutes } from './stock/routes.js';

/** Everything of DT Vina that joins the server at its start (`.agents/rules/project.md`). */
export default class DtvinaProvider extends ServiceProvider<Application> {
  readonly name = 'dtvina/server';
  private readonly releases: (() => void)[] = [];

  constructor(app: Application) {
    super(app);
    // Routes are taken only before the application starts, so not in `boot`.
    app.addHttpMiddleware(figuresMiddleware);
    app.addRoutes(slipOfRoutes, { owner: 'dtvina' });
    app.addRoutes(lineFactsRoutes, { owner: 'dtvina' });
    app.addRoutes(outputRoutes, { owner: 'dtvina' });
    app.addRoutes(machineRoutes, { owner: 'dtvina' });
    app.addRoutes(orderRoutes, { owner: 'dtvina' });
    app.addRoutes(planRoutes, { owner: 'dtvina' });
    app.addRoutes(stockRoutes, { owner: 'dtvina' });
    for (const { routes } of CRM_PARTS)
      for (const route of routes) app.addRoutes(route, { owner: 'dtvina' });
    for (const route of qualityPart.routes)
      app.addRoutes(route, { owner: 'dtvina' });
  }

  override async boot(): Promise<void> {
    const { container } = this.app;
    const documents = container.resolve(documentServiceToken);
    // Inside a step this is the step's own transaction.
    const connection = () =>
      container.resolve(databaseManagerToken).connection();
    const issued: BeforeApprovalHook = (_caller, { id }) =>
      checkIssued(connection(), id);
    const inStock: BeforeApprovalHook = (caller, { id }) =>
      checkIssue(connection(), documents, caller, id);
    this.releases.push(
      documents.useBeforeApproval(MANUFACTURE_TRANSFER, inStock),
      documents.useBeforeFlowApproval(MANUFACTURE_TRANSFER, inStock),
      documents.useBeforeApproval(MANUFACTURE_ENTRY, issued),
      documents.useBeforeFlowApproval(MANUFACTURE_ENTRY, issued),
      ...registerGoodsSlips(container),
      ...CRM_PARTS.flatMap((part) => part.register(container)),
      ...qualityPart.register(container),
    );
  }

  override async shutdown(): Promise<void> {
    for (const release of this.releases.splice(0).reverse()) release();
  }
}
