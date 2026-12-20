import type { DatabaseConnection } from '@nocobase/db';

/**
 * How a catalog record is named (docs/design/catalogs.md, "Đặt tên"; .agents/rules/numbering.md). ERPNext names most masters by
 * a field of their own (`autoname: field:uom_name`). Customer, supplier and item always take their code from the numbering page
 * (owner, 2026-12-18: "Đánh số chứng từ" is where every code is set): ERPNext's Customer/Supplier Name and Item Code choices are gone,
 * and a typed code is allowed while the type's "Cho nhập tay" is on. erp2 keeps the physical `code` column as the record's name (the key Excel, search and
 * the pickers use): a record named by its field has `code` equal to that field's value and the series never issues a number.
 */

/** What a key may read besides the values of the record: the code of a record by the table and id (a link's target). */
export interface NamingReader {
  readonly codeOf: (collection: string, id: string) => Promise<string | null>;
  /** The number of a document by the table and id (asset maintenance is named by the asset card it keeps). */
  readonly numberOf: (collection: string, id: string) => Promise<string | null>;
}

export const namingReader = (connection: DatabaseConnection): NamingReader => ({
  codeOf: async (collection, id) => {
    const row = await connection.query
      .selectFrom(collection)
      .select(['code'])
      .where('id', '=', id)
      .executeTakeFirst<{ code: string | null }>();
    return row?.code ?? null;
  },
  numberOf: async (collection, id) => {
    const row = await connection.query
      .selectFrom(collection)
      .select(['number'])
      .where('id', '=', id)
      .executeTakeFirst<{ number: string | null }>();
    return row?.number ?? null;
  },
});

export interface DocumentNaming {
  /**
   * The record's name as its fields give it, or `null` when the series numbers it. A record whose key is taken is refused
   * (`refuse`, ERPNext's duplicate-name error) or takes the next ` - N` (`suffix`, `customer.py:144-160`).
   */
  readonly key: (
    values: Readonly<Record<string, unknown>>,
    /** Reads the code of a record another catalog names, for a key made of a linked record (`account_name - bank`). */
    reader: NamingReader,
  ) => string | null | Promise<string | null>;
  readonly onTaken?: 'refuse' | 'suffix';
}

/** A catalog named by its `name` field, as `autoname: field:<name field>` does. */
export const namedByName: DocumentNaming = {
  key: (values) => {
    const name = typeof values.name === 'string' ? values.name.trim() : '';
    return name || null;
  },
  onTaken: 'refuse',
};

const text = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

/**
 * `get_autoname_with_number` (accounts/utils.py): an account or cost centre is named `number - name`, or by its name alone when
 * it has no number.
 */
export const namedByNumberAndName = (numberField: string): DocumentNaming => ({
  key: (values) => {
    const name = text(values.name);
    if (!name) return null;
    const number = text(values[numberField]);
    return number ? `${number} - ${name}` : name;
  },
  onTaken: 'refuse',
});

/**
 * Bank Account (`bank_account.py:53`, `autoname`): `account_name - bank`. The bank is a record of the Bank catalog, whose code is its
 * name; a bank account with no bank (the form requires one) is named by its account name alone.
 */
export const bankAccountNaming: DocumentNaming = {
  key: async (values, reader) => {
    const name = text(values.name);
    if (!name) return null;
    const bankId = text(values.bank);
    const bank = bankId ? await reader.codeOf('banks', bankId) : null;
    return bank ? `${name} - ${bank}` : name;
  },
  onTaken: 'refuse',
};
