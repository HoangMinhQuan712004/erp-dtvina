import ExcelJS from 'exceljs';
import type { Knex } from 'knex';

import { assetsByLocation, maintenanceDue } from './reports.js';

/**
 * The Excel file (and, through the converter, the PDF) of the two equipment reports (docs/design/tai-san-khong-ke-toan.md, 5): the
 * rows the screen shows for the same filters, every row up to {@link EXPORT_ROWS}, no amount. A date stays a date so a person can
 * sort it; the words of the heading follow the language of the person.
 */

export const EXPORT_ROWS = 50_000;
export type AssetReportKey = 'byLocation' | 'maintenanceDue';
export type Language = 'vi' | 'en' | 'zh';

type Row = Record<string, unknown>;

const WORDS: Record<Language, Record<string, string>> = {
  vi: {
    byLocation: 'Tài sản theo nơi đặt',
    maintenanceDue: 'Bảo trì đến hạn',
    number: 'Số thẻ',
    name: 'Tên tài sản',
    location: 'Nơi đặt',
    category: 'Nhóm tài sản',
    custodian: 'Người giữ',
    serial: 'Số sê-ri',
    maker: 'Hãng',
    inUseSince: 'Ngày đưa vào sử dụng',
    status: 'Trạng thái',
    inUse: 'Đang sử dụng',
    asset: 'Tài sản',
    task: 'Công việc',
    type: 'Loại',
    assignee: 'Người làm',
    periodicity: 'Chu kỳ',
    dueDate: 'Hạn kế tiếp',
    daysLeft: 'Còn (ngày)',
    lastDone: 'Lần làm gần nhất',
    overdue: 'Quá hạn',
    printed: 'Ngày xuất',
  },
  en: {
    byLocation: 'Assets by location',
    maintenanceDue: 'Maintenance due',
    number: 'Card no.',
    name: 'Asset name',
    location: 'Location',
    category: 'Asset category',
    custodian: 'Custodian',
    serial: 'Serial number',
    maker: 'Maker',
    inUseSince: 'In use since',
    status: 'Status',
    inUse: 'In use',
    asset: 'Asset',
    task: 'Task',
    type: 'Type',
    assignee: 'Assignee',
    periodicity: 'Periodicity',
    dueDate: 'Next due date',
    daysLeft: 'Days left',
    lastDone: 'Last done',
    overdue: 'Overdue',
    printed: 'Exported on',
  },
  zh: {
    byLocation: '按存放地点的资产',
    maintenanceDue: '到期维护',
    number: '卡号',
    name: '资产名称',
    location: '存放地点',
    category: '资产类别',
    custodian: '保管人',
    serial: '序列号',
    maker: '厂商',
    inUseSince: '投入使用日期',
    status: '状态',
    inUse: '使用中',
    asset: '资产',
    task: '任务',
    type: '类型',
    assignee: '负责人',
    periodicity: '周期',
    dueDate: '下次到期日',
    daysLeft: '剩余天数',
    lastDone: '上次完成',
    overdue: '已逾期',
    printed: '导出日期',
  },
};

/** The words of a report's title, for the name of its file. */
export const assetReportTitle = (
  report: AssetReportKey,
  language: Language,
): string => WORDS[language][report] ?? report;

const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';
const date = (value: unknown): Date | null => {
  const found = typeof value === 'string' ? value.slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/u.test(found)
    ? new Date(`${found}T00:00:00Z`)
    : null;
};

/** Every page of a report, up to the cap. */
async function allRows(
  read: (page: number) => Promise<{ rows: Row[]; total: number }>,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (let page = 1; rows.length < EXPORT_ROWS; page += 1) {
    const got = await read(page);
    rows.push(...got.rows);
    if (!got.rows.length || rows.length >= got.total) break;
  }
  return rows.slice(0, EXPORT_ROWS);
}

const num = (value: unknown): number | undefined =>
  value === undefined || value === '' ? undefined : Number(value);

