/**
 * The band of required fields above a document's tabs (record-layout.md rules 37 and 38): as many fields to a row as the band's
 * width lets stand, never a count chosen from the number of fields. Every field is at least 12rem wide; a party or an account
 * (a name with its code or its KH/NCC switch) is at least 16rem. A row that has room left gives it to its fields equally, so
 * the row is always full. The band measures its OWN width (`@container/band`), so a document in a narrow drawer, on a page of
 * its own or in the create screen is laid out by the room it really has. Under 30rem every field has a line of its own
 * (rule 34).
 *
 * Use as `<div className={BAND_FRAME}><div className={BAND_ROW}>…fields…</div></div>`. The fields keep their DOM order, so the
 * Tab order is the order they are written in. A field is told apart by its `data-doc-field` name, which `DocField` sets, so the
 * screen does not mark its cells: add a party's or account's name to `BAND_WIDE` when a new type has one.
 *
 * Tailwind scans this file, so the class names below are written out whole, never built from pieces.
 */

/** The wrapper that names the band's container; put it around `BAND_ROW`. */
export const BAND_FRAME = '@container/band min-w-0';

/**
 * The row: wrapping flex (not a grid with a fixed count of columns), so a field's own minimum decides how many stand in a row.
 * A text field of the band (`userRemark`, the "Diễn giải") takes three shares to the others' one, so it is the wide box of the
 * row; it still grows only while the room is there.
 */
export const BAND_ROW = [
  'flex min-w-0 flex-wrap gap-x-4 gap-y-3',
  '[&>*]:min-w-0 [&>*]:grow [&>*]:basis-full',
  '@min-[30rem]/band:[&>*]:min-w-48 @min-[30rem]/band:[&>*]:basis-48',
  // A party or an account: 16rem.
  '@min-[30rem]/band:[&>[data-doc-field=party]]:min-w-64 @min-[30rem]/band:[&>[data-doc-field=party]]:basis-64',
  '@min-[30rem]/band:[&>[data-doc-field=customer]]:min-w-64 @min-[30rem]/band:[&>[data-doc-field=customer]]:basis-64',
  '@min-[30rem]/band:[&>[data-doc-field=supplier]]:min-w-64 @min-[30rem]/band:[&>[data-doc-field=supplier]]:basis-64',
  '@min-[30rem]/band:[&>[data-doc-field=paidFrom]]:min-w-64 @min-[30rem]/band:[&>[data-doc-field=paidFrom]]:basis-64',
  '@min-[30rem]/band:[&>[data-doc-field=paidTo]]:min-w-64 @min-[30rem]/band:[&>[data-doc-field=paidTo]]:basis-64',
  // The free text of the band.
  '@min-[30rem]/band:[&>[data-doc-field=userRemark]]:min-w-64 @min-[30rem]/band:[&>[data-doc-field=userRemark]]:grow-[3]',
  '[&_label]:whitespace-nowrap',
].join(' ');
