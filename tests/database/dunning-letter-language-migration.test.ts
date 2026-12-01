import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'dunning-letter-language-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const language = (code: string, id: string) => ({
  id,
  code,
  name: code,
  active: true,
  languageName: code,
  createdAt: new Date(),
  updatedAt: new Date(),
});
const letter = (id: string, held: string | null) => ({
  id,
  documentId: 'dlt-type',
  sort: 1,
  language: held,
  isDefaultLanguage: false,
});

// The language of a letter text was free text; it is the id of a Language record now (dunning_letter_text.json: Link to Language).
describeMigration('202612011300_dunning_letter_text_language', {
  sources,
  before: async ({ connection }) => {
    for (const row of [
      language('dlt-en', 'language-dlt-en'),
      language('dlt-en-US', 'language-dlt-en-us'),
    ])
      await connection.query.insertInto('languages').values(row).execute();
    for (const row of [
      letter('dlt-a', 'DLT-EN'),
      letter('dlt-b', 'dlt_en_us'),
      letter('dlt-c', 'klingon'),
      letter('dlt-d', null),
    ])
      await connection.query
        .insertInto('dunningLetterTexts')
        .values(row)
        .execute();
  },
  up: async ({ connection }) => {
    const rows = await connection.query
      .selectFrom('dunningLetterTexts')
      .select(['id', 'language'])
      .where('id', 'in', ['dlt-a', 'dlt-b', 'dlt-c', 'dlt-d'])
      .orderBy('id')
      .execute<{ id: string; language: string | null }>();
    // A code matches whatever its case or separator; a text that names no language is emptied.
    expect(rows).toEqual([
      { id: 'dlt-a', language: 'language-dlt-en' },
      { id: 'dlt-b', language: 'language-dlt-en-us' },
      { id: 'dlt-c', language: null },
      { id: 'dlt-d', language: null },
    ]);
  },
  down: async ({ connection }) => {
    const rows = await connection.query
      .selectFrom('dunningLetterTexts')
      .select(['id', 'language'])
      .where('id', 'in', ['dlt-a', 'dlt-b'])
      .orderBy('id')
      .execute<{ id: string; language: string | null }>();
    expect(rows).toEqual([
      { id: 'dlt-a', language: 'dlt-en' },
      { id: 'dlt-b', language: 'dlt-en-US' },
    ]);
  },
});
