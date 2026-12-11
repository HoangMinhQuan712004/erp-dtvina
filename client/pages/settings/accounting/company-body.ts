import type { Draft } from './use-form.js';

/** The body of `PUT accounting/company` for the fields of a draft: an emptied field is `null`, the credit limit a number. */
export function companyBody(draft: Draft): Record<string, unknown> {
  const json: Record<string, unknown> = {};
  for (const [name, next] of Object.entries(draft)) {
    if (name === 'creditLimit')
      json[name] = next === '' || next === null ? null : Number(next);
    else json[name] = next === '' ? null : next;
  }
  return json;
}
