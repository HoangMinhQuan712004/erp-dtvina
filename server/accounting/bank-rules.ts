import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRules } from '../documents/rules.js';
import { BT, knexOf } from './bank-allocation.js';
import {
  journalFromEntries,
  paymentFromTransaction,
  referenceOf,
  transferFromTransaction,
  type BankFacts,
  type DocumentSpec,
  type EntryRow,
} from './bank-vouchers.js';
import { BANK_TRANSACTION_RULE } from './bank-types.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { text } from './records.js';

/**
 * The bank transaction rules (bank_transaction_rule.py): their checks, the evaluation of a rule against a transaction
 * (`evaluate_rule`), the run over the unreconciled transactions (`_run_rule_evaluation`), the formula of a multiple account rule
 * and the document a rule makes for a transaction (`buildEntriesFromRule`, which the browser does in ERPNext).
 *
 * Running the rules only marks a transaction (`matchedTransactionRule`, `isRuleEvaluated`); a person chooses to make the voucher.
 */

type Row = Record<string, unknown>;

const refuse = (
  reason: AccountingErrorReason,
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, field, metadata);
};

// ---------------------------------------------------------------------------------------------------------------------
// The formula: `transaction_amount`, numbers, + - * / % ^ and brackets. No eval: a small parser.

const TOKEN = /\s+|transaction_amount|\d+(?:\.\d+)?|[+\-*/%^()]/uy;
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/u;

type Token = {
  readonly kind: 'number' | 'amount' | 'op';
  readonly text: string;
};

function tokens(formula: string): Token[] | null {
  const out: Token[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < formula.length) {
    const match = TOKEN.exec(formula);
    if (!match) return null;
    const value = match[0];
    if (/^\s+$/u.test(value)) continue;
    if (value === 'transaction_amount')
      out.push({ kind: 'amount', text: value });
    else if (/^\d/u.test(value)) out.push({ kind: 'number', text: value });
    else out.push({ kind: 'op', text: value });
  }
  return out;
}

/** Evaluates a checked formula; `null` when it is not a number (a division by zero). */
export function evaluateFormula(
  formula: string,
  transactionAmount: number,
): number | null {
  const list = tokens(formula);
  if (!list) return null;
  let at = 0;
  const peek = (): Token | undefined => list[at];
  const take = (): Token | undefined => list[at++];
  const fail = Symbol('invalid');
  const unary = (): number | typeof fail => {
    const next = peek();
    if (next?.kind === 'op' && (next.text === '-' || next.text === '+')) {
      take();
      const value = unary();
      return value === fail ? fail : next.text === '-' ? -value : value;
    }
    return power();
  };
  const atom = (): number | typeof fail => {
    const next = take();
    if (!next) return fail;
    if (next.kind === 'number') return Number(next.text);
    if (next.kind === 'amount') return transactionAmount;
    if (next.text === '(') {
      const value = sum();
      if (value === fail || take()?.text !== ')') return fail;
      return value;
    }
    return fail;
  };
  const power = (): number | typeof fail => {
    const base = atom();
    if (base === fail) return fail;
    if (peek()?.text === '^') {
      take();
      const exponent = unary();
      return exponent === fail ? fail : base ** exponent;
    }
    return base;
  };
  const product = (): number | typeof fail => {
    let value = unary();
    while (value !== fail && ['*', '/', '%'].includes(peek()?.text ?? '')) {
      const op = take()?.text;
      const right = unary();
      if (right === fail) return fail;
      value =
        op === '*' ? value * right : op === '/' ? value / right : value % right;
    }
    return value;
  };
  const sum = (): number | typeof fail => {
    let value = product();
    while (value !== fail && ['+', '-'].includes(peek()?.text ?? '')) {
      const op = take()?.text;
      const right = product();
      if (right === fail) return fail;
      value = op === '+' ? value + right : value - right;
    }
    return value;
  };
  const result = sum();
  if (result === fail || at !== list.length || !Number.isFinite(result))
    return null;
  return result;
}

/** `validate_amount_formula`: a plain number, or a formula that gives a number for a transaction amount of 1. */
export function validateAmountFormula(
  formula: string | null | undefined,
): void {
  if (!formula) return;
  const stripped = formula.trim();
  if (PLAIN_NUMBER.test(stripped)) return;
  const opens = (stripped.match(/\(/gu) ?? []).length;
  const closes = (stripped.match(/\)/gu) ?? []).length;
  if (
    stripped.includes('**') ||
    stripped.includes('//') ||
    opens !== closes ||
    evaluateFormula(stripped, 1) === null
  )
    refuse(
      'ACCOUNTING_BANK_RULE_FORMULA',
      `Invalid debit/credit formula: ${formula}`,
      'accounts',
    );
}

