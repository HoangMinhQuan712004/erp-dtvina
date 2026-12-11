import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-financial-notes-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

/**
 * docs/design/accounting-fields/bctc-bo-sung.md 2.3: one note for each (fiscal year, form), its typed parts and cells unique by key; `down`
 * takes the three tables away.
 */
describeMigration('202612101100_financial_notes', {
  sources,
  up: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    const now = new Date();
    const note = {
      id: 'note-1',
      name: 'B09-DNSN 2031',
      fiscal_year: 'year-1',
      note_form: 'b09dnsn',
      created_at: now,
      updated_at: now,
    };
    await knex('financial_notes').insert(note);
    const saved = (await knex('financial_notes')
      .where('id', 'note-1')
      .first()) as {
      note_state: string;
      note_version: number;
    };
    expect([saved.note_state, saved.note_version]).toEqual(['draft', 1]);
    // The same year and form again is refused, by the unique index (not by a rule).
    await expect(
      knex('financial_notes').insert({ ...note, id: 'note-2', name: 'other' }),
    ).rejects.toThrow();
    await knex('financial_note_texts').insert({
      id: 't1',
      note_id: 'note-1',
      part_key: 2,
      text: 'Công ty cổ phần',
      updated_at: now,
    });
    await expect(
      knex('financial_note_texts').insert({
        id: 't2',
        note_id: 'note-1',
        part_key: 2,
        text: 'again',
        updated_at: now,
      }),
    ).rejects.toThrow();
    await knex('financial_note_cells').insert({
      id: 'c1',
      note_id: 'note-1',
      row_key: '18',
      col: 0,
      amount: '1500000.5',
      updated_at: now,
    });
    await expect(
      knex('financial_note_cells').insert({
        id: 'c2',
        note_id: 'note-1',
        row_key: '18',
        col: 0,
        amount: '1',
        updated_at: now,
      }),
    ).rejects.toThrow();
  },
  down: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    for (const table of [
      'financial_notes',
      'financial_note_texts',
      'financial_note_cells',
    ])
      expect(await knex.schema.hasTable(table)).toBe(false);
  },
});
