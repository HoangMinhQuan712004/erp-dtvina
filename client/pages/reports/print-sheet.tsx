/** The sheet for paper: drawn beside the app, shown only when printing (report.css). */
import type { ReactElement } from 'react';
import { createPortal } from 'react-dom';

import type { Formats } from './model.js';
import { lineText, type Printed } from './output.js';
import type { TFunction } from './specs.js';
import { isFigure } from './words.js';

export function PrintSheet({
  sheet,
  title,
  subtitle,
  t,
  fmt,
}: {
  readonly sheet: Printed;
  readonly title: string;
  readonly subtitle: string;
  readonly t: TFunction;
  readonly fmt: Formats;
}): ReactElement {
  const grouped = sheet.columns.some((column) => column.group);
  const spans: { first: string; group: string; span: number }[] = [];
  for (const column of sheet.columns) {
    const last = spans.at(-1);
    if (last && column.group && last.group === column.group) last.span += 1;
    else spans.push({ first: column.id, group: column.group ?? '', span: 1 });
  }
  return createPortal(
    <div className='report-print'>
      <h1>{title}</h1>
      <p>{subtitle}</p>
      <table>
        <thead>
          {grouped ? (
            <tr>
              {spans.map((span) => (
                <th key={span.first} colSpan={span.span}>
                  {span.group}
                </th>
              ))}
            </tr>
          ) : null}
          <tr>
            {sheet.columns.map((column) => (
              <th key={column.id}>{t(column.title)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sheet.rows.map((row) => (
            <tr key={`${row.level}:${row.line.key}`} data-level={row.level}>
              {sheet.columns.map((column, at) => (
                <td key={column.id} data-end={isFigure(column) && !(at === 0 && row.level !== 'row') ? '' : undefined}>
                  {lineText(row, column, at, t, fmt)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>,
    document.body,
  );
}