// ---------------------------------------------------------------------------------------------------------------------
// validate, before_insert, on_trash

const CONDITION_LINES = 'descriptionRules';
const ACCOUNT_LINES = 'accounts';

/** The rules the bank transaction rule catalog keeps. */
export function bankTransactionRuleRules(): DocumentRules {
  return {
    lines: async (context, change) => {
      const header: Row = { ...(change.before ?? {}), ...change.values };
      const knex = await knexOf(context.tx);
      const conditions =
        change.lines?.[CONDITION_LINES] ??
        (change.id
          ? (
              (await knex('bank_transaction_rule_conditions').where(
                'document_id',
                change.id,
              )) as Row[]
            ).map((row) => ({ check: row.check, value: row.value }))
          : []);
      const accounts =
        change.lines?.[ACCOUNT_LINES] ??
        (change.id
          ? (
              (await knex('bank_transaction_rule_accounts')
                .where('document_id', change.id)
                .orderBy('sort')) as Row[]
            ).map((row) => ({
              account: row.account,
              debit: row.debit,
              credit: row.credit,
            }))
          : []);
      if (
        numberOf(header.minAmount) &&
        numberOf(header.maxAmount) &&
        numberOf(header.minAmount) > numberOf(header.maxAmount)
      )
        refuse(
          'ACCOUNTING_BANK_RULE_AMOUNTS',
          'Min amount cannot be greater than max amount.',
          'minAmount',
        );
      if (!conditions.length)
        refuse(
          'ACCOUNTING_BANK_RULE_CONDITIONS',
          'Add at least one description condition.',
          CONDITION_LINES,
        );
      for (const row of conditions)
        if (row.check === 'regex')
          try {
            new RegExp(String(row.value), 'iu');
          } catch {
            refuse(
              'ACCOUNTING_BANK_RULE_REGEX',
              'Invalid regex pattern.',
              CONDITION_LINES,
            );
          }
      const classify = text(header.classifyAs);
      if (classify === 'paymentEntry') {
        if (!text(header.partyType))
          refuse(
            'ACCOUNTING_BANK_RULE_PARTY',
            'Party type is required to create a payment entry.',
            'partyType',
          );
        if (!text(header.party))
          refuse(
            'ACCOUNTING_BANK_RULE_PARTY',
            'Party is required to create a payment entry.',
            'party',
          );
        if (!text(header.account))
          refuse(
            'ACCOUNTING_BANK_RULE_ACCOUNT',
            'Party account is required to create a payment entry.',
            'account',
          );
      }
      if (classify === 'bankEntry') {
        const kind = text(header.bankEntryType);
        if (!kind || kind === 'singleAccount') {
          if (!text(header.account))
            refuse(
              'ACCOUNTING_BANK_RULE_ACCOUNT',
              'Please add an account for the Bank Entry rule.',
              'account',
            );
        } else if (kind === 'multipleAccounts') {
          if (!accounts.length)
            refuse(
              'ACCOUNTING_BANK_RULE_ACCOUNTS',
              'Please configure accounts for the Bank Entry rule.',
              ACCOUNT_LINES,
            );
          for (const [index, row] of accounts.entries()) {
            if (index === accounts.length - 1) {
              if (text(row.debit) || text(row.credit))
                refuse(
                  'ACCOUNTING_BANK_RULE_ACCOUNTS',
                  'The last account row must not have any debit or credit amounts set.',
                  ACCOUNT_LINES,
                );
            } else {
              validateAmountFormula(text(row.debit));
              validateAmountFormula(text(row.credit));
            }
          }
        }
      }
    },
    // `before_insert`: the next priority, one more than the highest.
    beforeCreate: async (context, values) => {
      if (numberOf(values.priority)) return;
      const knex = await knexOf(context.tx);
      const top: Row | undefined = await knex('bank_transaction_rules')
        .max({ top: 'priority' })
        .first();
      values.priority = numberOf(top?.top) + 1;
    },
    // `on_trash` and `after_delete`: the transactions forget the rule and the others are numbered again.
    beforeRemove: async (context, { id }) => {
      const knex = await knexOf(context.tx);
      await knex(BT)
        .where('matched_transaction_rule', id)
        .update({ matched_transaction_rule: null });
      const rest = (await knex('bank_transaction_rules')
        .select('id')
        .whereNot('id', id)
        .orderBy('priority')
        .orderBy('id')) as Row[];
      for (const [index, row] of rest.entries())
        await knex('bank_transaction_rules')
          .where('id', String(row.id))
          .update({ priority: index + 1 });
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// evaluate_rule, run_rule_evaluation

export interface RuleView {
  readonly id: string;
  readonly name: string;
  readonly transactionType: string;
  readonly minAmount: number;
  readonly maxAmount: number;
  readonly classifyAs: string | null;
  readonly account: string | null;
  readonly partyType: string | null;
  readonly party: string | null;
  readonly bankEntryType: string | null;
  readonly conditions: { check: string; value: string }[];
  readonly accounts: Row[];
}

export async function readRules(tx: DatabaseConnection): Promise<RuleView[]> {
  const knex = await knexOf(tx);
  const rules = (await knex('bank_transaction_rules')
    .orderBy('priority')
    .orderBy('id')) as Row[];
  if (!rules.length) return [];
  const ids = rules.map((row) => String(row.id));
  const conditions = (await knex('bank_transaction_rule_conditions')
    .whereIn('document_id', ids)
    .orderBy('sort')) as Row[];
  const accounts = (await knex('bank_transaction_rule_accounts')
    .whereIn('document_id', ids)
    .orderBy('sort')) as Row[];
  return rules.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    transactionType: text(row.transaction_type) ?? 'any',
    minAmount: numberOf(row.min_amount),
    maxAmount: numberOf(row.max_amount),
    classifyAs: text(row.classify_as),
    account: text(row.account),
    partyType: text(row.party_type),
    party: text(row.party),
    bankEntryType: text(row.bank_entry_type),
    conditions: conditions
      .filter((item) => String(item.document_id) === String(row.id))
      .map((item) => ({
        check: String(item.check),
        value: text(item.value) ?? '',
      })),
    accounts: accounts.filter(
      (item) => String(item.document_id) === String(row.id),
    ),
  }));
}

