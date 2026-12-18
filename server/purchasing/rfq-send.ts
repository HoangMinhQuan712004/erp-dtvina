import { createHash } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import {
  addressesOf,
  isAddress,
  type AccountingMailer,
} from '../accounting/accounting-mail.js';
import { dateText, text } from '../accounting/records.js';
import type { AuditService } from '../audit/service.js';
import type { PrintLanguage } from '../print/language.js';
import type { PrintActor, PrintService } from '../print/service.js';
import { DocumentError } from '../documents/values.js';
import { OPEN_QUOTING_STATES } from './quote-links.js';
import { REQUEST_FOR_QUOTATION } from './quote-types.js';
import { refuse, type Row } from './shared.js';

/**
 * A request for quotation to its suppliers (dot-3, mục 3.1): one PDF each, naming that supplier alone, by email or by
 * hand. No supplier signs in anywhere.
 */

/** The kind of notice in System settings › Thông báo. */
export const RFQ_SCENARIO = 'erp2.purchasing.rfq';

export interface RfqSendDeps {
  readonly connection: () => DatabaseConnection;
  readonly print: () => PrintService;
  readonly mailer: () => AccountingMailer | undefined;
  readonly disk: () => {
    put(key: string, contents: Uint8Array): Promise<void>;
    exists(key: string): Promise<boolean>;
    getBytes(key: string): Promise<Uint8Array>;
  };
  readonly audit: () => AuditService | undefined;
  /** The application's language, which the file for a supplier is printed in. */
  readonly language: () => PrintLanguage;
  /** The words of the letter, in the application's language. */
  readonly letter: (values: {
    number: string;
    company: string;
    supplier: string;
  }) => Promise<{ subject: string; body: string }>;
}

async function readHeader(tx: DatabaseConnection, id: string): Promise<Row> {
  const header = await tx.query
    .selectFrom('requestForQuotations')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!header)
    throw new DocumentError('DOC_NOT_FOUND', 'The document does not exist.');
  const number = text(header.number) ?? '';
  if (header.status === 'closed')
    refuse(
      'PURCHASING_RFQ_CLOSED',
      `The request ${number} is closed.`,
      undefined,
      { number },
    );
  if (!OPEN_QUOTING_STATES.includes(String(header.status)))
    refuse(
      'PURCHASING_RFQ_NOT_APPROVED',
      `The request ${number} is not approved.`,
      undefined,
      { number },
    );
  return header;
}

async function readRows(tx: DatabaseConnection, id: string): Promise<Row[]> {
  return tx.query
    .selectFrom('requestForQuotationSuppliers')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
}

function rowOf(rows: readonly Row[], rowId: string): Row {
  const row = rows.find((one) => String(one.id) === rowId);
  if (!row)
    throw new DocumentError(
      'INVALID_VALUE',
      'This supplier is not in the request.',
      'supplierRows',
    );
  return row;
}

/** The supplier as the letter names them. */
async function recipientOf(tx: DatabaseConnection, row: Row) {
  const supplier = await tx.query
    .selectFrom('suppliers')
    .select(['name', 'contactPerson', 'address', 'phone', 'email', 'taxId'])
    .where('id', '=', String(row.supplier))
    .executeTakeFirst<Row>();
  return {
    name: text(supplier?.name) ?? text(row.supplierName) ?? '',
    contactPerson:
      text(row.contactPerson) ?? text(supplier?.contactPerson) ?? '',
    address: text(supplier?.address) ?? '',
    phone: text(supplier?.phone) ?? '',
    email: text(row.email) ?? text(supplier?.email) ?? '',
    taxId: text(supplier?.taxId) ?? '',
  };
}

/**
 * What the file for one supplier may hold: a list of what goes in, not of what is left out, so a field added to the
 * request is not sent to a supplier by itself. The other suppliers, the internal notes and the material requests stay.
 */
const SENT_FIELDS = [
  'id',
  'number',
  'transactionDate',
  'scheduleDate',
  'subject',
  'messageToSupplier',
  'terms',
] as const;
const SENT_LINE_FIELDS = [
  'no',
  'itemName',
  'description',
  'qty',
  'qtyText',
  'uom',
  'scheduleDate',
] as const;

const pick = (
  row: Readonly<Record<string, unknown>>,
  names: readonly string[],
): Record<string, unknown> =>
  Object.fromEntries(
    names.filter((name) => name in row).map((name) => [name, row[name]]),
  );

