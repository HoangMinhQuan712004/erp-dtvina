import type { LucideIcon } from 'lucide-react';
import { createContext, useContext, type ReactNode } from 'react';

import type { RecordPageBundle } from './model.js';

/** One number of "Tóm tắt", declared by the type (record-page.md, block 1). */
export interface RecordSummaryItem {
  readonly label: string;
  readonly value: ReactNode;
  /** The value as words, for the folded summary of a narrow page when `value` is not plain text (a link). */
  readonly text?: string;
  /**
   * A group of its own, drawn full width under the properties with `label` as its heading (application change for the stock fields
   * of an item and a warehouse, docs/design/kho-ui.md mục 6 và 8): the controls need the width a label and value row has no room for.
   */
  readonly section?: boolean;
}

/** An icon of "Thao tác nhanh": the label is its tooltip and its accessible name. */
export interface RecordQuickAction {
  readonly key: string;
  readonly label: string;
  readonly icon: LucideIcon;
  readonly onSelect: () => void;
  readonly disabled?: boolean;
}

/** The side column's blocks after "Tóm tắt", in the order of record-page.md. */
export type RecordBlock =
  | 'quickActions'
  | 'progress'
  | 'approval'
  | 'related'
  | 'assignments'
  | 'owner'
  | 'attachments';

/** What a record page tells everything inside it: the tab contents, the blocks and the type's own pieces. */
export interface RecordPageContextValue {
  readonly bundle: RecordPageBundle;
  /** The record's name as the header and "Tóm tắt" show it. */
  readonly title: ReactNode;
  readonly summary: readonly RecordSummaryItem[];
  /** The type's own labels beside the name, such as "Ngừng dùng". */
  readonly badges: ReactNode;
  /** The blocks this type's side column has; every block when undefined. */
  readonly blocks: readonly RecordBlock[] | undefined;
  readonly quickActions: readonly RecordQuickAction[];
  /**
   * The person may change the record now: their permission and, for a document, a draft or a returned one. A
   * document in review (Chờ duyệt) or later reads only (record-page.md, "Xem và sửa").
   */
  readonly editable: boolean;
  /** The field errors of the last save, by field; the type's form shows each beside its field. */
  readonly errors: Readonly<Record<string, string>>;
  /**
   * Sets the errors anew: those of fields the person has since made right go, and with them their tabs' marks; those of
   * moved lines follow them.
   */
  readonly replaceErrors: (errors: Readonly<Record<string, string>>) => void;
  /** Saves the type's form as the page's own Lưu does (errors marked, the toast, the record read again); a no-op without `onSave`. */
  readonly save: () => Promise<void>;
  /** A save is running. */
  readonly saving: boolean;
  /** The status path is left out of the header: the type's own badge is the one status label (an approved invoice says its payment status). */
  readonly singleStatus?: boolean;
  /** Reads the record and its blocks again, such as after a step. */
  readonly reload: () => void;
  /** Changes after every reload, for blocks that read on their own (Tiến trình duyệt). */
  readonly refreshKey: number;
  /** The page of another record, or the search page when its type has no record page yet. */
  readonly linkTo: (type: string, id: string, number?: string | null) => string;
  /** A field's name as a person reads it. */
  readonly fieldLabel: (field: string) => string;
}

export const RecordPageContext = createContext<RecordPageContextValue | null>(
  null,
);

/** Inside a record page's tabs and blocks: the record and what the page knows about it. */
export function useRecordPage(): RecordPageContextValue {
  const value = useContext(RecordPageContext);
  if (!value) throw new Error('useRecordPage() is used outside a RecordPage.');
  return value;
}
