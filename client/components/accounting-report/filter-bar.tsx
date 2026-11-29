import type { ReactNode } from 'react';

export { FilterChip } from './filter-chip.js';

/** A secondary filter of a report: its row in the panel and what it shows on the line while it is on. */
export interface ReportFilter {
  readonly key: string;
  /** The name over its control in the panel, "Khoảng tuổi (ngày)". */
  readonly label: string;
  /** A line of help under the name, when the control alone is not clear. */
  readonly hint?: string;
  /** What the server refused in this filter, in the person's words: shown under the toolbar line, where the filters are. */
  readonly error?: string;
  /** The control in the panel, the panel's width (a switch is the whole row, with its own short label). */
  readonly control: ReactNode;
  /** A switch sits in the panel's second block, apart from the boxes. */
  readonly kind?: 'field' | 'switch';
  /** Whether it is on (not its first value): it counts on "Lọc" and its chips show. */
  readonly on: boolean;
  /** The chips of this filter on the line while it is on (`FilterChip`, `PickChip` or `ChipList`). */
  readonly chips?: ReactNode;
  /** `ReportToolbar` only: a yes or no shown as a toggle chip ("Đã huỷ") on a wide row, with its short text and its setter. */
  readonly toggle?: {
    readonly label: string;
    readonly set: (on: boolean) => void;
    /** Whether the switch is on (`on` above is whether it departs from its first value). Without it, `on`. */
    readonly value?: boolean;
  };
}
