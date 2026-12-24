/** "Thuế GTGT 8%" reads "8%" where the column or the total already says "Thuế" (mock hoa-don-ban). Other names stay. */
export function shortTaxName(name: string): string {
  // "10 %" stays on one line in a narrow column.
  return name
    .replace(/^Thuế GTGT (?:được khấu trừ )?(?=\d)/, '')
    .replace(/ %/g, '\u00a0%');
}
/** In a narrow cell the words every supplier starts with are dropped; the whole name stays on hover. */
export function shortCompanyName(name: string): string {
  return name.replace(/^(?:Công ty|Cty)\s+(?:TNHH(?:\s+(?:MTV|một thành viên))?|CP|Cổ phần)\s+/iu, '');
}
