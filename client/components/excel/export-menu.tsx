import { useTranslation } from '@nocobase/i18n/client';
import {
  DownloadIcon,
  FileSpreadsheetIcon,
  FileUpIcon,
  HistoryIcon,
  PencilLineIcon,
} from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';

/** What an export sends besides its mode: the list's own query and the columns as shown. */
export interface ExcelExportQuery {
  readonly filter?: readonly unknown[];
  readonly sort?: readonly string[];
  readonly q?: string;
  readonly offset?: number;
  readonly limit?: number;
  /** The visible columns in their order, with their titles. */
  readonly columns: readonly {
    readonly field: string;
    readonly title: string;
  }[];
  /** The titles of every field, for the editable layout (`<line>.<field>` for lines). */
  readonly titles?: Readonly<Record<string, string>>;
}

export type ExcelExportBody = Readonly<Record<string, unknown>>;

/**
 * "Xuất Excel" on a list's toolbar (permissions.md, "Xuất Excel"): the page shown or every match of the filter, as the
 * table shows it; or the file to edit and import again. Rows picked go through the table's bulk actions
 * (`excelBulkExport`). Render it from `DataTable`'s `toolbar`.
 */
export function ExcelExportMenu({
  type,
  typeTitle,
  query,
  pageRows,
  totalRows,
  canImport,
  start,
  asItems = false,
}: {
  readonly type: string;
  readonly typeTitle: string;
  readonly query: ExcelExportQuery;
  readonly pageRows: number;
  /** Every match, when known. */
  readonly totalRows?: number;
  readonly canImport: boolean;
  readonly start: (
    path: string,
    body: ExcelExportBody,
    label: string,
  ) => Promise<void>;
  /**
   * The menu's content alone, for a menu that is not this one's: under 640px the list toolbar puts the export in its
   * "⋯" menu beside the sort, so the row keeps search, "Lọc" and "⋯" (docs/design/accounting-ui.md, "Làm lại 3").
   */
  readonly asItems?: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(i18n.language);
  const path = `excel/types/${encodeURIComponent(type)}/exports`;
  const base = {
    ...(query.filter?.length ? { filter: query.filter } : {}),
    ...(query.sort?.length ? { sort: query.sort } : {}),
    ...(query.q ? { q: query.q } : {}),
    columns: query.columns,
    // The words of the choices (`<field>=<value>`) go with the columns, so a cell says them and not the code.
    ...(query.titles ? { titles: query.titles } : {}),
    typeTitle,
    locale: i18n.language,
  };
  const items = (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel>{t('excel.export.asShown')}</DropdownMenuLabel>
        <DropdownMenuItem
          disabled={!pageRows}
          onClick={() =>
            void start(
              path,
              {
                ...base,
                mode: 'page',
                offset: query.offset ?? 0,
                limit: query.limit ?? pageRows,
              },
              t('excel.export.pageLabel', { title: typeTitle }),
            )
          }
        >
          <FileSpreadsheetIcon />
          <span className='flex-1'>{t('excel.export.page')}</span>
          <span className='text-xs text-muted-foreground tabular-nums'>
            {number.format(pageRows)}
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!totalRows}
          onClick={() =>
            void start(
              path,
              { ...base, mode: 'all' },
              t('excel.export.allLabel', { title: typeTitle }),
            )
          }
        >
          <FileSpreadsheetIcon />
          <span className='flex-1'>{t('excel.export.all')}</span>
          {totalRows ? (
            <span className='text-xs text-muted-foreground tabular-nums'>
              {number.format(totalRows)}
            </span>
          ) : null}
        </DropdownMenuItem>
      </DropdownMenuGroup>
      {canImport ? (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>
              {t('excel.export.forEditGroup')}
            </DropdownMenuLabel>
            <DropdownMenuItem
              disabled={!totalRows}
              onClick={() =>
                void start(
                  path,
                  {
                    ...base,
                    mode: 'all',
                    forEdit: true,
                    ...(query.titles ? { titles: query.titles } : {}),
                  },
                  t('excel.export.forEditLabel', { title: typeTitle }),
                )
              }
            >
              <PencilLineIcon />
              <span className='flex flex-col'>
                <span>{t('excel.export.forEdit')}</span>
                <span className='text-xs text-muted-foreground'>
                  {t('excel.export.forEditHint')}
                </span>
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem
              render={<Link to={`/excel/import/${encodeURIComponent(type)}`} />}
            >
              <FileUpIcon />
              {t('excel.import.open')}
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </>
      ) : null}
      {/* The person's own history, which no other menu lists (docs/design/cai-dat-gon.md, "Menu góc phải"). */}
      <DropdownMenuSeparator />
      <DropdownMenuItem render={<Link to='/excel' />}>
        <HistoryIcon />
        {t('ownPages.excelHistory')}
      </DropdownMenuItem>
    </>
  );
  if (asItems) return items;
  return (
    <DropdownMenu>
      {/* A secondary button, not the blue-outlined one (docs/design/accounting-ui.md, "Làm lại 3", button tiers). */}
      <DropdownMenuTrigger render={<Button variant='secondary' />}>
        <DownloadIcon />
        <span className='max-md:sr-only'>{t('excel.export.menu')}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-72'>
        {items}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
