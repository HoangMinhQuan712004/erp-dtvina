import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentType } from './registry.js';
import type { DocumentCaller, DocumentRecord } from './service.js';
import type { CreateDocumentInput } from './service.js';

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
  /**
   * Values the numbering conditions of a new document read besides what was sent (a field the rules derive later, such as the purpose
   * its type gives a stock entry). Read before the number is planned, with the values sent; never stored.
   */
  readonly forNumbering?: (
    values: Readonly<Record<string, unknown>>,
  ) => Promise<Readonly<Record<string, unknown>>>;
  /**
   * A number the rules give a new document in place of the series' (the delivery note that returns goods is `<number of the note it
   * returns>-TH<n>`, dot 4 of Bán hàng). `applies` is read with the values sent, before the transaction; `next` inside it, where it may
   * lock what it counts. The number must still be free, else the write is refused `NUMBER_TAKEN`. A number typed by hand wins.
   */
  readonly fixedNumber?: {
    readonly applies: (values: Readonly<Record<string, unknown>>) => boolean;
    readonly next: (
      tx: DatabaseConnection,
      values: Readonly<Record<string, unknown>>,
    ) => Promise<string>;
  };
  /**
   * The values a `choice` field of the head offers now, by field name, when the company's settings narrow them (the forms of its
   * accounting circular): the type's description lists only these. The rules still check what is written.
   */
  readonly offeredOptions?: () => Promise<
    Readonly<Record<string, readonly string[]>>
  >;
  /**
   * The lines (child tables) of a record being created or edited, after the framework has typed them and before it checks
   * required line fields: `lines` is undefined when the write sent none, else the rows by line key, which a hook may change
   * (ERPNext's `fetch_from` on a child row). `values` is what the write sent for the header (never the stored record: read
   * `before` for that). On a create it runs right after `beforeCreate`, on an edit right after `beforeUpdate`; both under the
   * tree's lock when the type is a tree.
   */
  readonly lines?: (
    context: DocumentRuleContext,
    change: {
      readonly id?: string;
      readonly before?: DocumentRecord;
      readonly values: Record<string, unknown>;
      readonly lines: Record<string, Record<string, unknown>[]> | undefined;
      /**
       * Gives a line table the rows the rule has made (the schedule an invoice's rules build, the tax rows they copy from a
       * template): all rows of `key` are replaced by `rows`, which are typed and checked like rows a client sent. Changing the
       * `lines` above in place edits the rows the write already has; this adds, removes and works when the write sent no lines
       * at all (an edit of the header alone that changes what the lines hold).
       */
      readonly replaceLines: (
        key: string,
        rows: readonly Record<string, unknown>[],
      ) => void;
    },
  ) => Promise<void>;
  /**
   * A new document that follows from another stays with whoever held that one (#240): its owner and unit, read before the
   * number is planned. Null leaves them to whoever makes it. An owner named in the write wins.
   */
  readonly keptOwner?: (
    connection: DatabaseConnection,
    input: CreateDocumentInput,
  ) => Promise<{
    readonly ownerId: string;
    readonly unitId: string | null;
  } | null>;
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
  /**
   * A new record is written (its row and lines), inside the transaction, before the audit row (ERPNext's `after_insert`). A document it
   * makes through `DocumentService` is made joined to `context.tx` (`documents.join(tx, ...)`) and commits or rolls back with this
   * one. Optional: a type without it is saved as before. Added for the subscription's first invoice.
   */
  readonly afterCreate?: (
    context: DocumentRuleContext,
    created: { readonly id: string },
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
