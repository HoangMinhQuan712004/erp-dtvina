import { useTranslation } from '@nocobase/i18n/client';
import { FileSpreadsheetIcon } from 'lucide-react';
import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type RefObject,
} from 'react';

import { useExcelExport } from '#components/excel/use-excel-export';
import { Button } from '#components/ui/button';

/** "Xuất Excel" for a report: the filters and grouping on screen go to the shared export, which runs in the background. */
export function useReportExport(
  report: string,
  filters: Readonly<Record<string, unknown>> | null,
  name: string,
): {
  readonly button: ReactElement;
  readonly dialog: ReactElement;
  /** Starts the export, as the button does. */
  readonly start: () => void;
} {
  const { t, i18n } = useTranslation();
  const exporter = useExcelExport();
  const locale = (['vi-VN', 'en-US', 'zh-CN'] as const).find(
    (item) => item === i18n.language,
  );
  const start = () => {
    if (filters)
      void exporter.start(
        'accounting/reports/export',
        { report, filters, ...(locale ? { locale } : {}) },
        name,
      );
  };
  const button = (
    // A secondary button (no blue outline); on a phone only the icon, named for a screen reader, so the head stays one row.
    <Button
      type='button'
      variant='secondary'
      disabled={!filters}
      className='max-sm:size-11 max-sm:px-0'
      aria-label={t('accountingReports.export')}
      onClick={start}
    >
      <FileSpreadsheetIcon aria-hidden />
      <span className='max-sm:sr-only'>{t('accountingReports.export')}</span>
    </Button>
  );
  return { button, dialog: exporter.dialog, start };
}

/**
 * The width of an element, kept current; 0 until it is laid out (a test without layout). A report draws its table from
 * the width it has, not the window's: the same screen is wide in a window and narrow beside a drawer.
 */
export function useElementWidth<T extends HTMLElement>(): readonly [
  RefObject<T | null>,
  number,
] {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const measure = () => setWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}