async function renderFor(
  deps: RfqSendDeps,
  actor: PrintActor,
  header: Row,
  row: Row,
): Promise<{ bytes: Uint8Array; fileName: string }> {
  const vendor = await recipientOf(deps.connection(), row);
  const number = text(header.number) ?? '';
  const { subject } = await deps.letter({
    number,
    company: '',
    supplier: vendor.name,
  });
  const rendered = await deps.print().renderRecord(
    actor,
    REQUEST_FOR_QUOTATION,
    String(header.id),
    (data) => ({
      ...pick(data, SENT_FIELDS),
      ...(data.deliveryWarehouse
        ? { deliveryWarehouse: data.deliveryWarehouse }
        : {}),
      subject: text(header.subject) ?? subject,
      items: ((data.items ?? []) as Record<string, unknown>[]).map((line) =>
        pick(line, SENT_LINE_FIELDS),
      ),
      vendor,
    }),
    deps.language(),
  );
  const slug = vendor.name
    .normalize('NFD')
    .replace(/[̀-ͯ]/gu, '')
    .replace(/đ/gu, 'd')
    .replace(/Đ/gu, 'D')
    .replace(/[^A-Za-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '')
    .slice(0, 60);
  return {
    bytes: rendered.bytes,
    fileName: `${number}-${slug || 'NCC'}.${rendered.extension}`,
  };
}

/** The PDF of one supplier, to send by hand. */
export async function supplierFile(
  deps: RfqSendDeps,
  actor: PrintActor,
  rfqId: string,
  rowId: string,
): Promise<{ bytes: Uint8Array; fileName: string }> {
  const connection = deps.connection();
  const header = await readHeader(connection, rfqId);
  const row = rowOf(await readRows(connection, rfqId), rowId);
  return renderFor(deps, actor, header, row);
}

const hash = (value: string): string =>
  createHash('sha256').update(value).digest('hex').slice(0, 32);

export interface SendInput {
  readonly supplierRows: readonly string[];
  readonly subject?: string;
  readonly message?: string;
}

export interface SendResult {
  readonly sent: { rowId: string; supplier: string; email: string }[];
  /** Already sent by this same request. */
  readonly already: string[];
}

/**
 * Emails the request to the rows chosen. `key` is the Idempotency-Key of the person's request: sent again, it emails
 * only the rows not yet done, from the file already made.
 */
export async function sendRfq(
  deps: RfqSendDeps,
  actor: PrintActor,
  rfqId: string,
  input: SendInput,
  key: string,
): Promise<SendResult> {
  const mailer = deps.mailer();
  const refusal = mailer
    ? await mailer.canSend(RFQ_SCENARIO)
    : ('notConfigured' as const);
  if (refusal === 'switchedOff')
    refuse('PURCHASING_MAIL_SWITCHED_OFF', 'Email notices are off.');
  if (refusal || !mailer)
    refuse('PURCHASING_MAIL_NOT_CONFIGURED', 'No mail is configured.');
  const connection = deps.connection();
  const header = await readHeader(connection, rfqId);
  const rows = await readRows(connection, rfqId);
  const chosen = [...new Set(input.supplierRows)].map((id) => rowOf(rows, id));
  if (!chosen.length)
    refuse(
      'PURCHASING_RFQ_NO_SUPPLIER',
      'Choose at least one supplier.',
      'supplierRows',
    );
  // Every address is checked before anything leaves.
  const targets: {
    row: Row;
    addresses: string[];
    supplier: string;
  }[] = [];
  for (const row of chosen) {
    const recipient = await recipientOf(connection, row);
    const addresses = addressesOf(recipient.email);
    if (!addresses.length || !addresses.every(isAddress))
      refuse(
        'PURCHASING_RFQ_NO_EMAIL',
        `${recipient.name} has no email address.`,
        'supplierRows',
        { supplier: recipient.name },
      );
    targets.push({ row, addresses, supplier: recipient.name });
  }
  const number = text(header.number) ?? '';
  const company = text(
    (
      await connection.query
        .selectFrom('companies')
        .select(['companyName'])
        .executeTakeFirst<Row>()
    )?.companyName,
  );
  const request = hash(key);
  const sent: SendResult['sent'] = [];
  const already: string[] = [];
  for (const { row, addresses, supplier } of targets) {
    const rowId = String(row.id);
    if (text(row.emailKey) === request && row.emailSentAt) {
      already.push(rowId);
      continue;
    }
    const file = `purchasing-rfq/${rfqId}/${rowId}/${request}.pdf`;
    let bytes: Uint8Array;
    let fileName = `${number}.pdf`;
    // A retry attaches the file already made, so the message is the same message.
    if (await deps.disk().exists(file))
      bytes = await deps.disk().getBytes(file);
    else {
      const rendered = await renderFor(deps, actor, header, row);
      bytes = rendered.bytes;
      fileName = rendered.fileName;
      await deps.disk().put(file, bytes);
    }
    const letter = await deps.letter({
      number,
      company: company ?? '',
      supplier,
    });
    for (const address of addresses)
      await mailer.sendFiles(RFQ_SCENARIO, {
        key: `${rfqId}:${rowId}:${request}`,
        referenceId: rfqId,
        to: address,
        subject:
          input.subject?.trim() || text(header.subject) || letter.subject,
        text:
          input.message?.trim() ||
          text(header.messageToSupplier) ||
          letter.body,
        attachments: [
          {
            filename: fileName,
            contentType: 'application/pdf',
            size: bytes.byteLength,
            file: { key: file },
          },
        ],
      });
    await connection.query
      .updateTable('requestForQuotationSuppliers')
      .set({ emailSentAt: new Date(), emailKey: request })
      .where('id', '=', rowId)
      .execute();
    sent.push({ rowId, supplier, email: addresses.join(', ') });
  }
  if (sent.length)
    await deps.audit()?.recordStandalone({
      category: 'data',
      action: 'record.update',
      objectType: REQUEST_FOR_QUOTATION,
      objectId: rfqId,
      objectLabel: number,
      changes: {
        fields: {
          emailSentTo: {
            from: null,
            to: sent.map((one) => `${one.supplier} <${one.email}>`).join(', '),
          },
        },
        details: { date: dateText(header.transactionDate) },
      },
    });
  return { sent, already };
}
