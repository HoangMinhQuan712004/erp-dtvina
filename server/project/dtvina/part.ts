import type { Application } from '@nocobase/app-server/application';
import type { AppApiRouteContribution } from '@nocobase/app-server/router';

/**
 * One part of the CRM on the server (`crm.ts` lists them). A part keeps to its own folder: its types, rules, routes and tables
 * are written there, so that two people never change the same file.
 */
export interface ServerPart {
  /** Under `/api/dtv/…`; a route checks the rights itself. */
  readonly routes: readonly AppApiRouteContribution<Application>[];
  /** Adds the part's document types and rules. Returns the way back. */
  readonly register: (
    container: Application['container'],
  ) => readonly (() => void)[];
}
