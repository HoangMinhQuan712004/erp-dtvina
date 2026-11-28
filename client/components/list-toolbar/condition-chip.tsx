/**
 * The condition chip ("Khách hàng Công ty …", with its ×) is the one `DataTable` already draws, so there is a single
 * chip for a condition in the application: the name, the operator in muted words, the value in bold, a × to remove it,
 * a bar of the person's own focus ring. It is never a button. The list toolbar lists the chips in its own "applied" row.
 */
export { DataTableFilterChips as ConditionChips } from '#components/data-table/filter-popover';
