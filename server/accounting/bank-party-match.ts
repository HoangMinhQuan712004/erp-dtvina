import type { Knex } from 'knex';

import { numberOf } from './posting-math.js';
import { text } from './records.js';

/**
 * The party of a bank transaction (auto_match_party.py): first by the account number or IBAN of the other side (a bank account
 * that names a party), then, when `enableFuzzyMatching` is on, by the name of the other side and the description against the
 * names of the parties. Customers come first for a deposit, suppliers first for a withdrawal. ERPNext's Employee is not made.
 */

/** rapidfuzz's `default_process`: lower case, everything that is no letter or digit becomes a space, trimmed. */
export const processText = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_]+/gu, ' ')
    .trim();

const lcs = (a: string, b: string): number => {
  if (!a.length || !b.length) return 0;
  let previous = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i += 1) {
    const current = new Array<number>(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j += 1)
      current[j] =
        a[i - 1] === b[j - 1]
          ? previous[j - 1] + 1
          : Math.max(previous[j], current[j - 1]);
    previous = current;
  }
  return previous[b.length];
};

/** `fuzz.ratio`: the normalised indel similarity, 0 to 100. */
export function ratio(a: string, b: string): number {
  const total = a.length + b.length;
  if (!total) return 100;
  return (100 * (2 * lcs(a, b))) / total;
}

/** `fuzz.token_set_ratio` after `default_process`. */
export function tokenSetRatio(left: string, right: string): number {
  const a = new Set(processText(left).split(' ').filter(Boolean));
  const b = new Set(processText(right).split(' ').filter(Boolean));
  if (!a.size || !b.size) return 0;
  const intersect = [...a].filter((token) => b.has(token)).sort();
  const diffAB = [...a].filter((token) => !b.has(token)).sort();
  const diffBA = [...b].filter((token) => !a.has(token)).sort();
  if (intersect.length && (!diffAB.length || !diffBA.length)) return 100;
  const sect = intersect.join(' ');
  const ab = diffAB.join(' ');
  const ba = diffBA.join(' ');
  let best = ratio(ab, ba);
  if (!intersect.length) return best;
  const sectAB = `${sect} ${ab}`.trim();
  const sectBA = `${sect} ${ba}`.trim();
  best = Math.max(best, ratio(sect, sectAB), ratio(sect, sectBA), ratio(sectAB, sectBA));
  return best;
}

/** `process.extract(..., limit=5)`: the best five names by score, ties kept in their order. */
export function extract(
  query: string,
  choices: readonly { readonly id: string; readonly name: string }[],
): { score: number; id: string }[] {
  return choices
    .map((choice) => ({ score: tokenSetRatio(query, choice.name), id: choice.id }))
    .map((item, index) => ({ ...item, index }))
    .sort((x, y) => y.score - x.score || x.index - y.index)
    .slice(0, 5)
    .map(({ score, id }) => ({ score, id }));
}

/** `process_fuzzy_result`: the one match that stands out, and whether to stop looking (cutoff 80). */
export function fuzzyResult(
  result: readonly { score: number; id: string }[],
): { id: string | null; skip: boolean } {
  const CUTOFF = 80;
  if (!result.length) return { id: null, skip: false };
  const [first, second] = result;
  if (result.length === 1)
    return { id: first.score > CUTOFF ? first.id : null, skip: true };
  if (first.score > CUTOFF) {
    if (first.score === second.score) return { id: null, skip: true };
    return { id: first.id, skip: true };
  }
  return { id: null, skip: false };
}

export interface PartyQuery {
  readonly bankPartyAccountNumber: string | null;
  readonly bankPartyIban: string | null;
  readonly bankPartyName: string | null;
  readonly description: string | null;
  readonly deposit: number;
}

export type PartyMatch = { partyType: 'customer' | 'supplier'; party: string };

/** `AutoMatchbyAccountIBAN.match_account_in_party`: a bank account of a party with this account number or IBAN. */
async function byAccount(knex: Knex, query: PartyQuery): Promise<PartyMatch | null> {
  const number = text(query.bankPartyAccountNumber);
  const iban = text(query.bankPartyIban);
  if (!number && !iban) return null;
  const rows = (await knex('bank_accounts')
    .select('party_type', 'party')
    .whereNotNull('party_type')
    .whereNotNull('party')
    .where((builder) => {
      if (number) builder.orWhere('bank_account_no', number);
      if (iban) builder.orWhere('iban', iban);
    })
    .limit(1)) as Record<string, unknown>[];
  const row = rows[0];
  if (!row) return null;
  const type = String(row.party_type);
  if (type !== 'customer' && type !== 'supplier') return null;
  return { partyType: type, party: String(row.party) };
}

/** `AutoMatchbyPartyNameDescription.match_party_name_desc_in_party`. */
async function byName(knex: Knex, query: PartyQuery): Promise<PartyMatch | null> {
  if (!text(query.bankPartyName) && !text(query.description)) return null;
  const order: ('customer' | 'supplier')[] =
    numberOf(query.deposit) > 0 ? ['customer', 'supplier'] : ['supplier', 'customer'];
  for (const type of order) {
    const names = ((await knex(type === 'customer' ? 'customers' : 'suppliers')
      .select('id', 'name')
      .where('active', true)) as Record<string, unknown>[]).map((row) => ({
      id: String(row.id),
      name: text(row.name) ?? '',
    }));
    let stop = false;
    for (const source of [query.bankPartyName, query.description]) {
      if (!text(source)) continue;
      const { id, skip } = fuzzyResult(extract(String(source), names));
      if (id) return { partyType: type, party: id };
      if (skip) {
        stop = true;
        break;
      }
    }
    if (stop) break;
  }
  return null;
}

/** `AutoMatchParty.match`. */
export async function matchParty(
  knex: Knex,
  query: PartyQuery,
  fuzzy: boolean,
): Promise<PartyMatch | null> {
  const found = await byAccount(knex, query);
  if (found) return found;
  return fuzzy ? byName(knex, query) : null;
}
