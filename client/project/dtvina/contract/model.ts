import type { DocumentTypeDescription } from '#components/document-list';
import type { RecordPageBundle } from '#components/record-page/model';

import {
  createBody,
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../../pages/catalogs/form-model.js';
import { relatedDocuments } from '../../../pages/purchasing/model.js';
import { editedCells } from '../../../pages/stock/entry/model.js';
import { numberOf, writtenLines } from '../goods/model.js';

export const CONTRACT_KEY = 'dtvContract';
export const CONTRACT_PATH = '/sales/contracts';

/** What the server counts (server/project/dtvina/contract/types.ts). */
export interface ContractFigures {
  readonly goodsAmount: number;
  readonly discountAmount: number;
  readonly chargesAmount: number;
  readonly vatAmount: number;
  readonly totalAmount: number;
}

/** `GET /api/dtv/contracts/start`. */
export interface ContractStart {
  readonly sellerRep: string | null;
  readonly quotation: {
    readonly number: string;
    readonly date: string | null;
    readonly customerId: string | null;
    readonly customerName: string;
    readonly buyerRep: string | null;
    readonly deliveryAddress: string | null;
    readonly terms: string | null;
    readonly lines: readonly Readonly<Record<string, unknown>>[];
    /** Null for who may not see the price. */
    readonly figures: ContractFigures | null;
  } | null;
}

/**
 * How many cells of a new contract would be lost. The customer of one written by hand is not among them: the quotation chosen next
 * brings its own, and choosing the customer first is the natural order.
 */
export const typedCells = (
  start: CatalogDraft,
  draft: CatalogDraft,
  byHand: boolean,
): number =>
  editedCells(
    byHand
      ? {
          ...start,
          values: {
            ...start.values,
            customerId: draft.values.customerId ?? '',
          },
        }
      : start,
    draft,
  );

/** The figures of lines typed by hand, as the server counts them: VAT by rate. */
export function figuresOf(rows: readonly LineDraft[]): ContractFigures {
  const byRate = new Map<number, number>();
  for (const { values } of rows) {
    const rate = numberOf(values.vatPercent);
    byRate.set(
      rate,
      (byRate.get(rate) ?? 0) +
        Math.round(numberOf(values.qty) * numberOf(values.rate)),
    );
  }
  let goodsAmount = 0;
  let vatAmount = 0;
  for (const [rate, net] of byRate) {
    goodsAmount += net;
    vatAmount += Math.round((net * rate) / 100);
  }
  return {
    goodsAmount,
    discountAmount: 0,
    chargesAmount: 0,
    vatAmount,
    totalAmount: goodsAmount + vatAmount,
  };
}

/** The figures a saved contract holds; nothing for who may not see the price. */
export const figuresIn = (
  record: Readonly<Record<string, unknown>>,
): ContractFigures | undefined =>
  record.totalAmount === undefined
    ? undefined
    : {
        goodsAmount: numberOf(record.goodsAmount),
        discountAmount: numberOf(record.discountAmount),
        chargesAmount: numberOf(record.chargesAmount),
        vatAmount: numberOf(record.vatAmount),
        totalAmount: numberOf(record.totalAmount),
      };

/** The number of the quotation, for who may open it. */
export function quotationNumberOf(page: {
  readonly bundle: RecordPageBundle;
}): string {
  const id = textOf(page.bundle.record.quotation);
  return (
    relatedDocuments(page.bundle).find(
      (item) => item.type === 'quotation' && item.id === id && !item.forbidden,
    )?.number ?? ''
  );
}

/** The day six months after `day`, both as `yyyy-mm-dd`; the last day of a shorter month. */
export function sixMonthsAfter(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + 6, 0)).getUTCDate();
  return new Date(Date.UTC(year, month + 5, Math.min(date, last)))
    .toISOString()
    .slice(0, 10);
}

/** The body of a new contract. The lines of a quotation are the server's to copy, so they are not sent. */
export function contractBody(
  description: DocumentTypeDescription,
  draft: CatalogDraft,
): Record<string, unknown> {
  const made = createBody(description, writtenLines(draft));
  const quotation = draft.values.quotation;
  return quotation
    ? {
        values: made.values,
        sources: [{ type: 'quotation', id: quotation }],
      }
    : { ...made };
}

const HEAD = new Set([
  'title',
  'customerId',
  'signDate',
  'startDate',
  'endDate',
  'depositPercent',
  'buyerRep',
  'sellerRep',
  'deliveryAddress',
  'terms',
]);
const LINE_CELLS = /^lines\.items\.\d+\.(?:itemId|qty|rate|vatPercent)$/u;

/** Refusals by where the form says them: at a cell, or at its head when no cell is theirs. */
export function splitProblems(problems: Readonly<Record<string, string>>): {
  readonly shown: Record<string, string>;
  readonly homeless: readonly string[];
} {
  const shown: Record<string, string> = {};
  const homeless = new Set<string>();
  for (const [path, message] of Object.entries(problems))
    if (HEAD.has(path) || LINE_CELLS.test(path)) shown[path] = message;
    else homeless.add(message);
  return { shown, homeless: [...homeless] };
}
