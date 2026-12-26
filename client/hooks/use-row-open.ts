import type { MouseEvent } from 'react';
import { useRef } from 'react';
import { useHref, useNavigate, type To } from 'react-router';

import { keepRecordPreview } from '#components/record-preview';

/** What does its own work inside a row: the number's link, a tick box, the row's menu. */
const OWN =
  'a, button, input, label, [role="checkbox"], [role="menuitem"], [role="menu"]';

/**
 * A list of papers opens the paper wherever its row is pressed, as the shared document list does (#204). Put
 * `onClickCapture` on an element around the table and `onRowClick` on the `DataTable`; `to` answers undefined for a row
 * with nothing to open.
 */
export function useRowOpen<TRow>(to: (row: TRow) => To | undefined): {
  readonly onClickCapture: (event: MouseEvent) => void;
  readonly onRowClick: (row: { readonly original: TRow }) => void;
} {
  const navigate = useNavigate();
  const root = useHref('/').replace(/\/$/, '');
  const last = useRef<MouseEvent | null>(null);
  return {
    onClickCapture: (event) => {
      last.current = event;
    },
    onRowClick: (row) => {
      const event = last.current;
      last.current = null;
      // No event: the row was opened with the keyboard.
      if (event && (event.target as HTMLElement).closest(OWN)) return;
      const target = to(row.original);
      if (!target) return;
      // What the row says is shown at once while the record is read, as when its number is pressed.
      const link = (event?.target as HTMLElement | undefined)
        ?.closest("tr, [data-slot='data-table-card']")
        ?.querySelector<HTMLAnchorElement>("a[data-slot='record-link']");
      if (link) keepRecordPreview(link);
      const path =
        typeof target === 'string' ? target : (target.pathname ?? '');
      if (event && (event.ctrlKey || event.metaKey))
        window.open(`${root}${path}`, '_blank', 'noopener');
      else void navigate(target);
    },
  };
}
