import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentType } from './registry.js';
import type { DocumentCaller, DocumentRecord } from './service.js';

/**
 * The rules a feature adds to one catalog type (ERPNext's `validate`, `on_trash` and `on_update` of the doctype's own
 * class; docs/design/accounting.md 2.1 and 2.4). `DocumentService` calls each hook inside the write transaction, after the
 * framework's own checks and, for a tree catalog, under the tree's lock; a hook refuses by throwing a `DocumentError`.
 * The hooks read and write through `tx` only: on SQLite a read through the root connection inside a transaction waits
 * forever (`.agents/rules/documents.md`, "Rules the service keeps").
 */
export interface DocumentRuleContext {
  readonly tx: DatabaseConnection;
  readonly type: DocumentType;
  readonly caller: DocumentCaller;
  /** What `DocumentRules.prepare` answered before the transaction began. */
  readonly prepared: unknown;
}

export interface DocumentRules {
  /**
   * Read before the write transaction opens, with the root connection, and handed to every hook as `prepared`: what a hook
   * would otherwise have to read through the root connection inside the transaction (a role the caller holds, which needs
   * the organisation snapshot).
   */
  readonly prepare?: (caller: DocumentCaller) => Promise<unknown>;
  /** A new record, its values checked by the framework; may change them (derived fields) before the insert. */
  readonly beforeCreate?: (
    context: DocumentRuleContext,
    values: Record<string, unknown>,
  ) => Promise<void>;
  /**
   * An edit: `values` are what was sent (a hook may change them: derived fields); `before` is the record as locked. Runs
   * before the tree is reshaped.
   */
  readonly beforeUpdate?: (
    context: DocumentRuleContext,
    change: {
      readonly id: string;
      readonly before: DocumentRecord;
      readonly values: Record<string, unknown>;
    },
  ) => Promise<void>;
  /** After the row is written: what the edit does to other rows (a group's type reaching its children). */
  readonly afterUpdate?: (
    context: DocumentRuleContext,
    change: {
      readonly id: string;
      readonly before: DocumentRecord;
      readonly values: Record<string, unknown>;
    },
  ) => Promise<void>;
  /** Deleting; the tree's own checks (children) have passed. */
  readonly beforeRemove?: (
    context: DocumentRuleContext,
    target: { readonly id: string; readonly before: DocumentRecord },
  ) => Promise<void>;
  /** "Ngừng dùng" (`active` false) or "Dùng lại" (true): ERPNext's `disabled`. */
  readonly beforeActive?: (
    context: DocumentRuleContext,
    change: {
      readonly id: string;
      readonly before: DocumentRecord;
      readonly active: boolean;
    },
  ) => Promise<void>;
}
