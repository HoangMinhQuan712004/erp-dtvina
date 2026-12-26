# Short forms: the entry and view screens of a project with `fullEntry` off (owner 2026-12-22)

One frame for every screen where a record of Bán hàng, Mua hàng, Kho, Tài sản or Sản xuất is typed or read in the short edition. The owner rejected the earlier screens as "không chỉn chu và đồng nhất": no screen has its own layout, size, colour or gap.

## Scope and rank

- It holds when `useFeatureOff('fullEntry')` is true, in those five modules. There it wins over [record-layout.md](record-layout.md), [components.md](components.md), [record-page.md](record-page.md) and [line-details.md](line-details.md); what this file does not speak of still follows them.
- The full edition, every accounting screen, lists, reports and settings pages keep the other files. A screen shared by both editions branches on the switch and leaves the full branch as it is.
- Comments, Nhật ký and "no Tệp đính kèm" hold for every record in both editions: [record-page.md](record-page.md).
- The approved mocks and briefs are in `storage/ui-workflow/qt-bo-o/` (`mb-moi-*` entry, `xem-*` view, `sx-moi-*` manufacturing, `mau-*` stock, assets and catalogs, `de-bai-*.md`). A mock decides which boxes, order and states a screen has; this file decides how they look. The purple numbers on a mock are notes, never drawn. The operation diagram and the worker's phone screens follow their own mocks.
- Fields, rules, permissions, server commands and calculations are not changed by the frame.

## Never dropped on the way

- **Column settings stay on every table, entry and view alike**: show and hide, order, width, pin, "Về mặc định", dragging a column's edge, the settings button at the right end of the head row, kept per person (`/api/me/tableSettings/:tableId`). A table that cannot offer them is not finished. The widths and pins below are only what a person starts from; one who set a width keeps it. The item and the required columns cannot be hidden, and a hidden column is seen again only by showing it in the settings, since a line has no panel here. Cards (under 640px) have no settings and show every field. Money a person may not see is missing from the list of columns too.
- **Anything the old screen had and the mock has no place for** (a field, tab, button, ⋯ command, notice, figure) is kept in ⋯ or in the facts block and reported; it is left out only when the brief names it as dropped. List what the old screen has, in every state, before redoing it.
- No field or button is added that the mock does not have.

## The entry frame

Built with `client/components/short-form/`. A missing piece is added to that folder, never copied into a screen.

```tsx
<ShortForm
  strip={errors.length ? <DocErrorStrip errors={errors} /> : undefined}
  left={<>
    <ShortParty field label required id name control sub onClear clearLabel error>{<ShortLink label>…</ShortLink>}</ShortParty>
    <ShortAmount …/>                       {/* money forms only */}
    <ShortFacts><ShortFact name label htmlFor required error secondary>control</ShortFact><ShortMore summary /></ShortFacts>
    <ShortSwitch label checked onCheckedChange>facts shown while on</ShortSwitch>
  </>}
  bar={<DocBar … send sendInline primary={{ label: 'Lưu nháp', shortcut: 'Ctrl S' }} />}
>
  <ShortToolbar title count tabs>{scan box, "Lấy từ…"}</ShortToolbar>
  <ShortNotices items={[{ key, tone: 'warn' | 'danger' | 'info', title, text, actions, slot }]} />
  <ShortTable><DocLines short mode='edit' … /></ShortTable>
  <ShortChoices label value options onChange stacked />
  <ShortPlan lead='Xác nhận thì máy lập'>…</ShortPlan>
  <ShortTotals slot cells={[{ key, label, value, control, muted }]} middle after total={{ key, label, value }} />
</ShortForm>
```

