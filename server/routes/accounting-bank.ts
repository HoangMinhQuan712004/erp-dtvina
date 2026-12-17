import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import {
  bankBalance,
  bankReconciliationStatement,
} from '../accounting/reports/bank-reconciliation.js';
import { closingBalance } from '../accounting/bank-balance.js';
import { listClearance } from '../accounting/bank-clearance.js';
import {
  olderUnreconciled,
  validateDateRange,
} from '../accounting/bank-reconcile.js';
import { bankServiceToken } from '../accounting/bank-service.js';
import {
  BANK_CLEARANCE_ACCESS,
  BANK_ROW_DOCUMENTS,
  BANK_TRANSACTION,
  BANK_VOUCHER_TYPES,
  SUGGESTION_KINDS,
} from '../accounting/bank-types.js';
import { REPORT_ACCESS } from '../accounting/reports/shared.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
  receiptCall,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';
import { actorOf, excelTranslate } from './excel.js';
import { driveManagerToken } from '@nocobase/app-server/drive';
import { receiveUpload } from '../shared/file-transfer.js';
import { bankStatementServiceToken } from '../accounting/bank-statement-service.js';
import { AMOUNT_FORMATS, COLUMN_TARGETS } from '../accounting/bank-types.js';

const tags = ['Accounting'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '409': apiErrorResponse(409),
};
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const id = z.string().min(1).max(64);
const money = z.number().finite();
const flag = z.enum(['true', 'false']).transform((value) => value === 'true');
const page = {
  limit: z.coerce.number().int().min(1).max(1000).default(200),
  offset: z.coerce.number().int().min(0).default(0),
};
const Id = z.object({ id }).strict();
const anyData = z.record(z.string(), z.unknown());
const listData = z.object({ rows: z.array(anyData), hasMore: z.boolean() });

const TransactionsQuery = z
  .object({
    bankAccount: id,
    fromDate: day.optional(),
    toDate: day.optional(),
    allTransactions: flag.optional(),
    ...page,
  })
  .strict();
const BalanceQuery = z.object({ bankAccount: id, tillDate: day }).strict();
const ClosingQuery = z.object({ bankAccount: id, date: day }).strict();
const ClosingBody = z
  .object({ bankAccount: id, date: day, balance: money })
  .strict();
const UpdateBody = z
  .object({
    referenceNumber: z.string().max(2000).nullable(),
    partyType: z.enum(['customer', 'supplier']).nullable().default(null),
    party: id.nullable().default(null),
  })
  .strict();
const SuggestionQuery = z
  .object({
    documentTypes: z
      .string()
      .default('paymentEntry,journalEntry,purchaseInvoice,bankTransaction')
      .transform((value) => value.split(',').filter(Boolean))
      .pipe(z.array(z.enum(SUGGESTION_KINDS)).max(SUGGESTION_KINDS.length)),
    fromDate: day.optional(),
    toDate: day.optional(),
    filterByReferenceDate: flag.optional(),
    fromReferenceDate: day.optional(),
    toReferenceDate: day.optional(),
  })
  .strict();
const Voucher = z
  .object({
    paymentDocument: z.enum(BANK_ROW_DOCUMENTS),
    paymentName: id,
    amount: money.optional(),
  })
  .strict();
const ReconcileBody = z
  .object({
    vouchers: z.array(Voucher).min(1).max(100),
    isNewVoucher: z.boolean().default(false),
  })
  .strict();
const EntryBody = z
  .object({ paymentDocument: z.enum(BANK_ROW_DOCUMENTS), paymentEntry: id })
  .strict();
const text = z.string().max(2000).nullable().optional();
const JournalBody = z
  .object({
    referenceNumber: text,
    referenceDate: day.nullable().optional(),
    postingDate: day.nullable().optional(),
    entryType: z.string().max(40).nullable().optional(),
    secondAccount: id,
    modeOfPayment: id.nullable().optional(),
    partyType: z.enum(['customer', 'supplier']).nullable().optional(),
    party: id.nullable().optional(),
    allowEdit: z.boolean().optional(),
  })
  .strict();
const PaymentBody = z
  .object({
    referenceNumber: text,
    referenceDate: day.nullable().optional(),
    partyType: z.enum(['customer', 'supplier']),
    party: id,
    postingDate: day.nullable().optional(),
    modeOfPayment: id.nullable().optional(),
    project: id.nullable().optional(),
    costCenter: id.nullable().optional(),
    companyBankAccount: id.nullable().optional(),
    allowEdit: z.boolean().optional(),
  })
  .strict();
const EntryRows = z
  .array(
    z
      .object({
        account: id,
        debit: money.optional(),
        credit: money.optional(),
        partyType: z.enum(['customer', 'supplier']).nullable().optional(),
        party: id.nullable().optional(),
        costCenter: id.nullable().optional(),
        userRemark: text,
      })
      .strict(),
  )
  .min(2)
  .max(100);
const BankEntryBody = z
  .object({
    chequeDate: day,
    postingDate: day,
    chequeNo: z.string().max(140),
    entries: EntryRows,
    userRemark: text,
    voucherType: z.enum(['bankEntry', 'creditCardEntry']).default('bankEntry'),
    dimensions: z.record(z.string(), z.string().nullable()).optional(),
  })
  .strict();
