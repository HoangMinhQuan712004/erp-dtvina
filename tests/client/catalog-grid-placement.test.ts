import { describe, expect, it } from 'vitest';

import { placeCells } from '../../client/pages/catalogs/field-layout';

// Owner, 2026-12-15: fields out of line in many modules (components.md, "Fields line up on the grid").
const cell = (name: string, span: 1 | 2 | 3 | 4, bare = false) => ({
  name,
  span,
  bare,
});

describe('placeCells', () => {
  it('moves a half-row field after a lone quarter switch to the third part', () => {
    // The bank account form: name, bank + number, then "Là tài khoản của công ty" beside "Loại tài khoản".
    const places = placeCells([
      cell('accountName', 4),
      cell('bank', 2),
      cell('bankAccountNo', 2),
      cell('isCompanyAccount', 1, true),
      cell('accountType', 2),
      cell('accountSubtype', 2),
      cell('isDefault', 1, true),
      cell('isCreditCard', 1, true),
    ]);
    expect(places.get('accountType')?.startHalf).toBe(true);
    expect(places.get('bank')?.startHalf).toBe(false);
    expect(places.get('accountSubtype')?.startHalf).toBe(false);
    // Wide, each switch shares its row with a labelled select; narrow, the selects take whole rows and leave the switches alone.
    expect(places.get('isCompanyAccount')?.dropWide).toBe(true);
    expect(places.get('isDefault')?.dropWide).toBe(true);
    expect(places.get('isCreditCard')?.dropWide).toBe(true);
    expect(places.get('isCompanyAccount')?.dropNarrow).toBe(false);
    expect(places.get('isDefault')?.dropNarrow).toBe(false);
  });

  it('does not drop a row of switches only', () => {
    const places = placeCells([
      cell('a', 1, true),
      cell('b', 1, true),
      cell('c', 1, true),
      cell('d', 1, true),
    ]);
    for (const name of ['a', 'b', 'c', 'd']) {
      expect(places.get(name)?.dropWide).toBe(false);
      expect(places.get(name)?.dropNarrow).toBe(false);
    }
  });

  it('drops a switch beside a quarter labelled field in the narrow grid too', () => {
    const places = placeCells([
      cell('postingDate', 1),
      cell('isActive', 1, true),
    ]);
    expect(places.get('isActive')).toEqual({
      startHalf: false,
      dropWide: true,
      dropNarrow: true,
    });
  });

  it('leaves code beside name alone', () => {
    const places = placeCells([cell('code', 1), cell('name', 3)]);
    expect(places.get('name')?.startHalf).toBe(false);
  });
});
