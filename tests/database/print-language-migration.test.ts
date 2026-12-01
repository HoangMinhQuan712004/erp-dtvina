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
    packageName: 'print-language-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const now = () => new Date();
const template = (id: string, seedKey: string | null) => ({
  id,
  targetKind: 'document',
  targetKey: 'salesInvoice',
  name: id,
  format: 'docx',
  active: true,
  isDefault: false,
  currentRevisionId: `${id}-2`,
  seedKey,
  createdAt: now(),
  updatedAt: now(),
});
const revision = (templateId: string, number: number, sha256: string) => ({
  id: `${templateId}-${number}`,
  templateId,
  revision: number,
  fileKey: `print/templates/${templateId}/${number}.docx`,
  fileName: 'file.docx',
  size: 10,
  sha256,
  createdAt: now(),
});

// Print language: two columns on printTemplates. A template the application issued gets the hash of its first revision (the file the
// application put there), so one whose file was changed since is told apart from one that was not; an uploaded template gets none.
describeMigration('202612011200_print_language', {
  sources,
  before: async ({ connection }) => {
    // The accountant uploaded a second revision of the issued template; the one they uploaded has no seed key.
    await connection.query.insertInto('printTemplates').values(template('lang-issued', 'lang.issued')).execute();
    await connection.query.insertInto('printTemplates').values(template('lang-own', null)).execute();
    for (const row of [
      revision('lang-issued', 1, 'a'.repeat(64)),
      revision('lang-issued', 2, 'b'.repeat(64)),
      revision('lang-own', 1, 'c'.repeat(64)),
      revision('lang-own', 2, 'd'.repeat(64)),
    ])
      await connection.query.insertInto('printTemplateRevisions').values(row).execute();
  },
  up: async ({ connection, expectCollection }) => {
    await expectCollection('printTemplates').toHaveField('defaultPrintLanguage', { nullable: true });
    await expectCollection('printTemplates').toHaveField('seedHash', { nullable: true });
    const rows = await connection.query
      .selectFrom('printTemplates')
      .select(['id', 'seedHash', 'defaultPrintLanguage'])
      .where('id', 'in', ['lang-issued', 'lang-own'])
      .orderBy('id')
      .execute<{ id: string; seedHash: string | null; defaultPrintLanguage: string | null }>();
    expect(rows).toEqual([
      { id: 'lang-issued', seedHash: 'a'.repeat(64), defaultPrintLanguage: null },
      { id: 'lang-own', seedHash: null, defaultPrintLanguage: null },
    ]);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('printTemplates').not.toHaveField('defaultPrintLanguage');
    await expectCollection('printTemplates').not.toHaveField('seedHash');
    await expectCollection('printTemplates').toHaveField('seedKey', { nullable: true });
  },
});
