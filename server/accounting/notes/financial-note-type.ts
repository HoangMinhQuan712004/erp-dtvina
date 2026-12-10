import { choice, catalog, field, link } from '../../catalogs/types.js';
import type { DocumentType } from '../../documents/registry.js';
import { defineDocumentType } from '../../documents/registry.js';
import { DocumentError } from '../../documents/values.js';
import type {
  DocumentRuleContext,
  DocumentRules,
} from '../../documents/rules.js';
import { AccountingError } from '../errors.js';
import {
  accountingFramework,
  isStatementBasis,
  type AccountingFramework,
} from '../framework.js';
import { readCompanyRow, text } from '../records.js';
import { ACCOUNTING_SUBSYSTEM } from '../types.js';
import {
  interimNoteQuarter,
  NOTE_FORM_KEYS,
  noteFormOfBasis,
  noteFrameworkOf,
  type NoteFormKey,
} from './note-types.js';

/**
 * The Thuyết minh (B09) of one fiscal year as a record (docs/design/accounting-fields/bctc-bo-sung.md 2.3): a catalog `financialNote`, one for
 * each (fiscal year, form), whose name `B09-DNSN 2026` is made by the rule. What it holds (the typed parts and cells) is in
 * `financialNoteTexts` and `financialNoteCells`, written by the note service; the screen of the record draws the note from them and the
 * ledger. The catalog's own fields are set when it is made and never change: only the service moves `noteState` and `noteVersion`.
 */
export const FINANCIAL_NOTE_TYPE = 'financialNote';

const base = catalog(
  FINANCIAL_NOTE_TYPE,
  'financialNotes',
  ACCOUNTING_SUBSYSTEM,
  null,
  {
    fiscalYear: link('fiscalYear', { required: true }),
    noteForm: choice('noteForm', NOTE_FORM_KEYS),
    noteState: choice('noteState', ['draft', 'final'], { default: 'draft' }),
    finalizedAt: field('finalizedAt', { type: 'datetime' }),
    finalizedById: field('finalizedById', { type: 'string', ref: 'user' }),
    noteVersion: field('noteVersion', { type: 'integer', min: 1 }),
  },
);

/** The name is made by the rule, so the person who adds a note names only the year. */
const financialNote = {
  ...base,
  fields: {
    ...base.fields,
    name: field('name', { type: 'string', searchable: true, filterable: true }),
    noteForm: { ...base.fields.noteForm, required: false },
    noteState: { ...base.fields.noteState, required: false },
  },
};

export const FINANCIAL_NOTE_DECLARED: DocumentType =
  defineDocumentType(financialNote);

const SET_BY_SERVICE = [
  'noteState',
  'finalizedAt',
  'finalizedById',
  'noteVersion',
] as const;
const FIXED = ['fiscalYear', 'noteForm', 'name'] as const;

export function financialNoteRules(
  companyFramework: () => Promise<AccountingFramework>,
): DocumentRules {
  return {
    // The company's circular only: a Circular 99 company is not offered the forms of Circular 133, and the other way round.
    offeredOptions: async () => {
      const framework = await companyFramework();
      return {
        noteForm: NOTE_FORM_KEYS.filter(
          (key) => noteFrameworkOf(key) === framework,
        ),
      };
    },
    beforeCreate: async ({ tx }: DocumentRuleContext, values) => {
      for (const name of SET_BY_SERVICE) delete values[name];
      const year = await tx.query
        .selectFrom('fiscalYears')
        .select(['id', 'name', 'statementBasis'])
        .where(
          'id',
          '=',
          typeof values.fiscalYear === 'string' ? values.fiscalYear : '',
        )
        .executeTakeFirst<{
          id: string;
          name: string;
          statementBasis: string | null;
        }>();
      if (!year)
        throw new AccountingError(
          'ACCOUNTING_NOTE_FORM',
          'The fiscal year does not exist.',
          'fiscalYear',
        );
      const framework = accountingFramework(
        text((await readCompanyRow(tx)).chartOfAccounts),
      );
      const basis = isStatementBasis(year.statementBasis)
        ? year.statementBasis
        : 'goingConcern';
      // The person may ask for the selected notes of a quarter (B09a-DN, Circular 99, a going concern); else the note of the year.
      const quarter = interimNoteQuarter(values.noteForm);
      const wanted =
        quarter && framework === 'tt99' && basis === 'goingConcern'
          ? {
              key: values.noteForm as NoteFormKey,
              form: `B09a-DN Quý ${['I', 'II', 'III', 'IV'][quarter - 1]}`,
            }
          : noteFormOfBasis(framework, basis);
      if (
        values.noteForm !== undefined &&
        values.noteForm !== null &&
        values.noteForm !== wanted.key
      )
        throw new AccountingError(
          'ACCOUNTING_NOTE_FORM',
          'This form does not belong to the fiscal year.',
          'noteForm',
        );
      values.noteForm = wanted.key;
      const taken = await tx.query
        .selectFrom('financialNotes')
        .select(['id'])
        .where('fiscalYear', '=', year.id)
        .where('noteForm', '=', wanted.key)
        .executeTakeFirst();
      if (taken)
        throw new DocumentError(
          'NAME_TAKEN',
          `The ${wanted.form} of ${year.name} already exists.`,
          'fiscalYear',
        );
      values.name = `${wanted.form} ${year.name}`;
      values.noteState = 'draft';
      values.noteVersion = 1;
    },
    beforeUpdate: async (_context: DocumentRuleContext, { values }) => {
      for (const name of [...FIXED, ...SET_BY_SERVICE])
        if (name in values)
          throw new AccountingError(
            'ACCOUNTING_NOTE_LOCKED',
            `${name} cannot be changed.`,
            name,
          );
    },
  };
}
