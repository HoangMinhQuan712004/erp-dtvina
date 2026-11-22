import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/*
 * Drives the advanced filter as a person does (docs/design/table.md, "Lọc nâng cao", redone 2026-11-22): "Filter" on
 * the toolbar opens the list of fields, a field opens its editor in the same popover, and each applied condition is a
 * chip under the toolbar that opens its own editor.
 */

type User = ReturnType<typeof userEvent.setup>;

// The field and value lists are cmdk lists, which measure themselves and scroll the active row into view; jsdom has
// neither. Set once, outside `vi.stubGlobal`, so a test's `unstubAllGlobals` keeps them.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
Element.prototype.scrollIntoView ??= () => undefined;

/** Opens "Filter", picks `field` and returns its editor (the popover, a dialog named "Filter by <field>"). */
export async function addFilter(
  field: string,
  user: User = userEvent.setup(),
): Promise<HTMLElement> {
  await user.click(screen.getAllByRole('button', { name: 'Filter' })[0]!);
  await screen.findByRole('dialog', { name: 'Add a filter' });
  await user.click(await screen.findByRole('option', { name: field }));
  return screen.findByRole('dialog', { name: `Filter by ${field}` });
}

/** The chips of the applied conditions, by their text; empty when the row is not there. */
export function chipTexts(): string[] {
  const list = screen.queryByRole('list', { name: 'Filters in use' });
  if (!list) return [];
  return [...list.querySelectorAll('[data-slot="data-table-filter-chip"]')].map(
    (chip) => chip.textContent?.trim() ?? '',
  );
}

/** Opens the chip whose condition matches `name` and returns its editor. */
export async function openChip(
  name: string | RegExp,
  user: User = userEvent.setup(),
): Promise<HTMLElement> {
  const label =
    typeof name === 'string'
      ? `Change filter: ${name}`
      : new RegExp(`^Change filter: .*${name.source}`, name.flags);
  await user.click(screen.getByRole('button', { name: label }));
  return screen.findByRole('dialog', { name: /^Filter by / });
}

/** The editor's value list, to tick options in. */
export function valueList(editor: HTMLElement): HTMLElement {
  return within(editor).getByRole('listbox');
}