/** `evaluate_rule`: the type, the amount limits, then any one description condition (case blind). One company, so no company test. */
export function evaluateRule(
  rule: RuleView,
  transaction: {
    withdrawal: number;
    deposit: number;
    description: string | null;
  },
): boolean {
  if (rule.transactionType === 'withdrawal' && transaction.withdrawal === 0)
    return false;
  if (rule.transactionType === 'deposit' && transaction.deposit === 0)
    return false;
  const amount = transaction.withdrawal || transaction.deposit;
  if (rule.minAmount && amount < rule.minAmount) return false;
  if (rule.maxAmount && amount > rule.maxAmount) return false;
  const description = (transaction.description ?? '').toLowerCase();
  for (const condition of rule.conditions) {
    const value = condition.value.toLowerCase();
    if (condition.check === 'contains' && description.includes(value))
      return true;
    if (condition.check === 'startsWith' && description.startsWith(value))
      return true;
    if (condition.check === 'endsWith' && description.endsWith(value))
      return true;
    if (condition.check === 'regex')
      try {
        if (new RegExp(value, 'u').test(description)) return true;
      } catch {
        // A pattern that does not compile matches nothing; the rule's own check refuses it when it is saved.
      }
  }
  return false;
}

/**
 * `_run_rule_evaluation`: the approved, unreconciled transactions (those no rule has seen unless `force`) are marked with the
 * first rule, by priority, that matches them. One batch of `limit` transactions in the transaction `tx`; returns how many it did and
 * whether more are left. Running again gives the same marks.
 */
