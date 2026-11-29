import type { DatabaseConnection } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type {
  DocumentFieldDefinition,
  DocumentTypeDefinition,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import { companyToday } from './company-today.js';
import type { DocumentRuleContext, DocumentRules } from '../documents/rules.js';
import { PCV_TYPE } from './period.js';
import { validatePcv, type PeriodClosingService } from './period-closing.js';
import { readCompany } from './company.js';
import { dateText, text } from './records.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * The period closing voucher as a document type (period_closing_voucher.json; docs/design/accounting-fields/gd2-so-ky-chieu.md
 * 1.3): the fields a person fills, the status the job keeps, and the follow-ups that carry the work on after the step has committed.
 * What approving and cancelling do is {@link PeriodClosingService} (registered with `PostingService.useStepHandler`, because the
 * voucher posts by its own path, not the ten steps of a voucher with `accounting`).
 */
const T = 'accounting.periodClosingVoucher';
const field = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({ ...definition, title: `${T}.fields.${name}` });

export const periodClosingServiceToken: ServiceToken<PeriodClosingService> =
  createServiceToken<PeriodClosingService>('erp2.periodClosingService');

export function createPeriodClosingVoucherType() {
  const definition: DocumentTypeDefinition = {
    key: PCV_TYPE,
    collection: 'periodClosingVouchers',
    kind: 'document',
    title: `${T}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // ACC-PCV-.YYYY.-.#####, counted again each year by the end of the period.
    numbering: {
      pattern: 'KC-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'periodEndDate',
    },
    fields: {
      transactionDate: field('transactionDate', {
        type: 'date',
        filterable: true,
      }),
      fiscalYear: field('fiscalYear', {
        type: 'catalog',
        catalog: 'fiscalYear',
        required: true,
        filterable: true,
      }),
      closingAccountHead: field('closingAccountHead', {
        type: 'catalog',
        catalog: 'account',
        required: true,
        filterable: true,
        pickWhere: { rootType: ['liability', 'equity'], isGroup: false },
      }),
      // The Kho field: kept, never written until stock exists.
      stockValueDifference: field('stockValueDifference', {
        type: 'decimal',
        digits: [21, 9],
      }),
      remarks: field('remarks', { type: 'text', required: true }),
      gleProcessingStatus: field('gleProcessingStatus', {
        type: 'choice',
        options: ['inProgress', 'completed', 'failed'].map((value) => ({
          value,
          title: `${T}.options.gleProcessingStatus.${value}`,
        })),
        filterable: true,
      }),
      errorMessage: field('errorMessage', { type: 'text' }),
      periodEndDate: field('periodEndDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      periodStartDate: field('periodStartDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
    },
    process: {
      followUps: [
        {
          // The days of the period are computed and the entries written after the approval has committed, by whichever process
          // takes this: `run` claims a day at a time, so a second process only takes what is left.
          name: 'runClosing',
          on: 'approved',
          title: `${T}.followUps.runClosing`,
          retry: { attempts: 5, backoffMs: 5_000, factor: 2 },
          timeoutMs: 240_000,
          run: async (context) => {
            await context
              .resolve(periodClosingServiceToken)
              .run(String(context.record.id));
          },
        },
        {
          // A cancel of more than 5,000 entries is finished here instead of in the step.
          name: 'finishCancel',
          on: 'cancelled',
          title: `${T}.followUps.finishCancel`,
          retry: { attempts: 5, backoffMs: 5_000, factor: 2 },
          timeoutMs: 240_000,
          run: async (context) => {
            await context
              .resolve(periodClosingServiceToken)
              .finishCancel(String(context.record.id));
          },
        },
      ],
    },
  };
  return defineDocumentType(definition);
}

/** The system's own fields: a value a client sends for them is dropped (`gle_processing_status` and `error_message` are read only). */
const SYSTEM_FIELDS = [
  'gleProcessingStatus',
  'errorMessage',
  'stockValueDifference',
] as const;

export function periodClosingVoucherRules(deps: {
  readonly connection: () => DatabaseConnection;
  readonly holdsRole: (userId: string, role: string) => Promise<boolean>;
  readonly today?: () => string;
}): DocumentRules {
  const today = deps.today ?? (() => companyToday());
  const check = async (
    context: DocumentRuleContext,
    record: Readonly<Record<string, unknown>>,
    id: string | undefined,
  ): Promise<void> => {
    const bypassFrozen =
      (context.prepared as { bypassFrozen?: boolean } | undefined)
        ?.bypassFrozen === true;
    await validatePcv(
      context.tx,
      {
        ...(id ? { id } : {}),
        fiscalYear: text(record.fiscalYear) ?? '',
        closingAccountHead: text(record.closingAccountHead) ?? '',
        remarks: text(record.remarks),
        periodStartDate: dateText(record.periodStartDate) ?? '',
        periodEndDate: dateText(record.periodEndDate) ?? '',
      },
      { bypassFrozen },
    );
  };
  return {
    prepare: async (caller) => {
      const role = (await readCompany(deps.connection()))
        .roleAllowedForFrozenEntries;
      return {
        bypassFrozen: role ? await deps.holdsRole(caller.userId, role) : false,
      };
    },
    beforeCreate: async (context, values) => {
      for (const name of SYSTEM_FIELDS) delete values[name];
      values.transactionDate ??= today();
      await check(context, values, undefined);
    },
    beforeUpdate: async (context, { id, before, values }) => {
      for (const name of SYSTEM_FIELDS) delete values[name];
      await check(context, { ...before, ...values }, id);
    },
  };
}
