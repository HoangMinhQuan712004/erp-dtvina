import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { companyToday } from '../../../accounting/company-today.js';
import { text } from '../../../accounting/records.js';
import { maintenanceDue } from '../../../assets/reports.js';
import { openRepairs } from '../machines/facts.js';
import { momentOf, startOf } from './calendar.js';

type Row = Record<string, unknown>;

/** From the opening of the workshop to its close. */
const A_DAY = 570;
const DAY = 86_400_000;

/** Hours a machine cannot work: a task of maintenance on its day, or a breakdown nobody has mended. */
export interface BoardBlock {
  readonly stationId: string;
  readonly kind: 'repair' | 'maintenance';
  readonly machine: string;
  readonly from: string;
  readonly to: string;
}

/** What stops these machines (`id` and `assetId` of each station) up to a day: the calendar draws it and "Tự xếp lịch" goes round it. */
export async function blocksOf(
  tx: DatabaseConnection,
  stations: readonly Row[],
  until: string,
): Promise<BoardBlock[]> {
  const at = new Map<string, string[]>();
  for (const row of stations) {
    const asset = text(row.assetId);
    if (asset) at.set(asset, [...(at.get(asset) ?? []), String(row.id)]);
  }
  if (!at.size) return [];
  const today = companyToday();
  const whole = (day: string) => ({
    from: momentOf(startOf(day)).toISOString(),
    to: momentOf(startOf(day) + A_DAY).toISOString(),
  });
  const within = Math.round(
    (Date.parse(`${until}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY,
  );
  const { rows } = await maintenanceDue(await tx.client<Knex>(), {
    withinDays: Math.max(within, 0),
    limit: 1000,
  });
  const blocks = rows.flatMap((row): BoardBlock[] => {
    const due = text(row.nextDueDate);
    if (!due) return [];
    // Not done on its day, it is still to be done: today at the earliest.
    const day = due < today ? today : due;
    return (at.get(text(row.asset) ?? '') ?? []).map((stationId) => ({
      stationId,
      kind: 'maintenance' as const,
      machine: text(row.assetName) ?? '',
      ...whole(day),
    }));
  });
  for (const { assetId, machine, since } of await openRepairs(tx))
    for (const stationId of at.get(assetId) ?? [])
      blocks.push({
        stationId,
        kind: 'repair',
        machine,
        from: since ?? whole(today).from,
        to: whole(today).to,
      });
  // One machine once a day, however many tasks fall on it.
  return [
    ...new Map(
      blocks.map((block) => [
        `${block.stationId}|${block.kind}|${block.from}`,
        block,
      ]),
    ).values(),
  ];
}
