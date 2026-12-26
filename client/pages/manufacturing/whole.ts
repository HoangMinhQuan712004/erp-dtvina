/**
 * A need in a unit that counts whole things, as the store hands it out: up to the next whole one (`issueCap` on the
 * server). 5,04 tins with 5 out still waits for 1, and 1 carton out for 0,08 is not a surplus (#307).
 */
export const upToWhole = (
  qty: number,
  unit: Readonly<Record<string, unknown>> | undefined,
): number =>
  String(unit?.wholeNumber) === 'true' && qty > 0
    ? Math.ceil(Math.round(qty * 1000) / 1000)
    : qty;
