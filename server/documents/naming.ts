import type { DatabaseConnection } from '@nocobase/db';

/**
 * How a catalog record is named (docs/design/catalogs.md, "Đặt tên"; .agents/rules/numbering.md). ERPNext names most masters by
 * a field of their own (`autoname: field:uom_name`) and numbers only the few whose naming setting says so (`customer.py:130-137`,
 * `supplier.py:116-123`, `item.py:173-186`). erp2 keeps the physical `code` column as the record's name (the key Excel, search and
 * the pickers use): a record named by its field has `code` equal to that field's value and the series never issues a number.
 */

/** The three naming choices of Selling, Buying and Stock Settings (`cust_master_name`, `supp_master_name`, `item_naming_by`). */
export interface NamingSettings {
  /** Customer Name (`name`) or Naming Series (`series`). */
  readonly custMasterName: 'name' | 'series';
  /** Supplier Name (`name`) or Naming Series (`series`). */
  readonly suppMasterName: 'name' | 'series';
  /** Item Code (`code`, typed by hand) or Naming Series (`series`). */
  readonly itemNamingBy: 'code' | 'series';
}

export const DEFAULT_NAMING: NamingSettings = {
  custMasterName: 'name',
  suppMasterName: 'name',
  itemNamingBy: 'code',
};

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
    settings: NamingSettings,
    /** Reads the code of a record another catalog names, for a key made of a linked record (`account_name - bank`). */
    reader: NamingReader,
  ) => string | null | Promise<string | null>;
  readonly onTaken?: 'refuse' | 'suffix';
  /** The code is typed by hand and required (Item Code naming): `item.py:185-186`, `item_code` is mandatory. */
  readonly typed?: (settings: NamingSettings) => boolean;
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
  key: async (values, _settings, reader) => {
    const name = text(values.name);
    if (!name) return null;
    const bankId = text(values.bank);
    const bank = bankId ? await reader.codeOf('banks', bankId) : null;
    return bank ? `${name} - ${bank}` : name;
  },
  onTaken: 'refuse',
};

/** Customer: by its name when `cust_master_name` is Customer Name, a taken name gets ` - N`; else the series. */
export const customerNaming: DocumentNaming = {
  key: (values, settings, reader) =>
    settings.custMasterName === 'name' ? namedByName.key(values, settings, reader) : null,
  onTaken: 'suffix',
};

/** Supplier: by its name when `supp_master_name` is Supplier Name (a taken name is refused); else the series. */
export const supplierNaming: DocumentNaming = {
  key: (values, settings, reader) =>
    settings.suppMasterName === 'name' ? namedByName.key(values, settings, reader) : null,
  onTaken: 'refuse',
};

/** Item: its code is typed and required when `item_naming_by` is Item Code; else the series. */
export const itemNaming: DocumentNaming = {
  key: () => null,
  typed: (settings) => settings.itemNamingBy === 'code',
};

/** The three naming choices; the defaults of ERPNext when a table is not there yet. */
export async function readNaming(
  connection: DatabaseConnection,
): Promise<NamingSettings> {
  const one = async (table: string, column: string): Promise<unknown> =>
    (
      await connection.query
        .selectFrom(table)
        .select([column])
        .where('id', '=', 'main')
        .executeTakeFirst<Record<string, unknown>>()
    )?.[column];
  const [customer, supplier, item] = await Promise.all([
    one('sellingSettings', 'custMasterName'),
    one('buyingSettings', 'suppMasterName'),
    one('stockSettings', 'itemNamingBy'),
  ]);
  return {
    custMasterName:
      customer === 'series' ? 'series' : DEFAULT_NAMING.custMasterName,
    suppMasterName:
      supplier === 'series' ? 'series' : DEFAULT_NAMING.suppMasterName,
    itemNamingBy: item === 'series' ? 'series' : DEFAULT_NAMING.itemNamingBy,
  };
}

