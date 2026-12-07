# A table line's details: sub-line, side panel, sheet (owner decision 2026-12-05)

Every table whose line has more than its columns show (a document's lines, a catalog's child table, any module built later) shows and edits the rest of the line in one of the ways below. The design, the inventory of the nine places that used the old strip, the references and the mockups are in [`docs/design/line-details.md`](../../docs/design/line-details.md) (mockup `docs/design/mockups/line-details.html`, shots `storage/ui-workflow/line-details/`).

This **replaces** the earlier rule "a line is edited in place, never in a dialog: a `--muted` strip opens under the row" (components.md, accounting document frame rule 4, `DocLines`, catalog lines). The owner judged the strip "không tối ưu": it pushed the next line away (a journal's Nợ and Có line no longer seen together), it reached 704px at 390 on a sales invoice, labels looked like values, and "Thu gọn" repeated the chevron. Never bring a row strip back.

## Owner 2026-12-07: the detail panel is a popup, not the right column

On PKT-2026-00725 the owner said "tôi cần làm popup thì sẽ hợp lý hơn là ghi thanh bên phải". This reverses the 2026-12-05 placement "right column, under the totals" (and the right-hand 24rem sheet from 640px to 64rem): **wherever this file says the detail panel stands in the right column or in a right sheet, it is now a popup (a centred dialog over the record)**. What the panel holds, its groups, its head, keyboard, errors, saving and performance stay as written below. The phone's bottom sheet under 640px stays (a bottom sheet is the phone's popup). The right column goes back to totals and properties only.

- Size: 40rem wide (never wider than the screen less 32px), at most 85% of the screen's height, head and foot fixed, body scrolls. Fields in two columns from 36rem of popup width, labels above (record-layout rule 23), one column below.
- Head: "Dòng 1 của 2" small and muted, the line's name whole (it wraps, never "…", record-layout rule 22), ↑ ↓ to move to the line before or after without closing, ✕.
- Foot: "Xong" with its key hint (Enter from the last field, Esc anywhere) closes it; a draft's values go into the document as typed and the document's own bar saves (no second save button). On an approved document the existing "Cập nhật" of the bar is the one way to save; the popup's foot shows it too when a field there changed.
- While open, the selected line stays framed in the table behind a light backdrop; closing returns focus to that line. A click on the backdrop closes like Esc (asking first if a field changed). It is one dialog over the record's drawer, never a dialog over another dialog: a picker inside it opens as a dropdown, not a second dialog.
- A refused save on a field only the popup holds opens the popup on that line with the error box on top and the cursor in the field.
- Catalog child tables (`LinesEditor`) follow the same popup from 640px instead of the right sheet.

## Which way, by what the line holds

Count only the fields not already in a column of the table, and only those with a value.

| The line's details are                                                            | Shown as                                                                                                                     | Pane ≥ 64rem                   | Pane < 64rem                                                                   |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------ |
| nothing (or every field empty)                                                    | nothing: no chevron, no click target                                                                                         | same                           | same                                                                           |
| read-only, 1 to 3 fields                                                          | a **sub-line**: small muted text under the line's name cell, always shown, no button ("Đối ứng: 33882 Tài khoản tạm đầu kỳ") | under the name cell            | in the card, under the name                                                    |
| read-only, 4 fields or more                                                       | the **detail panel**, reading only; a click on the line opens it                                                             | right column, under the totals | sheet                                                                          |
| at least one editable field (draft, or `allow_on_submit` on an approved document) | the **detail panel** with inputs                                                                                             | right column, under the totals | sheet: from the bottom under 640px, from the right (24rem) from 640px to 64rem |
| a background job's error                                                          | one short red line under the row; "Xem đầy đủ" opens the read-only panel (the full text scrolls)                             | same                           | same                                                                           |

