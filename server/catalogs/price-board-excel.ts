/**
 * "Xuất Excel" of "Bảng giá" (short edition): the rows the filter finds, with the columns the table shows. The prices come
 * from the board's own read, so a side the person may not see is not in the answer, and its columns are not in the file
 * whatever the request asks for. A board is a few hundred items, so the file is built in the request (as the cost cards
 * of Sản xuất are), not queued as a list export is.
 */
import type { DatabaseConnection } from '@nocobase/db';
import ExcelJS from 'exceljs';

import type { DocumentCaller } from '../documents/service.js';
import {
  MAX_PAGE_SIZE,
  priceBoard,
  type PriceBoardDeps,
  type PriceBoardQuery,
  type PriceBoardRow,
  type SideLevel,
} from './price-board.js';

export const EXPORT_COLUMNS = [
  'name',
  'group',
  'uom',
  'lastRate',
  'buying',
  'selling',
] as const;
export type ExportColumn = (typeof EXPORT_COLUMNS)[number];

const MAX_PAGES = 100;

const seen = (level: SideLevel): boolean => level === 'view' || level === 'edit';

export async function priceBoardWorkbook(
  connection: DatabaseConnection,
  deps: PriceBoardDeps,
  caller: DocumentCaller,
  query: Omit<PriceBoardQuery, 'page' | 'pageSize'>,
  columns: readonly { readonly key: ExportColumn; readonly title: string }[],
  codeTitle: string,
): Promise<{ readonly bytes: ArrayBuffer; readonly rows: number }> {
  const rows: PriceBoardRow[] = [];
  let sides: Readonly<Record<'buying' | 'selling', SideLevel>> | undefined;
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const read = await priceBoard(connection, deps, caller, {
      ...query,
      page,
      pageSize: MAX_PAGE_SIZE,
    });
    sides = read.sides;
    rows.push(...read.rows);
    if (rows.length >= read.total || !read.rows.length) break;
  }
  const allowed = columns.filter(
    ({ key }) =>
      !(
        (key === 'buying' || key === 'lastRate') &&
        !seen(sides?.buying ?? 'hidden')
      ) && !(key === 'selling' && !seen(sides?.selling ?? 'hidden')),
  );
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Bảng giá', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  const layout = allowed.flatMap(({ key, title }) =>
    key === 'name'
      ? [
          { key: 'code', header: codeTitle, width: 16 },
          { key, header: title, width: 44 },
        ]
      : [{ key, header: title, width: key === 'group' ? 24 : 16 }],
  );
  sheet.columns = layout;
  sheet.getRow(1).font = { bold: true };
  const money = new Set(['lastRate', 'buying', 'selling']);
  for (const row of rows) {
    const values: Record<string, unknown> = {
      code: row.code,
      name: row.name,
      group: row.groupName ?? '',
      uom: row.uomName,
      lastRate: row.lastRate ?? null,
      buying: row.buying ?? null,
      selling: row.selling ?? null,
    };
    const added = sheet.addRow(
      Object.fromEntries(layout.map(({ key }) => [key, values[key]])),
    );
    for (const { key } of layout)
      if (money.has(key)) added.getCell(key).numFmt = '#,##0.##';
  }
  return {
    bytes: (await workbook.xlsx.writeBuffer()) as ArrayBuffer,
    rows: rows.length,
  };
}
