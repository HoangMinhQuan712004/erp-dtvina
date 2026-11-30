import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { vi } from 'vitest';

vi.setConfig({ testTimeout: 300_000 });

const sources: readonly MigrationSource[] = [
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'todo-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// Assign To (docs/design/assign-to.md): the ToDo table of Frappe, one row for each person a record is given to.
describeMigration('202612010300_todos', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('todos').toExist();
    for (const field of [
      'status',
      'priority',
      'dueDate',
      'description',
      'referenceType',
      'referenceName',
      'allocatedTo',
      'assignedBy',
    ])
      await expectCollection('todos').toHaveField(field);
    await expectCollection('todos').toHaveIndex([
      'referenceType',
      'referenceName',
      'status',
    ]);
    await expectCollection('todos').toHaveIndex([
      'allocatedTo',
      'status',
      'dueDate',
    ]);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('todos').not.toExist();
  },
});

// F61: the people an auto repeat gives its documents to, and the flag that makes one document for each.
describeMigration('202612010400_auto_repeat_assignee', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('autoRepeatAssignees').toExist();
    await expectCollection('autoRepeatAssignees').toHaveField('user');
    await expectCollection('autoRepeatAssignees').toHaveIndex(['documentId']);
    await expectCollection('autoRepeats').toHaveField(
      'generateSeparateDocumentsForEachAssignee',
    );
  },
  down: async ({ expectCollection }) => {
    await expectCollection('autoRepeatAssignees').not.toExist();
    await expectCollection('autoRepeats').toExist();
    await expectCollection('autoRepeats').not.toHaveField(
      'generateSeparateDocumentsForEachAssignee',
    );
  },
});