export async function runRuleEvaluation(
  tx: DatabaseConnection,
  options: {
    readonly force?: boolean;
    readonly limit?: number;
    readonly after?: string | null;
  } = {},
): Promise<{
  evaluated: number;
  matched: number;
  last: string | null;
  hasMore: boolean;
}> {
  const rules = await readRules(tx);
  if (!rules.length)
    return { evaluated: 0, matched: 0, last: null, hasMore: false };
  const knex = await knexOf(tx);
  const limit = options.limit ?? 500;
  const query = knex(BT)
    .select('id', 'withdrawal', 'deposit', 'description')
    .where({ status: 'approved', bank_transaction_status: 'unreconciled' })
    .orderBy('id')
    .limit(limit + 1);
  if (!options.force) query.where('is_rule_evaluated', false);
  if (options.after) query.where('id', '>', options.after);
  const rows = (await query) as Row[];
  let matched = 0;
  for (const row of rows.slice(0, limit)) {
    const hit = rules.find((rule) =>
      evaluateRule(rule, {
        withdrawal: numberOf(row.withdrawal),
        deposit: numberOf(row.deposit),
        description: text(row.description),
      }),
    );
    if (hit) matched += 1;
    await knex(BT)
      .where('id', String(row.id))
      .update({
        is_rule_evaluated: true,
        matched_transaction_rule: hit?.id ?? null,
      });
  }
  const done = rows.slice(0, limit);
  return {
    evaluated: done.length,
    matched,
    last: done.length ? String(done[done.length - 1].id) : null,
    hasMore: rows.length > limit,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// buildEntriesFromRule

export interface RuleBuild {
  readonly classifyAs: string;
  readonly spec: DocumentSpec;
}

/**
 * What the rule makes of a transaction (the "make by rule" button; ERPNext's browser code does it). A bank entry with one account is
 * the transaction's bank line against the rule's account; with several, each row but the last has its formulas worked out for the
 * transaction amount and the last takes what balances them; a payment entry is a receipt or payment for the rule's party and account;
 * a transfer is an internal transfer with the rule's account, or `counterpartAccount` when it has none.
 */
export async function buildEntriesFromRule(
  tx: DatabaseConnection,
  rule: RuleView,
  facts: BankFacts,
  options: { readonly counterpartAccount?: string | null | undefined } = {},
): Promise<RuleBuild> {
  const amount = facts.withdrawal || facts.deposit;
  // The rule's figures are the transaction's, in the bank account's money.
  const decimals = precisionOf(facts.money);
  const classify = rule.classifyAs ?? '';
  if (classify === 'paymentEntry') {
    const spec = await paymentFromTransaction(tx, facts, {
      partyType: rule.partyType ?? '',
      party: rule.party ?? '',
      postingDate: facts.date,
      referenceNumber: referenceOf(facts) || null,
      referenceDate: facts.date,
    });
    // The party's own account is the rule's; the bank side was set.
    const receive = facts.deposit > 0;
    return {
      classifyAs: classify,
      spec: {
        ...spec,
        values: {
          ...spec.values,
          [receive ? 'paidFrom' : 'paidTo']: rule.account,
        },
      },
    };
  }
  if (classify === 'transfer') {
    const spec = await transferFromTransaction(tx, facts, {
      postingDate: facts.date ?? '',
      referenceDate: facts.date ?? '',
      referenceNo: (facts.referenceNumber ?? facts.description ?? '').slice(
        0,
        140,
      ),
      counterpartAccount: options.counterpartAccount ?? rule.account ?? '',
    });
    return { classifyAs: classify, spec };
  }
  const withdrawal = facts.withdrawal > 0;
  const entries: EntryRow[] = [];
  if (rule.bankEntryType === 'multipleAccounts' && rule.accounts.length) {
    let debit = 0;
    let credit = 0;
    for (const [index, row] of rule.accounts.entries()) {
      const last = index === rule.accounts.length - 1;
      const dr = last
        ? 0
        : (evaluateFormula(text(row.debit) ?? '0', amount) ?? 0);
      const cr = last
        ? 0
        : (evaluateFormula(text(row.credit) ?? '0', amount) ?? 0);
      debit += roundTo(dr, decimals);
      credit += roundTo(cr, decimals);
      entries.push({
        account: String(row.account),
        debit: last
          ? Math.max(roundTo(credit - debit, decimals), 0)
          : roundTo(dr, decimals),
        credit: last
          ? Math.max(roundTo(debit - credit, decimals), 0)
          : roundTo(cr, decimals),
        partyType: text(row.party_type),
        party: text(row.party),
        userRemark: text(row.user_remark),
      });
    }
  } else {
    entries.push(
      withdrawal
        ? { account: rule.account ?? '', debit: amount, credit: 0 }
        : { account: rule.account ?? '', credit: amount, debit: 0 },
      withdrawal
        ? { account: facts.ledgerAccount, credit: amount, debit: 0 }
        : { account: facts.ledgerAccount, debit: amount, credit: 0 },
    );
  }
  const total = entries.reduce(
    (sum, row) => sum + (row.debit ?? 0) - (row.credit ?? 0),
    0,
  );
  if (Math.abs(roundTo(total, decimals)) > 0)
    refuse(
      'ACCOUNTING_BANK_RULE_UNBALANCED',
      'The entries the rule makes for this transaction do not balance.',
      'accounts',
    );
  const spec = await journalFromEntries(
    tx,
    {
      chequeDate: facts.date ?? '',
      postingDate: facts.date ?? '',
      chequeNo: (facts.referenceNumber ?? facts.description ?? '').slice(
        0,
        140,
      ),
      userRemark: facts.description,
      voucherType: facts.isCreditCard ? 'creditCardEntry' : 'bankEntry',
      entries,
    },
    facts,
  );
  return { classifyAs: classify || 'bankEntry', spec };
}

export { BANK_TRANSACTION_RULE };
