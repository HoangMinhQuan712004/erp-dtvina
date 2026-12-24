import { lineWords } from '#components/short-form/view';

type Words = Parameters<typeof lineWords>[0];

export interface ReceivedRow {
  readonly qty: number;
  readonly received: number;
  readonly uom: string;
}

/**
 * What an order has received, said in quantities ("Đã nhận 300 trên 500, còn 200 kg") where every line is in one unit, as
 * the delivery note says it on the selling side; with several units, in lines.
 */
export function receivedWords(
  t: Words,
  number: (value: number) => string,
  uomName: (id: string) => string,
  rows: readonly ReceivedRow[],
): {
  readonly title: string;
  readonly rest: string | undefined;
  readonly percent: number;
} {
  const full = rows.filter((row) => row.received >= row.qty).length;
  const byLines = {
    done: full,
    total: rows.length,
    nothing: 'received' as const,
  };
  if (full === rows.length)
    return {
      title: lineWords(t, { ...byLines, percent: 100 }),
      rest: undefined,
      percent: 100,
    };
  const sum = (of: (row: ReceivedRow) => number): number =>
    rows.reduce((total, row) => total + of(row), 0);
  const received = sum((row) => row.received);
  const ordered = sum((row) => row.qty);
  const left = sum((row) => Math.max(row.qty - row.received, 0));
  if (new Set(rows.map((row) => row.uom)).size > 1 || ordered <= 0)
    return {
      title: lineWords(t, { ...byLines, percent: received > 0 ? 1 : 0 }),
      rest: t('shortForms.view.restItems', {
        amount: number(rows.length - full),
      }),
      // Units cannot be added together, so each line says its own share and the bar shows their average.
      percent: Math.min(
        99,
        Math.round(
          sum((row) =>
            row.qty > 0 ? Math.min(row.received / row.qty, 1) * 100 : 100,
          ) / rows.length,
        ),
      ),
    };
  return {
    title:
      received > 0
        ? t('shortForms.view.receivedOf', {
            done: number(received),
            total: number(ordered),
          })
        : t('shortForms.view.nothing.received'),
    rest: t('shortForms.view.rest', {
      amount: `${number(left)} ${uomName(rows[0]?.uom ?? '')}`.trim(),
    }),
    percent: Math.min(99, Math.round(((ordered - left) / ordered) * 100)),
  };
}
