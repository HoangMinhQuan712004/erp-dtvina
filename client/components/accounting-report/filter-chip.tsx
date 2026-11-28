import { useTranslation } from '@nocobase/i18n/client';
import { createContext, useContext, type ReactElement } from 'react';

/**
 * The chip of one filter on a report's applied line, "Nhóm: Đại lý cấp 1 ×": a press on its text opens the filter panel
 * of whichever bar the report stands on (`PanelContext` is provided by `ReportToolbar` and by the older `ReportFilterBar`),
 * the × lets go of the filter.
 */

export interface PanelControl {
  /** Opens the panel: a chip's body asks for it. */
  readonly open: () => void;
}
// eslint-disable-next-line react-refresh/only-export-components -- the context and the chips that read it belong together
export const PanelContext = createContext<PanelControl | null>(null);

/** A chip on the line: the filter's name and value, a press opens the panel, the × lets go. */
export function FilterChip({
  label,
  text,
  onRemove,
}: {
  readonly label: string;
  readonly text: string;
  readonly onRemove: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const panel = useContext(PanelContext);
  const full = label ? `${label}: ${text}` : text;
  return (
    <span
      data-slot='report-chip'
      data-filter-chip
      className='inline-flex h-8 max-w-80 shrink-0 items-center rounded-md bg-accent pr-1 text-[13px] pointer-coarse:h-11'
    >
      <button
        type='button'
        title={full}
        aria-label={full}
        className='min-w-0 truncate rounded-sm pr-1 pl-2 text-left focus-visible:outline-2 focus-visible:outline-ring'
        onClick={() => panel?.open()}
      >
        {label ? (
          <span className='text-muted-foreground'>{label}: </span>
        ) : null}
        {text}
      </button>
      <button
        type='button'
        aria-label={t('accountingReports.filters.remove', { name: full })}
        className='relative inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:size-8 pointer-coarse:after:absolute pointer-coarse:after:-inset-2 pointer-coarse:after:content-[""]'
        onClick={onRemove}
      >
        <XMark />
      </button>
    </span>
  );
}

function XMark(): ReactElement {
  return (
    <svg
      viewBox='0 0 24 24'
      className='size-3.5'
      fill='none'
      stroke='currentColor'
      strokeWidth='2'
      strokeLinecap='round'
      aria-hidden
    >
      <path d='M18 6 6 18M6 6l12 12' />
    </svg>
  );
}