- **Left column**: 372px, a very light grey ground, 22px at the sides, blocks 16px apart, each block framed. Order: party card (customer, supplier or source document), big amount (receipts and payments only), facts, switches. A material request puts its purpose first (`ShortChoices stacked`) in place of the party.
- **Party card**: coloured initials, label, name in two lines at most, a sub-line; under a rule, the credit bar or the linked documents. No credit limit: no bar.
- **Facts**: one row each, 46px high, the label 122px at the left, the value beside it, the calendar or arrow at the far right. A value is one line, cut, and whole on hover. An empty box says what applies in faint words ("Theo địa chỉ của khách"), never a dash or a dashed box. There is no band of fields over the tabs.
- **Right column**, 24px at the sides, blocks 16px apart: the 40px toolbar row (the table's name and count at the left, or the choice tabs of a money form; the scan box, then "Lấy từ…" at the right), notices, table, choices, the line "Xác nhận thì máy lập", totals.
- Controls inside `ShortFact` and `ShortParty` lose their box by CSS, so pass them as usual. A box outside those and outside the table keeps the app's normal frame. A time beside a date is wrapped in `<span data-short-time>`.
- **Foot**: "Bỏ thay đổi" (Esc), "Lưu nháp" (Ctrl S), then the main button ("Xác nhận", "Xác nhận thu", "Xác nhận trả", "Xác nhận hoàn tiền"; permission and approval flow as before). It is there from the moment a document form opens and sits on the drawer's bottom at every width, an empty form included. A count, stock entry or transfer has a sentence that is not money at its left ("3 tài sản đổi nơi đặt").
- "Xác nhận" saves and submits in one press. Refused, the draft is kept, the reason is shown, and pressing again never makes a second record.
- A draft opens this form, with its Bình luận and Nhật ký tabs, never a read-only screen first. Someone who may not edit gets the view.
- A box of the left column that can be chosen from always shows its arrow (a date its calendar), on desktop and phone alike; a locked one shows none and reads as text (#301).

## The view frame

The same two columns, blocks, table look and totals strip.

- **Head, left**: expand, the type's icon, the code as `h1`, the type's name, ONE status chip. A catalog record and an asset have the name as `h1` and the code after it.
- **Head, right**: ‹ ›, ⋯, "In", "Tạo", the mock's side buttons, one main button, close. The main button is the next thing to do by state and permission, from the same condition its command already uses; when that is done or not allowed, the next allowed one takes its place, and with nothing left there is none. A count, an asset movement and a supplier payment then have "In" as the main button. "Tạo" lists only what can be made now and is hidden when that is nothing. ⋯ keeps every other command. Short of room, side buttons move into ⋯; the main button always shows.
- **Left column**: party card or picture, the big figure, read-only facts, then the people block.
- **Right column**: tabs with counts, progress strip, table, totals strip. No foot while reading; only on a phone do the total and the head's buttons stand at the bottom.
- **Tabs**: the main content, "Trả tiền" or "Thu tiền", "Sổ kho", "Chứng từ", "Bình luận", "Nhật ký". The open tab stays in the page's address; an old address of a merged tab opens the tab that took it in. The first tab comes with the opening request; the others load when pressed.
- Waiting for approval, sent back, cancelled, closed or paused: every notice and approval button stands right under the tabs, in the notice style below.
- Delivered, received, billed and paid are told by the progress strip, not by more chips in the head.
- Figures of progress come from the server's own fields, never summed in the browser.

## Tables

- The entry table is `DocLines short`; a table that is read is `DataTable`. Head row 40px, rows 62px, thin column lines. Lists and tables outside the frame keep 30px and 32px.
- **Every field of a line is a column**, typing or reading: no ▸, popup, side panel or strip. Rarely used columns stand at the right and are reached by scrolling sideways.
- **A cell has no box of its own.** White: can be edited. Light grey: worked out, read only or not applying ("Lô" of an item without lots); the grey is the sign, no padlock. Being typed in: a 2px primary frame filling the cell. Wrong: a red frame filling the cell, the sentence as usual. A cell that can be edited tints lightly on hover; the empty last line is white. Tokens only, told apart in light and dark. A table that is only read is white throughout.
- **Standing still**: "#", the item and the last column stay while the rest scrolls sideways, columns a person pins stay after them, and there is NO shadow at their edge.
- **One name, one width, on every form**: `SHORT_WIDTH` in `client/components/short-form/widths.ts`, the item taking what is left (at least 210px). A form that needs a new column adds its width there, counts, movements and manufacturing included. Pairs named differently by the mocks ("Kho lấy riêng", "Kho nhận riêng", "Kho xuất riêng", "Kho nhập riêng") have the same width (`own`).
- **Column order**: item, what is left from the source document, the quantity typed, ĐVT, Đơn giá, CK %, Thuế, Thành tiền, Tiền thuế, stock and last price, Lô, the line's own warehouse, date and supplier, the rarely used ones. The mock wins where it differs. Số lượng and ĐVT are always two columns.
- **Item cell**: `ShortItem`, a 42px picture (the item kind's default one when it has none), the name on one line, then the description or the faint "Thêm mô tả" (not on receipts and return forms). A plain name carries `data-short-item-name` and a `title`. The picture is the item's own, never a comment's file.
- **The table takes the height left and scrolls inside its frame.** At 1440x900 the totals strip and the foot are always in view; the drawer does not scroll; the left column scrolls on its own when long. A wheel over a table that has reached its end is never stuck.
- `DocLines short` implies `detailsAsColumns`. A column of role `rate` is not widened. The head of a required column has no extra mark. `onDuplicate` with `onRemove` draws copy and bin (72px), the bin alone takes 48px. Money columns that start hidden stay hidden until the column settings show them (`hiddenStayHidden`).

## Notices, choices, totals, colours

- **Notices** have one look, in one box coloured by the most serious: amber reminds, red blocks, light blue informs. One line each, the bold sentence first, the explanation after; the buttons that solve it are under it in the same box.
- **Choices** are two equal cards side by side, 62px high: a dot, a bold name, one line of explanation.
- **Totals** are one strip 84px high under the table: parts divided by lines, label over figure, the last one big at the far right. A document without money has no strip (delivery note, receipt, material request); a delivery note being read has "Tiền hàng, chưa gồm thuế" for people who may see prices.
- **Progress strip**, right under the tabs: one box a step with its name, the linked document, how much is done, how much is left and a thin bar. Its amounts may repeat a figure of the table or the totals strip; nothing else may be printed twice.
- **Colours of a bar**, in the strip and in cells: green is complete, amber is still missing some, grey is nothing yet. Red is only for blocked, overdue, or stock at or under its minimum. The credit bar and summary bars stay `--primary`.
- Money is per permission: the server does not send it, and the screen draws no column, strip, tab or empty cell for it.

## Catalogs and centred boxes

- A catalog record is edited where it stands: no "Sửa" button. People who may edit type at once; others see words, not boxes. The bar "Đã sửa N ô, chưa lưu", "Bỏ thay đổi", "Lưu" appears after the first change.
- On the tab "Khai báo" the left column repeats no box that tab holds: big figures, contact and Phụ trách only. A customer and a supplier have "Gọi" and "Email" on a phone.
- Adding a group, customer, supplier, item, warehouse, location or asset is a centred box, not a drawer and not the two-column frame. One foot: "Huỷ (Esc)", the save button, and "Lưu và thêm tiếp" behind the split arrow. Quick add from a picker uses the same box.
- "Bảng giá" is one table of every item, with no record view: an edited price keeps a primary frame until saved, and it has its own "Nhật ký" tab and no "Bình luận".

## People

The last block of the view's left column: "Phụ trách" (changed in place), "Được giao", "Người tạo" with the date. A customer and an item have no "Người tạo". Who edited last is only in Nhật ký.

## Widths and the phone

By the width of the pane, not of the screen (container queries in `short-form.css`):

| Pane       | Layout                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------ |
| ≥ 1180px   | two columns, left 372px                                                                          |
| 900–1179px | two columns, left 300px                                                                          |
| 640–899px  | the left column on top with its blocks in two columns, then the table; the screen scrolls as one |
| < 640px    | the phone layout                                                                                 |

- **Phone, entry**: a compact card per line that opens on a touch to every box (`shortCardColumns` says what shows before; default `qty`, `rate`, `amount`), secondary facts behind "Thông tin khác" (`secondary`, `ShortMore`), total and buttons at the bottom.
- **Phone, view**: back, code and ⋯ on the first row, the chip on the second; the party card; a row "Thông tin…" that opens to all facts; the progress strip as 2x2; tabs that scroll sideways; a card per line that opens to every field; total and buttons at the bottom.
- **The unit stays apart from the quantity.** On a closed card it is small muted text beside the number, never part of the figure typed ("1 Bộ", as the mocks draw it); an opened card has "Số lượng" and "ĐVT" as two boxes. Touch targets are at least 44px; boxes typed in have 16px text. No sideways scroll outside the table and the tabs.
- Numbers use the device's own keypad (`inputMode`), never a drawn one.

## Keyboard

- The cursor starts in the first box to choose. Tab goes to the next cell. **Enter goes to the same column of the next line**; `DocLines enterFlow` declares the fast entry of a type instead (item, quantity, price, new line). A figure box reached by Enter selects its content.
- Exceptions: after a scan the cursor stays in the scan box, Tab jumps to the quantity just scanned and Enter there returns to the scan box; in a count, Enter in "Số đếm" goes to the next line not counted yet.
- Ctrl S saves the draft, Esc asks first when something changed. A missing required box takes the cursor, its error right under it. The box being typed in has an accessible name.

## Sizes

- **Text**: the app's scale only, 11, 12, 13, 14, 15, 16, 20 and 28px. 12 for labels, column heads and the line under a name; 13 for counts and hints; 14 for values, cells and buttons; 16 for the toolbar title, the party's name and the strip's figures; 28 for the big amount and the last total (20 where the strip has no room).
- **Heights the owner approved, only inside the frame**: button 40, fact row 46, table head 40, table row 62, choice card 62, totals strip 84, left column's side padding 22. Everything outside the frame stays at 32px controls. No other height joins this list without his approval.
- Rounded corners of 12 to 15px are for blocks, never buttons. No pill buttons, no "·" between facts, no border on one side of a card, no column shadow.

## Wiring a form

- Copy Báo giá (`client/pages/sales/selling/fields.tsx`, the `framed` branch) or Trả hàng nhà cung cấp (`client/pages/purchasing/return/form.tsx`, the `oneDate` branch).
- A form made through `PurchaseCreateDrawer`: add its type to `SHORT_FRAME_TYPES` (`client/components/short-line-drawer.ts`) and its title to `shortForms.titles`; the confirm button's words come from the type description's `submitLabel`. A type with a line table also joins `SHORT_LINE_TYPES`, which gives its drawer 95% of the screen, at most 100rem.
- The per-type columns and rules: Đơn mua `client/pages/purchasing/order/order-short.ts`; Phiếu nhận `client/pages/purchasing/receipt/receipt-short.tsx` and `receipt-short-model.ts` (the reason is typed only once something is rejected, then required; an empty warehouse follows "Kho nhận chung"; opened from an order, Enter steps down "Số đạt" through `NumberCell column`); Đơn bán and Phiếu giao `order-short.tsx`, `delivery-short.tsx` and `delivery-short-model.ts` in `client/pages/sales/selling/`. The two "Lấy từ…" pickers there share `take-choices.tsx`.
- The add boxes: `party-short.tsx` (supplier and customer) and `item-short-dialog.tsx` in `client/pages/catalogs/`.
- A tax chosen on a line of a document without that tax adds its row (server `withItemTaxRows`, preview `client/components/document-form/item-tax-rows.ts`, as ERPNext).
- Speed: one request for the opening of a view, nothing asked per line, a record of 50 lines open in under a second ([performance.md](performance.md)).

## Price table, group box, buying price (2026-12-23)

- `sales/price-lists` is one table over `settings.buyingPriceList` and `settings.sellingPriceList` (`client/pages/catalogs/price-board/`, `server/catalogs/price-board.ts`, `/api/priceBoard`). It adds no price rule. Price list pages, "Thêm bảng giá" in pickers and `price-lists/new` lead back to it. The buying side follows the `cost` group, the selling side `price`. A project of short forms hides the two settings, so an empty one falls back to the standard list of the default data (else the only list in use), and the first price saved writes it into the settings.
- Item, customer and supplier groups are added, edited and picker-added in one box (`client/pages/catalogs/group-dialog/`); their fields read "Thuộc nhóm" and "Có nhóm con bên trong" (`lib/visible-type.ts`).
- The buying price fills on choosing the item from `GET /api/purchasing/linePrices` (`server/purchasing/list-price.ts`, the same functions the order and receipt saves use). Change the rule there, never in a form.

## Checking a screen

- Measure at 1440, 1024, 768 and 390: the foot's bottom on the drawer's bottom (2px at most), nothing wider than the screen outside the table, rows 62, head 40, strip 84, equal widths of equally named columns between forms, no cut text without its whole text on hover, the strip in view at 1440x900, the wheel never stuck.
- Open these states. Entry: empty, 3 lines, 25 lines, a refused save, each case the brief names (from a source document, short of stock, a return with money only). View: draft, just submitted, half done, done, cancelled, waiting for approval. Each also as someone who may not see prices and someone who may only read; light and dark.
- Use the column settings on every table: hide, order, drag, pin, "Về mặc định", reload.
- Compare with the mock state by state, two pictures side by side, before calling it a match.
- `scripts/ui-audit` still has to show 0 errors. A short frame is known by `data-short-form` and is measured with the numbers of this file. A finding that asks it for 32px rows, a 30px head, or rules 37 and 38 of [record-layout.md](record-layout.md) is wrong: correct the check, not the screen.

## The tax box of the totals sets every line (#191, 2026-12-25)

- `#components/short-form/quick-tax` draws it on quotation, sales order, sales invoice, purchase order and purchase invoice
  (a delivery note's short form has no totals strip with tax). It lists the line's own `itemTaxTemplate` levels, 10/8/5/0%
  then the three that are not a rate; picking one writes every line with an item, clearing empties them and drops the
  document's template. Its words come from the lines ("8% cả đơn", "Theo từng dòng", "Chưa chọn thuế"), never from
  `taxesAndCharges`. The full form keeps the template picker.
- Opening a document writes nothing. "Đã đổi N dòng… Hoàn tác" stands above the box, after the card's title when that is above the box too (a 56px strip cuts off anything under the box), out of the flow, and N counts only lines naming an item: the box and the tax
  figure never move.
- A line nothing taxes says "Chọn thuế"; one taxed by the document's template shows that rate.
- A short document's drawer cannot be narrowed below its two columns (1182px) on a screen that gives them: a kept
  narrower width is raised to it (`drawer-resize.tsx`).
- A price typed below the list price is not a discount (#302): a line shows "CK %" and "CK mỗi đơn vị" only for a discount with a percentage; otherwise both are blank, never 0.
