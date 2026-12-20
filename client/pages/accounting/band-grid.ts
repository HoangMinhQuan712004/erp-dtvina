/**
 * The band of required fields above a document's tabs (record-layout.md rules 37 and 38): as many fields to a row as the band's
 * width lets stand, never a count chosen from the number of fields. Every field is at least 12rem wide; a party or an account
 * (a name with its code or its KH/NCC switch) is at least 14rem and takes the room left over, so its name stays on few lines. The
 * band measures its OWN width (`@container/band`), so a document in a narrow drawer, on a page of its own or in the create screen
 * is laid out by the room it really has. Under 30rem every field has a line of its own (rule 34).
 *
 * Use as `<div className={BAND_FRAME}><div className={BAND_ROW}>…fields…</div></div>`. The fields keep their DOM order, so the
 * Tab order is the order they are written in. A field is told apart by its `data-doc-field` name, which `DocField` sets, so the
 * screen does not mark its cells: a new type whose band has a party or an account adds its field's name to `BAND_ROW`.
 *
 * Why 14rem and not 16rem for a party: a record at 1440 has 68.9rem of band; a payment's five fields (type, party, date,
 * account, amount) need 12 + 14 + 12 + 14 + 12 = 64rem and four gaps of 1rem = 68rem, so they stand in ONE row; at 16rem they
 * would need 72rem and break into two (measured 2026-12-08, `storage/ui-workflow/tallbody-band/`).
 *
 * Tailwind scans this file, so every class below is written out whole, never built from pieces.
 */

/** The wrapper that names the band's container; put it around `BAND_ROW`. */
export const BAND_FRAME = '@container/band min-w-0';

/**
 * A cell that wraps a party or an account in a wrapper of its own (so the field has no `data-doc-field` as the row's direct child)
 * carries `data-band-wide`.
 */

/**
 * The row: wrapping flex (not a grid with a fixed count of columns), so a field's own minimum decides how many stand in a row.
 * A plain field is 12rem at least and 22rem at most (an orphan on the last row does not stretch across the band); a party or an
 * account has no cap and three shares of the room left over; the free text of the band (`userRemark`, "Diễn giải") has no cap.
 */
export const BAND_ROW = [
  'flex min-w-0 flex-wrap gap-x-4 gap-y-3',
  '[&>*]:min-w-0 [&>*]:grow [&>*]:basis-full',
  '@min-[30rem]/band:[&>*]:min-w-48 @min-[30rem]/band:[&>*]:max-w-[22rem] @min-[30rem]/band:[&>*]:basis-48',
  '@min-[30rem]/band:[&>[data-band-wide]]:min-w-56 @min-[30rem]/band:[&>[data-band-wide]]:max-w-none @min-[30rem]/band:[&>[data-band-wide]]:basis-56 @min-[30rem]/band:[&>[data-band-wide]]:grow-[3]',
  '@min-[30rem]/band:[&>[data-doc-field=party]]:min-w-56 @min-[30rem]/band:[&>[data-doc-field=party]]:max-w-none @min-[30rem]/band:[&>[data-doc-field=party]]:basis-56 @min-[30rem]/band:[&>[data-doc-field=party]]:grow-[3]',
  '@min-[30rem]/band:[&>[data-doc-field=paidFrom]]:min-w-56 @min-[30rem]/band:[&>[data-doc-field=paidFrom]]:max-w-none @min-[30rem]/band:[&>[data-doc-field=paidFrom]]:basis-56 @min-[30rem]/band:[&>[data-doc-field=paidFrom]]:grow-[3]',
  '@min-[30rem]/band:[&>[data-doc-field=paidTo]]:min-w-56 @min-[30rem]/band:[&>[data-doc-field=paidTo]]:max-w-none @min-[30rem]/band:[&>[data-doc-field=paidTo]]:basis-56 @min-[30rem]/band:[&>[data-doc-field=paidTo]]:grow-[3]',
  // A customer (Bán hàng): about twice a plain field, so a company name shows whole at 1440 and 1024 (rule 22).
  '@min-[30rem]/band:[&>[data-doc-field=customer]]:min-w-64 @min-[30rem]/band:[&>[data-doc-field=customer]]:max-w-none @min-[30rem]/band:[&>[data-doc-field=customer]]:basis-64 @min-[30rem]/band:[&>[data-doc-field=customer]]:grow-[3]',
  '@min-[30rem]/band:[&>[data-doc-field=userRemark]]:min-w-64 @min-[30rem]/band:[&>[data-doc-field=userRemark]]:max-w-none @min-[30rem]/band:[&>[data-doc-field=userRemark]]:grow-[3]',
  '[&_label]:whitespace-nowrap',
].join(' ');
