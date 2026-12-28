import type { Application } from '@nocobase/app-server/application';
import { ServiceProvider } from '@nocobase/service-provider';

import { registerGoodsSlips } from './goods/register.js';

/** Everything of DT Vina that joins the server at its start (`.agents/rules/project.md`). */
export default class DtvinaProvider extends ServiceProvider<Application> {
  readonly name = 'dtvina/server';
  private readonly releases: (() => void)[] = [];

  override async boot(): Promise<void> {
    this.releases.push(...registerGoodsSlips(this.app.container));
  }

  override async shutdown(): Promise<void> {
    for (const release of this.releases.splice(0).reverse()) release();
  }
}
