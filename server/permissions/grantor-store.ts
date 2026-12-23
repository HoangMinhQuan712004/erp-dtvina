/**
 * Who is asking, for the length of a writing request (grant-guard.ts). On its own, with no import of anything that
 * reads documents or roles, so the organisation service can ask without importing the permission modules.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import type { OrgSnapshot } from '../organization/tree.js';

/** What the rule asks of the request's authorization context. */
export interface GrantorAccess {
  authorize(input: {
    resource: { type: string; id: string };
    action: string;
  }): Promise<{ effect: string }>;
  can(input: {
    resource: { type: string; id: string };
    action: string;
  }): Promise<boolean>;
}

/** What giving a role hands out. */
export interface RoleGrants {
  readonly title?: unknown;
  readonly grants?: readonly unknown[];
}

/** Who is asking, kept for one writing request. */
export interface Grantor {
  readonly userId: string;
  readonly unrestricted: boolean;
  readonly access: GrantorAccess;
  /** The organisation as it stood when the request came in; only for requests that may change it. */
  readonly orgBefore?: OrgSnapshot;
  /** The translation key of a document type's name, for the words of a refusal. */
  readonly titleOf?: (resourceId: string) => string | undefined;
  /** Roles through a unit already written to the trail in this request. */
  readonly logged: Set<string>;
}

export const grantorStore = new AsyncLocalStorage<Grantor>();
