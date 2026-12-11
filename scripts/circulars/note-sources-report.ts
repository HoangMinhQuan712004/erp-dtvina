/**
 * What `tt99-compare.mjs` needs to know about the Thuyết minh (B09) of Circular 133 (it runs under `tsx`, because the sources import each other
 * as TypeScript modules): the forms the application generated from the fixtures against the fixtures themselves, and the sources registry
 * against the forms. Prints a JSON list of findings `{ form, kind, key, circular?, erp2? }`.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { NOTE_FORMS } from '../../server/accounting/notes/note-forms.js';
import { NOTE_SOURCES } from '../../server/accounting/notes/note-service.js';
import { noteFrameworkOf } from '../../server/accounting/notes/note-types.js';

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);
const FILES = {
  b09dnn: 'b09-dnn.json',
  b09dnnklt: 'b09-dnnklt.json',
  b09dnsn: 'b09-dnsn.json',
  b09dn: 'b09-dn.json',
  b09dnklt: 'b09-dnklt.json',
  b09aq1: 'b09a-dn.json',
  b09aq2: 'b09a-dn.json',
  b09aq3: 'b09a-dn.json',
  b09aq4: 'b09a-dn.json',
} as const;
// Which circular's forms are asked for, as the compare script runs once for each (`CIRCULAR_PROFILE`).
const PROFILE = process.env.CIRCULAR_PROFILE === 'tt133' ? 'tt133' : 'tt99';

interface Finding {
  form: string;
  kind: string;
  key: string;
  circular?: string;
  erp2?: string;
}
const out: Finding[] = [];
for (const form of NOTE_FORMS) {
  if (noteFrameworkOf(form.key) !== PROFILE) continue;
  const fixture = JSON.parse(
    readFileSync(
      path.join(ROOT, 'tests/fixtures/circulars', PROFILE, FILES[form.key]),
      'utf8',
    ),
  ) as {
    rows: { type: string; name?: string | null; table?: string | null }[];
    tables: {
      id: string;
      columns: string[];
      columnGroups: { label: string; columns: unknown[] }[] | null;
    }[];
  };
  const label = form.form;
  // The form against the fixture: the same rows in the same order with the same words, the same tables and columns.
  if (fixture.rows.length !== form.rows.length)
    out.push({
      form: label,
      kind: 'số dòng của mẫu',
      key: 'rows',
      circular: String(fixture.rows.length),
      erp2: String(form.rows.length),
    });
  fixture.rows.forEach((row, index) => {
    const mine = form.rows[index];
    if (!mine) return;
    if (
      (row.name ?? '') !== (mine.name ?? '') ||
      row.type !== mine.type ||
      (row.table ?? null) !== mine.table
    )
      out.push({
        form: label,
        kind: 'dòng của mẫu khác thông tư',
        key: `order ${mine.order}`,
        circular: `${row.type} ${row.table ?? ''} ${row.name ?? ''}`,
        erp2: `${mine.type} ${mine.table ?? ''} ${mine.name ?? ''}`,
      });
  });
  for (const table of fixture.tables) {
    const mine = form.tables.find((item) => item.id === table.id);
    if (!mine || mine.columns.join('|') !== table.columns.join('|'))
      out.push({
        form: label,
        kind: 'bảng hoặc cột của mẫu khác thông tư',
        key: table.id,
        circular: table.columns.join(' | '),
        erp2: mine?.columns.join(' | ') ?? '(không có)',
      });
    const groups = (
      list: readonly { label: string; columns: readonly unknown[] }[] | null,
    ): string =>
      (list ?? [])
        .map((group) => `${group.label} (${group.columns.length})`)
        .join(' | ');
    if (mine && groups(mine.columnGroups) !== groups(table.columnGroups))
      out.push({
        form: label,
        kind: 'nhóm cột của mẫu khác thông tư',
        key: table.id,
        circular: groups(table.columnGroups),
        erp2: groups(mine.columnGroups),
      });
  }
  // The sources against the form: a line of a table has a source, a source names a line, a typed cell says why.
  const sources = NOTE_SOURCES[form.key] ?? {};
  const known = new Map(form.rows.map((row) => [row.order, row]));
  for (const row of form.rows)
    if (row.type === 'tableRow' && !sources[row.order])
      out.push({
        form: label,
        kind: 'dòng bảng chưa có nguồn số',
        key: `order ${row.order} (${row.table})`,
        circular: row.name ?? '',
      });
  for (const [orderText, source] of Object.entries(sources)) {
    const row = known.get(Number(orderText));
    if (!row || (row.type !== 'tableRow' && row.type !== 'tableTotal'))
      out.push({
        form: label,
        kind: 'nguồn số không trỏ vào dòng bảng',
        key: `order ${orderText}`,
      });
    for (const cell of source.cells)
      if (cell.kind === 'manual' && !cell.reason.trim())
        out.push({
          form: label,
          kind: 'ô nhập tay không có lý do',
          key: `order ${orderText}`,
        });
  }
}
process.stdout.write(JSON.stringify(out));
