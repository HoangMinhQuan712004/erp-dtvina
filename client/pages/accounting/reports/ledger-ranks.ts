/**
 * The `autoHide` rank of the two columns that tell the rows apart (docs/design/table.md, "Cột ưu tiên"); none means the
 * column never leaves by width. The account of a general ledger and the party of a party ledger stay unless the filter names
 * exactly one of them: with several, a row without them does not say whose it is, so the remarks shrink and leave first.
 */
export function distinguishingRanks(
  kind: 'generalLedger' | 'partyLedger',
  chosen: { readonly accounts: number; readonly parties: number } | undefined,
): {
  readonly account: number | undefined;
  readonly party: number | undefined;
} {
  return {
    account: kind === 'generalLedger' && chosen?.accounts !== 1 ? undefined : 3,
    party: kind === 'partyLedger' && chosen?.parties !== 1 ? undefined : 2,
  };
}