const PaymentEntryBody = z
  .object({
    values: z.record(z.string(), z.unknown()),
    references: z.array(z.record(z.string(), z.unknown())).max(100).optional(),
  })
  .strict();
const TransferBody = z
  .object({
    postingDate: day,
    referenceDate: day,
    referenceNo: z.string().max(140),
    paidFrom: id.nullable().optional(),
    paidTo: id.nullable().optional(),
    remarks: text,
    mirrorTransactionId: id.nullable().optional(),
    dimensions: z.record(z.string(), z.string().nullable()).optional(),
  })
  .strict();
const RuleVoucherBody = z
  .object({
    ruleId: id.nullable().optional(),
    counterpartAccount: id.nullable().optional(),
    allowEdit: z.boolean().optional(),
  })
  .strict();
const Ids = z.array(id).min(1).max(200);
const BulkEntryBody = z.object({ bankTransactions: Ids, account: id }).strict();
const BulkPaymentBody = z
  .object({
    bankTransactions: Ids,
    partyType: z.enum(['customer', 'supplier']),
    party: id,
    account: id,
    modeOfPayment: id.nullable().optional(),
  })
  .strict();
const BulkTransferBody = z
  .object({ bankTransactions: Ids, bankAccount: id })
  .strict();
const AutoBody = z
  .object({
    bankAccount: id,
    fromDate: day.optional(),
    toDate: day.optional(),
    filterByReferenceDate: z.boolean().optional(),
    fromReferenceDate: day.optional(),
    toReferenceDate: day.optional(),
    limit: z.number().int().min(1).max(1000).default(1000),
  })
  .strict();
const RunRulesBody = z.object({ force: z.boolean().default(false) }).strict();
const ClearanceQuery = z
  .object({
    account: id,
    fromDate: day,
    toDate: day,
    includeReconciledEntries: flag.optional(),
    ...page,
  })
  .strict();
const ClearanceBody = z
  .object({
    account: id,
    fromDate: day,
    toDate: day,
    includeReconciledEntries: z.boolean().default(false),
    rows: z
      .array(
        z
          .object({
            paymentDocument: z.enum(BANK_VOUCHER_TYPES),
            paymentEntry: id,
            clearanceDate: day.nullable(),
          })
          .strict(),
      )
      .min(1)
      .max(500),
  })
  .strict();
const VoucherClearanceBody = z
  .object({
    paymentDocument: z.enum(BANK_VOUCHER_TYPES),
    paymentEntry: id,
    clearanceDate: day.nullable(),
  })
  .strict();
