/**
 * The terms of a Terms and Conditions record put into an invoice (`get_terms_and_conditions`, terms_and_conditions.py:42). ERPNext renders
 * the text with Jinja; the app supports only `{{ field }}` places, filled from the invoice's header read under ERPNext's snake_case names,
 * and a name the invoice does not have stays as written. The server renders the same way (`server/accounting/terms.ts`).
 */
const snake = (name: string): string =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

export function renderTermsText(
  template: string,
  header: Readonly<Record<string, string>>,
): string {
  const values = new Map<string, string>();
  for (const [key, value] of Object.entries(header))
    if (value !== '') values.set(snake(key), value);
  return template.replace(
    /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/gu,
    (whole, name: string) => values.get(name) ?? whole,
  );
}
