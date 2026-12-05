# A table line's details: sub-line, side panel, sheet (owner decision 2026-12-05)

Every table whose line has more than its columns show (a document's lines, a catalog's child table, any module built later) shows and edits the rest of the line in one of the ways below. The design, the inventory of the nine places that used the old strip, the references and the mockups are in [`docs/design/line-details.md`](../../docs/design/line-details.md) (mockup `docs/design/mockups/line-details.html`, shots `storage/ui-workflow/line-details/`).

This **replaces** the earlier rule "a line is edited in place, never in a dialog: a `--muted` strip opens under the row" (components.md, accounting document frame rule 4, `DocLines`, catalog lines). The owner judged the strip "không tối ưu": it pushed the next line away (a journal's Nợ and Có line no longer seen together), it reached 704px at 390 on a sales invoice, labels looked like values, and "Thu gọn" repeated the chevron. Never bring a row strip back.

## Which way, by what the line holds

Count only the fields not already in a column of the table, and only those with a value.

| The line's details are                                                            | Shown as                                                                                                                     | Pane ≥ 64rem                   | Pane < 64rem                                                                   |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------ |
| nothing (or every field empty)                                                    | nothing: no chevron, no click target                                                                                         | same                           | same                                                                           |
| read-only, 1 to 3 fields                                                          | a **sub-line**: small muted text under the line's name cell, always shown, no button ("Đối ứng: 33882 Tài khoản tạm đầu kỳ") | under the name cell            | in the card, under the name                                                    |
| read-only, 4 fields or more                                                       | the **detail panel**, reading only; a click on the line opens it                                                             | right column, under the totals | sheet                                                                          |
| at least one editable field (draft, or `allow_on_submit` on an approved document) | the **detail panel** with inputs                                                                                             | right column, under the totals | sheet: from the bottom under 640px, from the right (24rem) from 640px to 64rem |
| a background job's error                                                          | one short red line under the row; "Xem đầy đủ" opens the read-only panel (the full text scrolls)                             | same                           | same                                                                           |

Widths are the pane's (container queries), as everywhere in `DocumentFrame`, so a record in a narrow drawer gets the sheet.

## The detail panel

- One panel for the one selected line, drawn once (not one per row), in the right column the frame already has, under the totals block. The table keeps its columns and its column lines; nothing is inserted between rows, so the neighbouring lines stay in view.
- The selected line is framed on all four sides in the primary colour with an `--accent` fill (never a one-side border) and `aria-selected`. A click on another line moves the panel to it without closing.
- Head: "Dòng 1 của 2", the line's name, ↑ ↓ (phone: ‹ ›) to move line, ✕ to close.
- Body in titled groups, never mixed: "Sửa được" (draft) or "Sửa được sau khi duyệt" (approved), then "Thông tin" (read-only). Labels are always small and muted, values always normal text. A field already shown in a column is not repeated.
- A viewer who may not edit sees every field as text under "Thông tin", no input, no button; only on an approved document whose `allow_on_submit` fields that role may not change, one line says "Chứng từ đã duyệt, bạn không sửa được".
- Saving: a draft's panel edits the document's own values and has no save button of its own ("Xong" closes it on a phone); the document's `DocBar` saves. On an approved document the one "Cập nhật" button is the existing `AllowUpdateBar` in the bar; a changed field has the changed-field frame and the line a bright "Đã sửa" chip until it is saved. No Undo after "Cập nhật" (ERPNext has none).
- A refused save keeps what was typed, puts the server's sentence in a four-side error box at the top of the panel, frames the field in red and focuses it; an error on a line selects that line and opens its panel (the old `openRowId` / `reveal` role).
- Keyboard: ↑ ↓ on a selected line moves the selection; Enter opens the panel and focuses its first input; Ctrl Enter opens and closes; Esc closes and returns focus to the line (asks first if a field there is changed and unsaved); Tab runs through the panel then to the bar. Ctrl D and Alt Delete still act on the selected line of a draft. The panel is `role="region"` named "Chi tiết dòng N".
- Phone sheet: at most 85% of the screen, a grab handle, head and foot fixed, body scrolls, one column, 44px controls, no keyboard popping up on open, swipe down or the backdrop closes (asking first if changed). Never a dialog on a dialog: the sheet is the document pane's own, not a second drawer.
- Performance: switching line changes the panel's data only; the table does not re-render its other rows (`cellDeps` / `RowSlot` stay). Under 100 ms per interaction ([performance.md](performance.md)).

## Where it is built

One shared component for both tables: `DocLines` (`client/components/document-form/`) for every accounting document line table, and `LinesEditor` / `LinesReadingTable` (`client/pages/catalogs/`) for catalog child tables, which drop their two-level "Mở đủ ô" / "Mở chi tiết dòng" and the reading panel under the table (`lines-line-panel`). A new module's line table uses the same component and declares, per field, whether it is a column, a sub-line field, a panel field, editable, or `allow_on_submit`; it never draws its own expansion.
