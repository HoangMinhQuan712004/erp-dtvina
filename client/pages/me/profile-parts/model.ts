/** Pure parts of Hồ sơ: what `GET /api/me/profile` answers, and the words worked out from it. */

export type RightLevel = 'view' | 'work' | 'manage';

export interface Right {
  readonly subsystem: string;
  readonly level: RightLevel;
  readonly types: readonly string[];
  readonly items: readonly string[];
  readonly own: boolean;
}

export interface Person {
  readonly id: string;
  readonly name: string;
  readonly image: string | null;
}

export interface Profile {
  readonly self: {
    readonly name: string;
    readonly image: string | null;
    readonly version: string;
  };
  readonly absence: { readonly active: boolean; readonly until: string | null };
  readonly unit: { readonly id: string; readonly title: string } | null;
  readonly jobTitle: string | null;
  readonly position: 'head' | 'deputy' | 'staff' | null;
  readonly unrestricted: boolean;
  readonly email: string;
  readonly username: string | null;
  readonly canEditEmail: boolean;
  readonly units:
    readonly { readonly id: string; readonly title: string }[] | null;
  readonly signature: readonly string[] | null;
  readonly company: {
    readonly boss:
      | (Person & {
          readonly jobTitle: string | null;
          readonly unit: string;
          readonly approves: boolean;
        })
      | null;
    readonly colleagues: readonly Person[];
    readonly more: number;
  } | null;
  readonly alsoIn: readonly {
    readonly id: string;
    readonly title: string;
    readonly jobTitle: string | null;
  }[];
  readonly rights: readonly Right[];
  readonly held: readonly string[];
  readonly creates: readonly string[];
}

/** Stands for the person's name in `signature` (server/routes/me-profile.ts). */
export const NAME_MARK = '\uE000';

/** The signature with the name as typed; a line that would name nobody is left out, as the letter does. */
export function signatureLines(
  lines: readonly string[],
  name: string,
): readonly { readonly text: string; readonly isName: boolean }[] {
  return lines
    .filter((line) => name !== '' || !line.includes(NAME_MARK))
    .map((line) => ({
      text: line.replaceAll(NAME_MARK, name),
      isName: line.includes(NAME_MARK),
    }));
}

/** An address under a name reserved for examples and tests, which no mail server delivers to. */
export const cannotReceiveMail = (email: string): boolean =>
  /@(?:[^@]*\.)?(?:test|example|invalid|localhost)$|@example\.(?:com|net|org)$/iu.test(
    email.trim(),
  );

/** The modules a subsystem's line names, in the order it names them, and how many at most. */
const MODULES: Readonly<Record<string, readonly [number, readonly string[]]>> = {
  sales: [
    4,
    ['customer', 'quotation', 'salesOrder', 'deliveryNote', 'salesInvoice'],
  ],
  purchasing: [
    3,
    [
      'supplier',
      'purchaseOrder',
      'purchaseReceipt',
      'materialRequest',
      'purchaseInvoice',
    ],
  ],
  stock: [3, ['item', 'stockEntry', 'stockReconciliation']],
  manufacturing: [3, ['bom', 'workOrder', 'jobCard']],
  assets: [2, ['asset', 'assetMovement']],
};

export const moduleTypes = (right: Right): readonly string[] => {
  const found = MODULES[right.subsystem];
  if (!found) return [];
  const [most, order] = found;
  return order.filter((type) => right.types.includes(type)).slice(0, most);
};

export const upperFirst = (text: string): string =>
  text.charAt(0).toLocaleUpperCase('vi') + text.slice(1);

export const lowerFirst = (text: string): string =>
  // An abbreviation ("AI") keeps its capitals.
  text.charAt(1) === text.charAt(1).toLocaleUpperCase('vi') &&
  /\p{L}/u.test(text.charAt(1))
    ? text
    : text.charAt(0).toLocaleLowerCase('vi') + text.slice(1);

/** The given name: the last word of a Vietnamese name. */
export const givenName = (name: string): string =>
  name.trim().split(/\s+/u).at(-1) ?? name;