export async function assetReportWorkbook(
  knex: Knex,
  report: AssetReportKey,
  filters: Record<string, string>,
  language: Language,
  /** A project whose cards have no category and no maker (`fullEntry` off) gets no empty column for them. */
  short = false,
): Promise<{ bytes: Buffer; name: string; rows: number }> {
  const w = WORDS[language];
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(w[report].slice(0, 31));
  const title = sheet.addRow([w[report]]);
  title.font = { bold: true, size: 14, name: 'Times New Roman' };
  sheet.addRow([
    `${w.printed}: ${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())}`,
  ]);
  sheet.addRow([]);
  let head: string[];
  let widths: number[];
  let formats: (string | undefined)[];
  let table: (string | number | Date | null)[][];
  if (report === 'byLocation') {
    const rows = await allRows((page) =>
      assetsByLocation(knex, {
        ...(filters.location ? { location: filters.location } : {}),
        ...(filters.assetCategory
          ? { assetCategory: filters.assetCategory }
          : {}),
        ...(filters.custodian ? { custodian: filters.custodian } : {}),
        ...(filters.assetStatus ? { assetStatus: filters.assetStatus } : {}),
        page,
        limit: 1000,
      }),
    );
    head = [
      w.number,
      w.name,
      w.location,
      w.category,
      w.custodian,
      w.serial,
      w.maker,
      w.inUseSince,
      w.status,
    ];
    widths = [16, 30, 22, 22, 20, 18, 18, 16, 16];
    formats = [
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      'dd/mm/yyyy',
      undefined,
    ];
    table = rows.map((row) => [
      text(row.number),
      text(row.assetName),
      text(row.locationName),
      text(row.assetCategoryName),
      text(row.custodianName),
      text(row.serialNumber),
      text(row.manufacturer),
      date(row.availableForUseDate),
      row.assetStatus === 'submitted' ? w.inUse : text(row.assetStatus),
    ]);
  } else {
    const rows = await allRows((page) =>
      maintenanceDue(knex, {
        ...(num(filters.withinDays) !== undefined
          ? { withinDays: num(filters.withinDays)! }
          : {}),
        ...(filters.onlyOverdue === 'true' ? { onlyOverdue: true } : {}),
        ...(filters.team ? { team: filters.team } : {}),
        ...(filters.assignee ? { assignee: filters.assignee } : {}),
        ...(filters.assetCategory
          ? { assetCategory: filters.assetCategory }
          : {}),
        page,
        limit: 1000,
      }),
    );
    head = [
      w.asset,
      w.task,
      w.type,
      w.assignee,
      w.periodicity,
      w.dueDate,
      w.daysLeft,
      w.lastDone,
      w.status,
    ];
    widths = [30, 30, 16, 20, 14, 16, 12, 16, 14];
    formats = [
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      'dd/mm/yyyy',
      '0',
      'dd/mm/yyyy',
      undefined,
    ];
    table = rows.map((row) => [
      [text(row.assetNumber), text(row.assetName)].filter(Boolean).join(' '),
      text(row.task),
      text(row.maintenanceType),
      text(row.assigneeName),
      text(row.periodicity),
      date(row.nextDueDate),
      typeof row.daysLeft === 'number' ? row.daysLeft : null,
      date(row.lastCompletionDate),
      row.overdue === true ? w.overdue : text(row.maintenanceStatus),
    ]);
  }
  if (short && report === 'byLocation') {
    const kept = <T>(values: T[]): T[] =>
      values.filter((_, index) => index !== 3 && index !== 6);
    head = kept(head);
    widths = kept(widths);
    formats = kept(formats);
    table = table.map(kept);
  }
  const header = sheet.addRow(head);
  header.font = { bold: true, name: 'Times New Roman' };
  header.alignment = {
    horizontal: 'center',
    vertical: 'middle',
    wrapText: true,
  };
  widths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
    const format = formats[index];
    if (format) sheet.getColumn(index + 1).numFmt = format;
  });
  for (const values of table) sheet.addRow(values);
  sheet.views = [{ state: 'frozen', ySplit: header.number }];
  sheet.pageSetup = {
    orientation: 'landscape',
    paperSize: 9,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
  };
  sheet.pageSetup.printTitlesRow = `${header.number}:${header.number}`;
  const buffer = await workbook.xlsx.writeBuffer();
  return {
    bytes: Buffer.from(buffer),
    name: `assets-${report}.xlsx`,
    rows: table.length,
  };
}