const StatementQuery = z
  .object({
    account: id,
    reportDate: day,
    limit: z.coerce.number().int().min(1).max(1000).default(200),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();

/** Without the keys a body leaves unset (`exactOptionalPropertyTypes`). */
const clean = <T extends Record<string, unknown>>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as T;

/**
 * `/api/accounting/bank/*` (B15; docs/design/accounting-fields/gd2-ngan-hang.md 4, 5, 6, 8): the reconciliation tool, the clearance tool
 * and the Bank Reconciliation Statement. The bank transaction itself is an ordinary document type saved and approved through
 * `/api/documents/bankTransaction`; the statement file goes through the Excel import of that type. Mounting authenticates
 * nothing: each route installs `auth.required()` and asks for what the spec says (403 `ACTION_DENIED` otherwise): update on the
 * bank transaction to match, view on each voucher type to match with it, and create and approve on the voucher type for a voucher
 * the tool makes (the document service asks, with the caller's own rights); `accounting.bankClearance` clear for the clearance date.
 */
export const accountingBankRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const service = () => app.container.resolve(bankServiceToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    const authzOf = (context: Context) =>
      (context.var as unknown as { authz: AuthorizationContext }).authz;

    const may = async (
      context: Context,
      typeKey: string,
      action: 'view' | 'update' | 'create',
    ): Promise<void> => {
      const type = app.container.resolve(documentRegistryToken).get(typeKey);
      if (
        !type ||
        (await app.container
          .resolve(documentServiceToken)
          .roleScope(callerOf(context), type, action)) === false
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'accounting',
          message: `You may not ${action} ${typeKey}.`,
        });
    };
    const mayClear = async (context: Context): Promise<void> => {
      if (
        !(await authzOf(context).can({
          resource: { type: 'settings', id: BANK_CLEARANCE_ACCESS.id },
          action: 'clear',
        }))
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACCOUNTING_BANK_CLEARANCE_FORBIDDEN',
          domain: 'accounting',
          message: `Needs ${BANK_CLEARANCE_ACCESS.id} clear.`,
        });
    };
    const mayReport = async (context: Context): Promise<void> => {
      if (
        !(await authzOf(context).can({
          resource: { type: 'settings', id: REPORT_ACCESS.id },
          action: 'view',
        }))
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACCOUNTING_REPORTS_FORBIDDEN',
          domain: 'accounting',
          message: `Needs ${REPORT_ACCESS.id} view.`,
        });
    };
    /** The receipt of a write: the operation is named by what it does and to what. */
    const receiptOf = (
      context: Context,
      operation: string,
      input: unknown,
      authorize: () => Promise<void>,
    ) => {
      const caller = callerOf(context);
      const receipt = operationReceipt(context, app.appName, caller.userId);
      return {
        caller,
        receipt,
        call: receiptCall(receipt, { operation, input, authorize }),
      };
    };
    const guard = [auth.required(), authz.middleware()] as const;

    router.get(
      '/accounting/bank/transactions',
      ...guard,
      describeRoute({
        tags,
        summary: 'Approved bank transactions of a bank account',
        description:
          '`get_bank_transactions`: the approved transactions of the bank account between the dates; only those with something unallocated unless `allTransactions` is true. Paged by `limit` and `offset` (`hasMore`). 400 `ACCOUNTING_BANK_DATE_RANGE` when `fromDate` is after `toDate`. Needs view on the bank transaction type.',
        operationId: 'listBankTransactions',
        responses: { '200': dataResponse(listData), ...errors },
      }),
      apiValidator('query', TransactionsQuery),
      async (context) => {
        await may(context, BANK_TRANSACTION, 'view');
        const query = context.req.valid('query');
        const data = await translate(() => service().list(clean(query)));
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/bank/balance',
      ...guard,
      describeRoute({
        tags,
        summary: 'The balance the bank statement should show',
        description:
          "`get_account_balance` and `get_account_opening_balance`: `balance` is the ledger balance on `tillDate` less the debits not cleared plus the credits not cleared (the Bank Reconciliation Statement's calculated balance), `ledgerBalance` is the ledger's own, `closing` the last closing balance the statements stated on or before the date. Needs view on the bank transaction type.",
        operationId: 'getBankBalance',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', BalanceQuery),
      async (context) => {
        await may(context, BANK_TRANSACTION, 'view');
        const query = context.req.valid('query');
        const data = await translate(async () => ({
          ...(await bankBalance(database(), query.bankAccount, query.tillDate)),
          closing: await closingBalance(
            database(),
            query.bankAccount,
            query.tillDate,
          ),
        }));
        return context.json({ data });
      },
    );

    router.put(
      '/accounting/bank/closing-balance',
      ...guard,
      describeRoute({
        tags,
        summary: 'Set the closing balance of a bank account on a day',
        description:
          "`set_closing_balance_as_per_statement`: a balance already there for the day is changed, else one is made. 400 `ACCOUNTING_BANK_BALANCE_NOT_COMPANY` for a bank account that is not the company's. Needs update on the bank account type." +
          RECEIPT_NOTE,
        operationId: 'setBankClosingBalance',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', ClosingBody),
      async (context) => {
        await may(context, 'bankAccount', 'update');
        const body = context.req.valid('json');
        const { caller, receipt, call } = receiptOf(
          context,
          `accounting.bank.closingBalance:${body.bankAccount}:${body.date}`,
          body,
          () => may(context, 'bankAccount', 'update'),
        );
        const data = await translate(() =>
          service().setClosingBalance(
            body.bankAccount,
            body.date,
            body.balance,
            caller.userId,
            call,
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/bank/closing-balance',
      ...guard,
      describeRoute({
        tags,
        summary: 'The closing balance a statement last stated',
        description:
          '`get_closing_balance_as_per_statement`: the latest balance on or before the date, or 0 with no date. Needs view on the bank account type.',
        operationId: 'getBankClosingBalance',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', ClosingQuery),
      async (context) => {
        await may(context, 'bankAccount', 'view');
        const query = context.req.valid('query');
        const data = await translate(() =>
          closingBalance(database(), query.bankAccount, query.date),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/bank/older-unreconciled',
      ...guard,
      describeRoute({
        tags,
        summary: 'Older transactions that are not reconciled',
        description:
          '`get_older_unreconciled_transactions`: how many approved transactions of the bank account before `fromDate` still have something unallocated, and the oldest date. Needs view on the bank transaction type.',
        operationId: 'getOlderUnreconciledBankTransactions',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator(
        'query',
        z.object({ bankAccount: id, fromDate: day }).strict(),
      ),
      async (context) => {
        await may(context, BANK_TRANSACTION, 'view');
        const query = context.req.valid('query');
        const data = await translate(() =>
          olderUnreconciled(database(), query.bankAccount, query.fromDate),
        );
        return context.json({ data });
      },
    );

    router.patch(
      '/accounting/bank/transactions/:id',
      ...guard,
      describeRoute({
        tags,
        summary:
          'Change the reference and party of an approved bank transaction',
        description:
          '`update_bank_transaction`: the reference number and the party (type and party go together: 400 `ACCOUNTING_BANK_PARTY_REQUIRED`). Needs update on the bank transaction type.' +
          RECEIPT_NOTE,
        operationId: 'updateBankTransaction',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      apiValidator('json', UpdateBody),
      async (context) => {
        await may(context, BANK_TRANSACTION, 'update');
        const { id: target } = context.req.valid('param');
        const body = context.req.valid('json');
        const { receipt, call } = receiptOf(
          context,
          `accounting.bank.update:${target}`,
          body,
          () => may(context, BANK_TRANSACTION, 'update'),
        );
        const data = await translate(() =>
          service().updateTransaction(target, body, call),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/bank/transactions/:id/suggestions',
      ...guard,
      describeRoute({
        tags,
        summary: 'Vouchers that could be matched with a bank transaction',
        description:
          "`get_linked_payments`: for the types asked (`paymentEntry`, `journalEntry`, `purchaseInvoice`, `bankTransaction`; add `exactMatch` to ask for an equal amount) the vouchers on the bank's ledger account that no clearance date holds, best first. `rank` is 1 plus a point for the same reference, the same amount and the same party; `paidAmount` is what is left after other transactions took theirs. Only the types the caller may view are searched. 400 `ACCOUNTING_BANK_DATE_RANGE`. Needs view on the bank transaction type.",
        operationId: 'getBankTransactionSuggestions',
        responses: {
          '200': dataResponse(z.object({ rows: z.array(anyData) })),
          ...errors,
        },
      }),
      apiValidator('param', Id),
      apiValidator('query', SuggestionQuery),
      async (context) => {
        await may(context, BANK_TRANSACTION, 'view');
        const { id: target } = context.req.valid('param');
        const query = context.req.valid('query');
        const allowed: string[] = [];
        for (const kind of query.documentTypes) {
          if (kind === 'exactMatch') {
            allowed.push(kind);
            continue;
          }
          try {
            await may(context, kind, 'view');
            allowed.push(kind);
          } catch {
            // A type the caller may not view gives no suggestions (ERPNext drops the vouchers the user may not read).
          }
        }
        const rows = await translate(() =>
          service().suggestions(
            target,
            clean({ ...query, documentTypes: allowed }),
          ),
        );
        return context.json({ data: { rows } });
      },
    );

    router.get(
      '/accounting/bank/transactions/:id/transfer-candidates',
      ...guard,
      describeRoute({
        tags,
        summary: 'The other side of a transfer between two bank accounts',
        description:
          '`search_for_transfer_transaction`: the one approved, unreconciled transaction on another bank account with the same amount the other way within `transferMatchDays` days; `null` when there is none or more than one. Needs view on the bank transaction type.',
        operationId: 'getBankTransferCandidate',
        responses: { '200': dataResponse(anyData.nullable()), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        await may(context, BANK_TRANSACTION, 'view');
        const data = await translate(() =>
          service().transferCandidate(context.req.valid('param').id),
        );
        return context.json({ data });
      },
    );

    router.post(
      '/accounting/bank/transactions/:id/reconcile',
      ...guard,
      describeRoute({
        tags,
        summary: 'Match a bank transaction with vouchers',
        description:
          "`reconcile_vouchers`: each voucher becomes a row with what it can give (`allocate_payment_entries`) up to what the transaction has unallocated, in order, and a voucher whose whole bank amount is taken up gets its clearance date (the later of the transaction dates). A voucher not approved is 400 `ACCOUNTING_BANK_VOUCHER_NOT_APPROVED`; one already a row `ACCOUNTING_BANK_DUPLICATE_VOUCHER`; a transaction with nothing unallocated `ACCOUNTING_BANK_FULLY_RECONCILED`; a voucher that does not touch the bank's ledger account `ACCOUNTING_BANK_NOT_AFFECTING`; one over-allocated `ACCOUNTING_BANK_OVER_ALLOCATED`. The answer is the transaction with its rows. Needs update on the bank transaction type and view on each voucher type." +
          RECEIPT_NOTE,
        operationId: 'reconcileBankTransaction',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      apiValidator('json', ReconcileBody),
      async (context) => {
        const { id: target } = context.req.valid('param');
        const body = context.req.valid('json');
        const check = async () => {
          await may(context, BANK_TRANSACTION, 'update');
          for (const type of new Set(
            body.vouchers.map((item) => item.paymentDocument),
          ))
            await may(context, type, 'view');
        };
        await check();
        const { receipt, call } = receiptOf(
          context,
          `accounting.bank.reconcile:${target}`,
          body,
          check,
        );
        const data = await translate(() =>
          service().reconcile(target, body.vouchers, body.isNewVoucher, call),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.post(
      '/accounting/bank/transactions/:id/unreconcile',
      ...guard,
      describeRoute({
        tags,
        summary: 'Take all matches away from a bank transaction',
        description:
          "`unreconcile_transaction`: every row is removed, the vouchers lose their clearance date, and the vouchers the tool made for it (`voucherCreated`) are cancelled with the caller's rights. Needs update on the bank transaction type." +
          RECEIPT_NOTE,
        operationId: 'unreconcileBankTransaction',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        await may(context, BANK_TRANSACTION, 'update');
        const { id: target } = context.req.valid('param');
        const { caller, receipt, call } = receiptOf(
          context,
          `accounting.bank.unreconcile:${target}`,
          {},
          () => may(context, BANK_TRANSACTION, 'update'),
        );
        const data = await translate(() =>
          service().unreconcile(caller, target, call),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.post(
      '/accounting/bank/transactions/:id/unreconcile-entry',
      ...guard,
      describeRoute({
        tags,
        summary: 'Take one voucher away from a bank transaction',
        description:
          '`unreconcile_transaction_entry`: a voucher the tool made is cancelled; one that was only matched is removed from the transaction. 400 `ACCOUNTING_BANK_ENTRY_NOT_FOUND` when the transaction does not hold it. Needs update on the bank transaction type.' +
          RECEIPT_NOTE,
        operationId: 'unreconcileBankTransactionEntry',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      apiValidator('json', EntryBody),
      async (context) => {
        await may(context, BANK_TRANSACTION, 'update');
        const { id: target } = context.req.valid('param');
        const body = context.req.valid('json');
        const { caller, receipt, call } = receiptOf(
          context,
          `accounting.bank.unreconcileEntry:${target}`,
          body,
          () => may(context, BANK_TRANSACTION, 'update'),
        );
        const data = await translate(() =>
          service().unreconcileEntry(
            caller,
            target,
            body.paymentDocument,
            body.paymentEntry,
            call,
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    /** One voucher made from a transaction: the caller needs update on the transaction and create on the voucher type. */
    const voucherRoute = <S extends z.ZodType>(
      path: string,
      voucherType: string,
      operationId: string,
      summary: string,
      description: string,
      schema: S,
      run: (
        caller: ReturnType<typeof callerOf>,
        target: string,
        body: z.infer<S>,
        call: ReturnType<typeof receiptOf>['call'],
      ) => Promise<unknown>,
    ) =>
      router.post(
        path,
        ...guard,
        describeRoute({
          tags,
          summary,
          description: `${description} The voucher is saved and approved with the caller's own rights, then matched (\`voucherCreated\`); a match that fails cancels it. \`allowEdit\` (where offered) only answers the values and rows, saves nothing. Needs update on the bank transaction type and create on the ${voucherType} type.${RECEIPT_NOTE}`,
          operationId,
          responses: { '200': dataResponse(anyData), ...errors },
        }),
        apiValidator('param', Id),
        apiValidator('json', schema),
        async (context) => {
          const target = context.req.valid('param').id;
          const body = context.req.valid('json' as never) as z.infer<S>;
          const check = async () => {
            await may(context, BANK_TRANSACTION, 'update');
            await may(context, voucherType, 'create');
          };
          await check();
          const { caller, receipt, call } = receiptOf(
            context,
            `accounting.bank.${operationId}:${target}`,
            body,
            check,
          );
          const data = await translate(() => run(caller, target, body, call));
          markReplayed(context, receipt);
          return context.json({ data });
        },
      );

    voucherRoute(
      '/accounting/bank/transactions/:id/journal',
      'journalEntry',
      'createBankJournal',
      'Make a journal entry from a bank transaction',
      "`create_journal_entry_bts`: two lines, the other account and the bank's; money in debits the bank, money out credits it; a receivable or payable account needs a party (400 `ACCOUNTING_BANK_PARTY_REQUIRED`).",
      JournalBody,
      (caller, target, body, call) =>
        service().createJournal(caller, target, clean(body), call),
    );
    voucherRoute(
      '/accounting/bank/transactions/:id/payment',
      'paymentEntry',
      'createBankPayment',
      'Make a receipt or payment from a bank transaction',
      '`create_payment_entry_bts`: a receipt (money in) or payment of what is still unallocated, for the party, naming no invoice.',
      PaymentBody,
      (caller, target, body, call) =>
        service().createPayment(caller, target, clean(body), call),
    );
    voucherRoute(
      '/accounting/bank/transactions/:id/bank-entry',
      'journalEntry',
      'createBankEntry',
      'Make a bank entry from rows',
      "`create_bank_entry_and_reconcile`: a bank entry or credit card entry of the rows given; a row on a profit and loss account with no cost centre takes the company's.",
      BankEntryBody,
      (caller, target, body, call) =>
        service().createBankEntry(caller, target, clean(body), call),
    );
    voucherRoute(
      '/accounting/bank/transactions/:id/payment-entry',
      'paymentEntry',
      'createBankPaymentEntry',
      'Save, approve and match a payment entry the screen built',
      "`create_payment_entry_and_reconcile`: `values` are the payment entry's fields, `references` its reference rows.",
      PaymentEntryBody,
      (caller, target, body, call) =>
        service().createPaymentEntry(caller, target, clean(body), call),
    );
    voucherRoute(
      '/accounting/bank/transactions/:id/transfer',
      'paymentEntry',
      'createBankTransfer',
      'Make an internal transfer from a bank transaction',
      '`create_internal_transfer`: an Internal Transfer payment entry of what is unallocated; `paidTo` (money out) or `paidFrom` (money in) is the account on the other side; `mirrorTransactionId` matches the transaction on the other bank account to the same voucher.',
      TransferBody,
      (caller, target, body, call) =>
        service().createTransfer(caller, target, clean(body), call),
    );
    voucherRoute(
      '/accounting/bank/transactions/:id/rule-voucher',
      'journalEntry',
      'createBankVoucherByRule',
      'Make the voucher a rule describes',
      'The "make by rule" button (the rule is `ruleId`, else the one the transaction matched): a bank entry (one account or several, the formulas worked out for the transaction amount), a payment entry or a transfer, as the rule says. 400 `ACCOUNTING_BANK_RULE_UNBALANCED` when the rows do not balance.',
      RuleVoucherBody,
      (caller, target, body, call) =>
        service().createFromRule(
          caller,
          target,
          body.ruleId ?? null,
          clean(body),
          call,
        ),
    );

    const bulkRoute = <S extends z.ZodType>(
      path: string,
      voucherType: string,
      operationId: string,
      summary: string,
      description: string,
      schema: S,
      run: (
        caller: ReturnType<typeof callerOf>,
        body: z.infer<S>,
        call: ReturnType<typeof receiptOf>['call'],
      ) => Promise<unknown>,
    ) =>
      router.post(
        path,
        ...guard,
        describeRoute({
          tags,
          summary,
          description: `${description} Each transaction is its own transaction, in order: the ones done stay if a later one fails (the error names \`processed\` and \`failedTransaction\`). Needs update on the bank transaction type and create on the ${voucherType} type.${RECEIPT_NOTE}`,
          operationId,
          responses: {
            '200': dataResponse(z.object({ rows: z.array(anyData) })),
            ...errors,
          },
        }),
        apiValidator('json', schema),
        async (context) => {
          const body = context.req.valid('json' as never) as z.infer<S>;
          const check = async () => {
            await may(context, BANK_TRANSACTION, 'update');
            await may(context, voucherType, 'create');
          };
          await check();
          const { caller, receipt, call } = receiptOf(
            context,
            `accounting.bank.${operationId}`,
            body,
            check,
          );
          const rows = await translate(() => run(caller, body, call));
          markReplayed(context, receipt);
          return context.json({ data: { rows } });
        },
      );

    bulkRoute(
      '/accounting/bank/transactions/bulk-bank-entry',
      'journalEntry',
      'bulkBankEntries',
      'Make a bank entry for each of several bank transactions',
      "`create_bulk_bank_entry_and_reconcile`: two rows each, the bank's and the account given the other way, of what is unallocated; a credit card account makes a credit card entry.",
      BulkEntryBody,
      (caller, body, call) =>
        service().bulkBankEntry(
          caller,
          body.bankTransactions,
          body.account,
          call,
        ),
    );
    bulkRoute(
      '/accounting/bank/transactions/bulk-payment',
      'paymentEntry',
      'bulkBankPayments',
      'Make a receipt or payment for each of several bank transactions',
      '`create_bulk_payment_entry_and_reconcile`: a payment (money out) or receipt (money in) for the same party and account.',
      BulkPaymentBody,
      (caller, body, call) =>
        service().bulkPayment(
          caller,
          body.bankTransactions,
          clean({ ...body }),
          call,
        ),
    );
    bulkRoute(
      '/accounting/bank/transactions/bulk-transfer',
      'paymentEntry',
      'bulkBankTransfers',
      'Make an internal transfer for each of several bank transactions',
      '`create_bulk_internal_transfer`: the transactions of one bank account, each with its own transfer to the bank account given (its ledger account is `bankAccount`).',
      BulkTransferBody,
      (caller, body, call) =>
        service().bulkTransfer(
          caller,
          body.bankTransactions,
          body.bankAccount,
          call,
        ),
    );

    router.post(
      '/accounting/bank/auto-reconcile',
      ...guard,
      describeRoute({
        tags,
        summary:
          "Match the transactions of a bank account whose reference equals a voucher's",
        description:
          '`auto_reconcile_vouchers`: each approved transaction of the account with something unallocated takes the payment and journal entries whose reference is the same as its own, as many as it can allocate. Vouchers the caller may not update are left out. At most `limit` transactions a call (`hasMore`). Needs update on the bank transaction type.' +
          RECEIPT_NOTE,
        operationId: 'autoReconcileBankTransactions',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', AutoBody),
      async (context) => {
        await may(context, BANK_TRANSACTION, 'update');
        const body = context.req.valid('json');
        validateDateRange(body);
        const { receipt, call } = receiptOf(
          context,
          `accounting.bank.autoReconcile:${body.bankAccount}`,
          body,
          () => may(context, BANK_TRANSACTION, 'update'),
        );
        const { bankAccount, ...rest } = body;
        const data = await translate(() =>
          service().autoReconcile(
            bankAccount,
            {
              ...clean(rest),
              mayWrite: async (type: string) => {
                try {
                  await may(context, type, 'update');
                  return true;
                } catch {
                  return false;
                }
              },
            },
            call,
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.post(
      '/accounting/bank/rules/run',
      ...guard,
      describeRoute({
        tags,
        summary: 'Run the bank transaction rules',
        description:
          '`run_rule_evaluation`: marks each approved, unreconciled transaction with the first rule (by priority) that matches it; with `force` the ones already marked are marked again. Answers how many it looked at and how many matched. Running twice gives the same marks. Needs view on the bank transaction type and update on the bank transaction rule type.' +
          RECEIPT_NOTE,
        operationId: 'runBankTransactionRules',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', RunRulesBody),
      async (context) => {
        await may(context, BANK_TRANSACTION, 'view');
        await may(context, 'bankTransactionRule', 'update');
        const body = context.req.valid('json');
        const { receipt } = receiptOf(
          context,
          'accounting.bank.runRules',
          body,
          async () => undefined,
        );
        const data = await translate(() => service().runRules(body.force));
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/bank/clearance',
      ...guard,
      describeRoute({
        tags,
        summary:
          'Vouchers of a bank ledger account that wait for a clearance date',
        description:
          '`get_payment_entries` of the Bank Clearance tool: journal entries, payment entries and paid purchase invoices of the account posted between the dates, without a clearance date unless `includeReconciledEntries`. `amount` is debit less credit. Paged. Needs `accounting.bankClearance` clear.',
        operationId: 'listBankClearance',
        responses: { '200': dataResponse(listData), ...errors },
      }),
      apiValidator('query', ClearanceQuery),
      async (context) => {
        await mayClear(context);
        const query = context.req.valid('query');
        const data = await translate(() =>
          listClearance(database(), clean(query)),
        );
        return context.json({ data });
      },
    );

    router.put(
      '/accounting/bank/clearance',
      ...guard,
      describeRoute({
        tags,
        summary: 'Set the clearance dates of vouchers',
        description:
          '`update_clearance_date` of the Bank Clearance tool: each row must be one the filters list (400 `ACCOUNTING_BANK_CLEARANCE_NOT_BANK`); the voucher must be approved, the date not before its posting date (`ACCOUNTING_BANK_CLEARANCE_BEFORE_POSTING`) or cheque date (`ACCOUNTING_BANK_CLEARANCE_DATES`), and a voucher a bank transaction holds is unreconciled first (`ACCOUNTING_BANK_CLEARANCE_RECONCILED`). Answers the vouchers that changed. Needs `accounting.bankClearance` clear.' +
          RECEIPT_NOTE,
        operationId: 'updateBankClearanceDates',
        responses: {
          '200': dataResponse(z.object({ rows: z.array(anyData) })),
          ...errors,
        },
      }),
      apiValidator('json', ClearanceBody),
      async (context) => {
        await mayClear(context);
        const { rows, ...query } = context.req.valid('json');
        const { receipt, call } = receiptOf(
          context,
          'accounting.bank.clearance',
          { rows, ...query },
          () => mayClear(context),
        );
        const done = await translate(() =>
          service().updateClearance(query, rows, call),
        );
        markReplayed(context, receipt);
        return context.json({ data: { rows: done } });
      },
    );

    router.put(
      '/accounting/bank/clearance/voucher',
      ...guard,
      describeRoute({
        tags,
        summary: 'Set or clear the clearance date of one voucher',
        description:
          '`update_clearance_date` and `clear_clearing_date` of the reconciliation tool: one voucher, a date or `null`. The same checks as the list. Needs `accounting.bankClearance` clear.' +
          RECEIPT_NOTE,
        operationId: 'setVoucherClearanceDate',
        responses: { '200': dataResponse(anyData.nullable()), ...errors },
      }),
      apiValidator('json', VoucherClearanceBody),
      async (context) => {
        await mayClear(context);
        const body = context.req.valid('json');
        const { receipt, call } = receiptOf(
          context,
          `accounting.bank.clearanceVoucher:${body.paymentDocument}:${body.paymentEntry}`,
          body,
          () => mayClear(context),
        );
        const data = await translate(() =>
          service().setClearance(
            body.paymentDocument,
            body.paymentEntry,
            body.clearanceDate,
            call,
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/bank/reports/bankReconciliationStatement',
      ...guard,
      describeRoute({
        tags,
        summary: 'Bank Reconciliation Statement',
        description:
          "The report of ERPNext for the bank account `account` (its currency only; `foreign` says it is not the company's) or a bank ledger account: the vouchers up to `reportDate` that have no clearance date or one after it (`rows`, paged, with `hasMore`), `balanceAsPerSystem` (the ledger's balance on the date), `totalDebit` and `totalCredit` of all those vouchers, `amountsNotReflectedInSystem` (cleared by the date, posted after it) and `calculatedBankBalance` = ledger balance - debits + credits + amounts not reflected. Needs `accounting.reports` view.",
        operationId: 'getBankReconciliationStatement',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', StatementQuery),
      async (context) => {
        await mayReport(context);
        const query = context.req.valid('query');
        const data = await translate(() =>
          bankReconciliationStatement(database(), query),
        );
        return context.json({ data });
      },
    );

    // -------------------------------------------------------------------------------------------------------------------
    // The statement import (bank_statement_import_log.py). The rows go through the Excel import of the bank transaction.

    const statements = () => app.container.resolve(bankStatementServiceToken);
    const StatementFields = z
      .object({
        bankAccount: id,
        password: z.string().max(140).optional(),
        headerIndex: z.coerce.number().int().min(-1).max(100_000).optional(),
        mapping: z
          .string()
          .transform((value, ctx) => {
            try {
              return JSON.parse(value) as unknown;
            } catch {
              ctx.addIssue({ code: 'custom', message: 'Not JSON.' });
              return z.NEVER;
            }
          })
          .pipe(
            z
              .array(
                z
                  .object({
                    index: z.number().int().min(0).max(1000),
                    mapsTo: z.enum(COLUMN_TARGETS),
                  })
                  .strict(),
              )
              .max(200),
          )
          .optional(),
        dateFormat: z.string().max(40).optional(),
        amountFormat: z.enum(AMOUNT_FORMATS).optional(),
        locale: z.enum(['vi-VN', 'en-US', 'zh-CN']).optional(),
      })
      .strict();

    router.post(
      '/accounting/bank/statements',
      ...guard,
      describeRoute({
        tags,
        summary: 'Upload a bank statement and preview its import',
        description:
          "multipart/form-data: `file` (.xlsx, .csv or MT940), `bankAccount` (a company bank account), and optionally `headerIndex` (0-based, -1 for none), `mapping` (JSON list of `{index, mapsTo}`), `dateFormat` (strptime form such as `%d/%m/%Y`), `amountFormat`, `password`, `locale`. Without choices the header row, the columns, the date format and the amount format are detected as ERPNext does (the bank's saved column mapping first). Lines whose date or amount cannot be read are listed in `skipped` and left out; lines the account already holds are imported all the same and shown as `conflicts`, as ERPNext does. The rest is previewed through the Excel import of the bank transaction (`task`, status `previewed`; row N of its preview is row N - `rowOffset` of the file): confirm with `POST /api/accounting/bank/statements/:taskId/confirm`, read the rows at `GET /api/excel/imports/:taskId/preview`, undo with `POST /api/excel/imports/:taskId/undo`. 400 `ACCOUNTING_BANK_STATEMENT_MAPPING` without a date or an amount column, `..._EMPTY`, `..._FORMAT`, `..._PASSWORD`. Needs create on the bank transaction type and `import` on it." +
          RECEIPT_NOTE,
        operationId: 'previewBankStatement',
        responses: { '201': dataResponse(anyData), ...errors },
      }),
      async (context) => {
        await may(context, BANK_TRANSACTION, 'create');
        const actor = actorOf(context);
        const receipt = operationReceipt(context, app.appName, actor.userId);
        const limit = app.container.has(driveManagerToken)
          ? app.container.resolve(driveManagerToken).getUploadLimit()
              .maxFileSizeMb
          : 20;
        const tooLarge = () =>
          new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'FILE_TOO_LARGE',
            domain: 'excel',
            httpStatus: 413,
            message: `The file is larger than ${limit} MB.`,
            metadata: { maxMb: String(limit) },
          });
        const upload = await receiveUpload(context, {
          maxFileBytes: limit * 1024 * 1024,
          maxFields: 12,
          maxFieldBytes: 256 * 1024,
          tooLarge,
          bodyTooLarge: tooLarge,
        });
        try {
          if (!upload.file)
            throw new ApiError({
              status: 'INVALID_ARGUMENT',
              reason: 'FILE_MISSING',
              domain: 'excel',
              message:
                'Send the statement as the `file` field of a multipart form.',
              fieldViolations: [{ field: 'file', description: 'Required.' }],
            });
          const parsed = StatementFields.safeParse(upload.fields);
          if (!parsed.success)
            throw new ApiError({
              status: 'INVALID_ARGUMENT',
              reason: 'VALIDATION_FAILED',
              domain: 'accounting',
              message: 'The statement fields are not valid.',
              fieldViolations: parsed.error.issues.map((issue) => ({
                field: issue.path.join('.'),
                description: issue.message,
              })),
            });
          const bytes = new Uint8Array(await upload.file.arrayBuffer());
          const data = await excelTranslate(() =>
            statements().preview(
              actor,
              clean({
                ...parsed.data,
                file: { name: upload.file!.name || 'statement.xlsx', bytes },
              }),
              receipt,
            ),
          );
          markReplayed(context, receipt);
          return context.json({ data }, 201);
        } finally {
          await upload.dispose();
        }
      },
    );

    router.post(
      '/accounting/bank/statements/:taskId/confirm',
      ...guard,
      describeRoute({
        tags,
        summary: 'Import the previewed statement',
        description:
          "Runs the previewed import in the background; every bank transaction is approved as it is made (`insert_transactions` submits each). When it ends the closing balance of the file's last day is set, the bank's column mapping is saved and the rules run. Only the person who uploaded it, once. Needs `import` on the bank transaction type." +
          RECEIPT_NOTE,
        operationId: 'confirmBankStatement',
        responses: { '202': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', z.object({ taskId: id }).strict()),
      async (context) => {
        const actor = actorOf(context);
        const receipt = operationReceipt(context, app.appName, actor.userId);
        const data = await excelTranslate(() =>
          statements().confirm(
            actor,
            context.req.valid('param').taskId,
            receipt,
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data }, 202);
      },
    );

    router.get(
      '/accounting/bank/statements',
      ...guard,
      describeRoute({
        tags,
        summary: 'Statement imports',
        description:
          'The import log: one row for each statement uploaded (file, days, closing balance, the formats detected, totals, `status` notStarted or completed), newest first. Needs view on the bank transaction type.',
        operationId: 'listBankStatements',
        responses: { '200': dataResponse(listData), ...errors },
      }),
      apiValidator(
        'query',
        z.object({ bankAccount: id.optional(), ...page }).strict(),
      ),
      async (context) => {
        await may(context, BANK_TRANSACTION, 'view');
        const data = await translate(() =>
          statements().list(clean(context.req.valid('query'))),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/bank/statements/:id',
      ...guard,
      describeRoute({
        tags,
        summary: 'A statement import',
        description:
          'One log with its column mapping. Needs view on the bank transaction type.',
        operationId: 'getBankStatement',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        await may(context, BANK_TRANSACTION, 'view');
        const data = await translate(() =>
          statements().readLog(context.req.valid('param').id),
        );
        return context.json({ data });
      },
    );

    return router;
  });