**A table being edited has no sub-line under an input** (record-layout.md, "Ô tên dòng khi soạn": a line whose item is chosen shows its name as text, and a grey chip naming what identifies the line, e.g. source request or specification, may sit under that text; a new line with an empty picker has nothing under it) (owner 2026-12-05: "Nhóm mặt hàng: [smoke] Nhóm" under the item picker lifted it off the row's other inputs). On a draft the read-only texts of a line, one or many, are the panel's "Thông tin" group (`planDetails(details, { editing: true })`); the sub-line is for a table that is read. The line then has the ▸ and a click target even with only texts.

**The ▸ that opens a line's panel stands before the line's name, in the name cell, never at the end of the row** (owner 2026-12-06, third review of the draft table; record-layout.md rule 22). The last column of an editing table holds the bin only (faint, full on hover, always under a finger); the ▸'s slot is reserved on every line so names align.

Widths are the pane's (container queries), as everywhere in `DocumentFrame`, so a record in a narrow drawer gets the sheet.

## The detail panel

- **The right column scrolls on its own (2026-12-05).** From 64rem of pane the frame's right column (totals and the line panel) is its own scroll area beside the left one; opening a line scrolls it to the panel's head if the head is out of view, moving to another line keeps its scroll. See components.md, "The accounting document frame".
- One panel for the one selected line, drawn once (not one per row), in the right column the frame already has, under the totals block. The table keeps its columns and its column lines; nothing is inserted between rows, so the neighbouring lines stay in view.
- The selected line is framed on all four sides in the primary colour with an `--accent` fill (never a one-side border) and `aria-selected`. A click on another line moves the panel to it without closing.
- Head: "Dòng 1 của 2", the line's name, ↑ ↓ (phone: ‹ ›) to move line, ✕ to close.
- Body in titled groups, never mixed: "Sửa được" (draft) or "Sửa được sau khi duyệt" (approved), then "Thông tin" (read-only). Labels are always small and muted, values always normal text. A field already shown in a column is not repeated.
- A viewer who may not edit sees every field as text under "Thông tin", no input, no button; only on an approved document whose `allow_on_submit` fields that role may not change, one line says "Chứng từ đã duyệt, bạn không sửa được".
- Saving: a draft's panel edits the document's own values and has no save button of its own ("Xong" closes it on a phone); the document's `DocBar` saves. On an approved document the one "Cập nhật" button is the existing `AllowUpdateBar` in the bar; a changed field has the changed-field frame and the line a bright "Đã sửa" chip until it is saved. No Undo after "Cập nhật" (ERPNext has none).
- A refused save keeps what was typed, puts the server's sentence in a four-side error box at the top of the panel, frames the field in red and focuses it; an error on a line selects that line and opens its panel (the old `openRowId` / `reveal` role).
- Keyboard: ↑ ↓ on a selected line moves the selection; Enter opens the panel and focuses its first input; Ctrl Enter opens and closes; Esc closes and returns focus to the line (asks first if a field there is changed and unsaved); Tab runs through the panel then to the bar. Ctrl D and Alt Delete still act on the selected line of a draft. The panel is `role="region"` named "Chi tiết dòng N".
- Phone sheet: at most 85% of the screen, a grab handle, head and foot fixed, body scrolls, one column, 44px controls, no keyboard popping up on open, swipe down or the backdrop closes (asking first if changed). Never a dialog on a dialog: the sheet is the document pane's own, not a second drawer.
- Performance: switching line changes the panel's data only; the table does not re-render its other rows (`cellDeps` / `RowSlot` stay). Under 100 ms per interaction ([performance.md](performance.md)). The line that is open is held by `useOpenRowControl` and passed as `openControl`, never as `useState` in the form: the form is not drawn by a choice of line. How it was found and measured: [performance.md](performance.md) "Browser" item 11.

## Where it is built

Built 2026-12-05 for the accounting documents (build 1) and the catalogs (`LinesEditor` / `LinesReadingTable`, build 2); moved from the right column and the right sheet to a popup 2026-12-07.

- `client/components/document-form/doc-line-details.tsx`: `DocDetail`, `planDetails` (the pure choice, tested), `DocSubline`, `DocDetailsHost` and `PanelBody`. `DocDetailsHost` is the one place that decides how the panel stands: a centred `Dialog` (`#components/ui/dialog`, 40rem, `max-h-[85dvh]`, `data-doc-detail-popup`) from 640px of screen, a bottom `Sheet` (`data-doc-detail-sheet`, grab handle) under it. Both draw the same `PanelBody`: fixed head, body scrolling on its own, fixed foot ("Xong", plus "Cập nhật" on an approved document while a field there is changed, through `DocDetailUpdateContext`, which `AllowOnSubmitProvider` fills with the bar's own save). The popup is a portal, so it does not depend on where the frame scrolls. A popup puts the cursor in its first input when it opens (or in the refused field when there is an `error`); the phone sheet only on Enter. The discard question is an `AlertDialog` over the popup; a picker inside is a dropdown.
- There is no right-column slot any more: `DocDetailSlotContext`, `useDocDetailSlot`, `useRevealDetail`, `PANEL_SIDE_FROM_PX`, `panelPlacement`, the `doc-detail-slot` element of the frame, of `RecordPage` and of the opening screen, and `RecordSlotNodes.detail` were removed. A screen that draws its own frame has nothing to provide. Tests: `tests/client/doc-line-details.test.tsx`, `two-column-scroll.test.tsx`.
- `DocLines` (`doc-lines.tsx`): `renderDetails(row, index) => DocDetail[] | null` replaces `renderExpansion`; `openRowId` / `onOpenRowChange` now mean "the framed line whose panel is open"; `onDiscardRow`, `detailsLocked`. The number of a line that has a panel is a button (`data-doc-select`): ↑ ↓ move, Enter opens and focuses the first input.

A table declares each cell of the line once, as a `DocDetail`:

```tsx
renderDetails={(row, index) => [
  // text: 1 to 3 of them are the sub-line "Đối ứng: 33882 …"; 4 or more go to the panel's "Thông tin"
  { key: 'againstAccount', label: t('…againstAccount'), kind: 'info', value: row.values.againstAccount },
  // an input on a draft: the panel's "Sửa được" (or its own `group`)
  { key: 'costCenter', label: '…', kind: 'edit', group: 'Tài khoản và thuế', node: <DocField …><DocControl …/></DocField> },
  // an input on an approved document: from `allowCellDetails(allow, 'accounts', {id, values}, labels, read)`
  ...allowCellDetails(allow, 'accounts', { id: row.key, values: row.values }, label, read),
  // a background job's failure: one red line under the name, "Xem đầy đủ" opens it whole
  { key: 'error', label: '', kind: 'error', value: row.values.traceback },
]}
onDiscardRow={(row) => allow?.discardRow('accounts', row.id)}
detailsLocked={Boolean(allow) && !allow?.canUpdate}
```

`DocLines` also takes `rowTitle(row, index)`: the line's own name, the head of its panel. It is never "Dòng 1": an invoice's line is the item's name, a journal's the account's number and name ("1121 Tiền gửi ngân hàng Vietcombank"), a tax line the tax account, a payment's reference its document number. `rowLabel` stays the short name for button labels. A link a draft only holds as an id (an account just picked is not in the page's refs) is named by `useLinkTitles(refs, [{ field, value }])` in `client/pages/accounting/line-title.ts`, which reads each missing record once; `linkTitle` is the pure part.

On a phone card the arrow that opens the panel sits in the card's first row, beside the line number, and the card's bottom bar (amount, delete) is drawn only when it holds one of them: never a bar with only the arrow. A refused save whose error is on a field only the panel holds (no cell of the table is `aria-invalid`) makes `DocLines` open that line's panel by itself, once per new set of errors; an error on a cell the table shows stays on the cell.

A detail with an empty `info` value is dropped (so a line with nothing has no button). `edit` / `afterSubmit` are always counted. A cell already in a column is not declared again. The invoice form's `kit.detail(table, row, name, index, { group, readOnly })` and `kit.info(...)` build these from the type's description. `AllowOnSubmitProvider` takes `canUpdate` (`bundle.permissions.update`): without it the after-approval cells come back as `info` text and the panel says "Chứng từ đã duyệt, bạn không sửa được".

## Catalogs (`LinesEditor`, build 2)

`LinesEditor` and `LinesReadingTable` (every catalog child table: payment terms, asset categories, item taxes, price lists, tax and journal templates, dimensions, periods, maintenance…) use the shared parts above; one `panelKey` selects the line.

- What the panel holds (`panelCells`): the cells with no column on the line (`detailCells`: no `width`, or dropped by `drop`). A compact line (price list under 640px) has its name and second cell on the row, so the panel holds the first cell and those after the second (reading: only those after the second). A saved card of a `collapse` table is read as words, so its panel holds every cell. Editing the cells are `edit` details (`labelled`: label, control, its error); reading they are `info` text, planned by `planDetails` (one to three: sub-line under the first column or the card; four or more: panel from a click).
- Ways in: editing a wide row, the `PanelRightOpen` button at the end of the row (`data-part="details"`, `aria-label` "Chi tiết dòng N"); a compact line, its name; **a card** (narrow pane), the whole card (a touch on an input, button, link or label excepted; `tabIndex=0`, Enter opens) plus the small `ChevronRight` button in the card's first row. A card has **no button row of its own** ("Sửa dòng" / "Mở chi tiết dòng" were removed 2026-12-05 after the owner rejected them) and the line's ⋮ menu has no "Mở chi tiết dòng". The first row is the number, the spec's `summary` beside it (never a row of its own under "Dòng N"), the arrow, the menu. A closed (`collapse`) card draws only labels that have a value; reading, the same. Reading a row or card, a click or Enter opens. The line is framed (outline plus `--accent`, `aria-selected` on the line, `data-selected` on a `DataTable` row).
- A new line of a compact table (price list under its `tableFrom`) opens **its panel only**; the first cell's item list is not opened as well, because a phone's picker is a bottom sheet and two sheets would stack ("không hộp trên hộp"). The person taps the cell in the panel.
- The frame of a selected row of a reading `DataTable` is drawn by the cells' inset shadows (`tr[data-selected] > td` in `styles.css`), not an outline on the `tr`: Chromium hid that behind the cells' backgrounds (only two corner ticks showed at 1920). A phone's picker opened from a cell in the details sheet hides that sheet while it is open (`html[data-phone-picker]` set by `CatalogPicker`, `data-doc-detail-sheet` on the sheet): never a sheet on a sheet. Measured at CPU x4 (staging, 390): the panel opens in about 85 ms (asset category) to 125 ms (five cells, two lines); at normal speed 20 to 65 ms.
- Where it stands: the same popup from 640px, the bottom sheet under it (2026-12-07; it was the right sheet of 24rem). The popup opens over the record drawer: one dialog over the drawer, never a dialog over a dialog (the discard question is the one allowed layer above it).
- A refusal (the server's "Giá trị này đã có", a rule) on a cell that is in the panel selects its line and opens the panel once per set of refusals (`hiddenProblems`), the sentence is in the error box on top, the field is red and has the cursor. Paging, search, paste, add, insert, duplicate, move and delete are unchanged; the panel has "Nhân dòng" and ‹ › over the lines that have a panel (the page turns to follow).
