# A record's screen: head, facts line, compact body, property column (owner rule 2026-12-05)

Every screen that shows one record (an accounting document, a catalog record, a user, a role, a unit, any module built later) follows these rules. The owner gave two reference screens of a purchase order (in the coordinator's session; their reading is in [docs/design/record-layout.md](../../docs/design/record-layout.md)) and ordered: "mấy cái thiết kế tốt nó là luật và chỉnh lại tất cả toàn bộ bên erp2". The detailed design, the field mapping per screen and the mockups are in [docs/design/record-layout.md](../../docs/design/record-layout.md) ([mockup](../../docs/design/mockups/record-layout.html)). Where an older rule in [components.md](components.md) or a design doc says otherwise (the `--accent` totals card, the green "Cân" block, the side column as cards, inputs always framed, a grid of head fields), this file wins.

## Head

1. **The code, then one chip per status dimension.** A record that has two independent states (received and paid, delivered and invoiced) shows two chips, each its own bright colour with a dot; never two chips for one fact, never a step path repeating a chip.
2. **One muted purpose line** under the code when the record has a title or remark that says what it is for. One sentence, no chaining of fragments with long dashes.
3. **One facts line**: the record's main facts as muted label + dark value pairs on one wrapping line (party, linked source records, the dates that matter). A linked record is a blue link; a record of another kind it serves (a production order, a project) is a coloured chip. No input grid in the head of a record being read.
4. **The next action stays a primary button in the head** (for example "Ghi nhận thanh toán" while unpaid). The reference had none; erp2 keeps it.

## Tabs

5. **A tab says its count** ("Thanh toán 2", "Lịch sử 5"). A tab whose count is 0 is muted (still reachable). Related records live in tabs so the main tab stays short.

## Left: the body

6. **Line tables are dense text, not boxes**: no input frame while reading; numbers right-aligned in tabular figures; thin vertical column lines; a ▸ before the line name opens its details ([line-details.md](line-details.md)). Editing a draft keeps the same density (see the design doc for how an input shows its frame).
7. **A derived cell says the meaning, not a zero**: "Đủ" in green when nothing is missing, a red figure when something is.
8. **Status filter chips above a table** (coloured dot and count, "Còn thiếu 1", "Đã đủ 0") only when the table has a real per-line status from ERPNext and enough lines to need it (6 or more). Never with one line.
9. Groups that used to be big folded cards (taxes, terms, accounting, more information) become compact sections or move to the right column; a group with nothing to show is not drawn.

## Right: the property column

10. **No cards.** The column is separated from the body by one thin vertical line and scrolls on its own. It holds titled groups ("Tiền", "Thanh toán", "Điều khoản", "Kế toán", "Liên quan"…), small muted titles.
11. **Each row is label left, value right**; figures right-aligned; the totals that matter (total, outstanding) one step larger and bold; the currency sign on every amount or on none, never on some.
12. **Progress is a thin bar under its row**, coloured by level (amber while partial, green when complete, red when overdue). Every progress of the same kind is drawn the same way (received and paid both get a bar).
13. **A deadline that is near or past is red** and says how many days it is past.
14. **A locked term shows a padlock and "đã duyệt"**; a deadline derived per delivery or per instalment is a small framed chip on its own row ("Đợt 1, nhận 29/10, hạn 25/12/2026").
15. **An editable empty field is a dashed inline box with a hint** ("Gõ số hợp đồng"), not a full-size empty input; on an approved document this is how an `allow_on_submit` field that is still empty shows.
16. **Long text is left-aligned under its label**, never right-aligned in the value column; a one-line value is right-aligned.

## Folds, files, comments, assignment (owner 2026-12-06; design: section 4c of the design doc)

24. **No big folded cards in the body of any screen.** The body holds the tab's main content (the lines). While a draft is being written, the tax lines are a plain titled section under the item lines. Every other group is a group of the property column. A required field is never inside anything folded.
25. **Files and comments are tabs with counts on every record screen**, in this order: main tab, business tabs, "Tệp đính kèm N", "Bình luận N", "Nhật ký N". They are never blocks at the foot of the body or of the property column. **"Được giao" is a row of the "Người" group** at the end of the property column, the same on documents, catalogs, users, roles and units.

## One fact once (applies everywhere)

17. **Every figure and every fact appears in exactly one place on the screen.** When two different facts are equal (total = received = outstanding), they are merged into one statement (a full bar and "Đủ", "Chưa trả gì") rather than the same number printed again. A calculation (tax = base × rate) is one row that opens to show its working, not a sentence, a table and a second table.
18. **A field that has no meaning in the record's state is not drawn**: an ERPNext field whose `depends_on` is false (for example `paid_amount` without `is_paid`), a zero that only restates another row, an empty optional field in a read view.
19. Two rows that say almost the same thing (a payment rule and a payment term restating it) are one row.

No ERPNext field is dropped: a field still exists, can be read where it means something and edited where ERPNext allows; it is only not repeated and not drawn when it means nothing. No button, flow or field ERPNext lacks is added (fields peculiar to the reference's trade, such as paper size, are not copied).

## Type, size and colour (measured on the owner's two reference screens, 2026-12-05; method and evidence in the design doc, section 2)

20. **Font: Inter, unchanged** (the reference is Inter; no new font package). **Sizes, px:** 12 (column heads, group titles, tab counts, chips, small lines), 13 (table cells, property rows), 14 (tabs, buttons, facts labels, section titles), 15 (purpose line, facts values), 16 bold (total rows), 20 bold, tracking -0.01em (record code and page titles). Muted text is 400, values 500. The one exception is the unread count on the bell, 10px inside its 16px bubble (coordinator 2026-12-06).
21. **Colour is the slate scale, set in the theme tokens for the whole app (`client/theme/themes/default.css` and `compact.css`, light and dark), never per screen.** Light: text `--foreground #0f172a`, muted text `--muted-foreground #5b6b82` (the measured `#64748b` is 4.34:1 on the muted fill, under AA, so it is one step darker; `tests/client/theme-contrast.test.ts` holds AA), muted fill `--muted`/`--secondary #f1f5f9`, `--table-head #f8fafc`, `--border #e2e8f0`, `--table-column-line #f1f5f9`, `--input #cbd5e1`, link and `--primary #1d4ed8`, `--accent #eff6ff`. Bars: `--bar-ok` (green tone), `--bar-partial` (orange tone), `--bar-late` (`--destructive`). Dark is derived, not measured: `--background #0b1120`, `--card`/`--popover #0f172a`, `--foreground #f1f5f9`, `--muted-foreground #94a3b8`, `--muted #1e293b`, `--border #263247`, `--primary #60a5fa`, `--table-head #131c31`, `--table-column-line #1a2438`. Tailwind: `bg-table-head`, `bg-table-column-line`, `bg-bar-ok|partial|late`. **Status chips keep their own bright colours and carry a 6 px dot** (`StatusBadge` sets `data-dot`, `dot={false}` turns it off; `ToneChip dot` for a tone that is a state; an identity chip has none). The sizes of rule 20 are the utilities `text-12`, `text-13`, `text-14`, `text-15`, `text-16`, `text-20` (`client/styles.css`, `@theme`).

## Tables (look only; every DataTable behaviour stays)

22. **Row 32 px (44 px by touch), head row 30 px (a head wraps to at most 2 lines, an empty column being as wide as its title on 2 lines; never 3 lines, never cut), a row taller than 32 px only when its own text wraps, never because a column was squeezed: a table that does not fit scrolls sideways (coordinator 2026-12-06), cell padding 10 px, cell text 13, head text 12/500 muted, lower case, frame radius 8 px with the 1 px border colour, thin column lines (kept), ▸ before a line's name when it opens details.** A cell that derives a meaning says it ("Đủ" green, a red shortfall, "Chưa tính" muted). A name wraps (up to 3 lines), never "…". Cutting is allowed only through `CutText` (an "…" and a tooltip with the whole text) and only in a picker's value, a tab, a property-group label and a long unit in a line card; text cut without "…", an "…" without the tooltip, a name in a table's name column, an amount and a document number are never cut (coordinator 2026-12-06). Column settings, sort, filter, selection, paging, Excel, sticky head, tree, width measuring and number columns are unchanged.

22a. **A tick box never touches a column line** (owner 2026-12-06: the column line was drawn over the tick boxes of every list). The selection column is 40 px wide (44 px by touch). The 16 px box sits in its centre, with at least 10 px to each line. The head's box lines up with the rows' boxes. This holds for every table with tick boxes: lists, reports, line tables and pickers.

## Entry (a draft, a form)

23. **Inputs have a thin 1 px frame, one height (32 px; 44 px by touch), centred in the row; the one exception is the name picker in a line's name column, which grows with its name wrapped to at most 3 lines while the row's other inputs keep their height and the row aligns to the top (rule 30) (coordinator 2026-12-06); the page ground is the light grey of the table head and the table or card is white.** Labels sit above, 13/500, red star when required; a hint line below an input is muted. Numbers are right-aligned and formatted with thousands dots in an input too. One select style only (the app's, never the browser's). A unit with one choice is plain text. A derived cell with no value says "Chưa tính". A line whose item is chosen shows its name as text (a grey chip may sit under it); a new line shows the picker and nothing under it.

## Space, alignment, empty and editable states (owner's review of DGL-2026-00017 and HDB-2026-00004, 2026-12-06)

27. **No empty column.** A record screen is two columns only when the property column has content beyond the "Người" group (coordinator 2026-12-06: a small catalog whose right column would hold only "Người" is one column, "Người" being the last group of the body). If a narrow record has nothing else for the right column, the body takes the full width up to its reading width and the head's actions sit at the head's right edge. A drawer never shows a blank right column or a lone totals card above blank space.
28. **One grid for facts, not scattered label-over-value boxes.** A read view never lays out its fields as a wide grid of label-above-value cells with large gaps. Facts go on the facts line (rule 3) and properties go in the property column (rules 10–11). A read view never mixes read-only text and full-size inputs in one grid. On an approved document, an empty `allow_on_submit` field is the dashed inline box of rule 15.
29. **Nothing is clipped vertically either**: a box never cuts the second line of its text (an address under the party name). It grows, or the text moves to where it fits.
30. **One alignment per table row**: every cell aligns to the first text line of the row (the name, the numbers, the ▸ and the actions sit on one line). A cell never sits centred while its neighbour starts at the top.
31. **An empty table says what to do.** An empty table in a draft shows one muted line telling the user how lines get there, next to the action ERPNext offers for it (for example the button that fetches the entries). A bare title with "0" and nothing under it is not allowed. No action ERPNext lacks is added.
32. **An editable input never looks disabled, and a disabled one never looks editable.** Editable inputs are white with dark text. A read-only value is plain text, not a greyed input. A disabled input (locked by the process) shows the padlock of rule 14. Every screen uses the same input surface; one input must never be grey-filled while its neighbour is white.
33. **The same thing has the same name on every screen**: the first tab (rule 5: named after the record's main content, with its count), the save button of a draft, the confirm button. Screens built from the shared frame inherit the names; a screen never renames them.
34. **Every drawer shrinks to 30rem, and the layout follows the drawer's width** (owner 2026-12-06: "co nó được có tí à, cảm giác rất khó chịu"). The narrowest a drawer goes is 30rem (480px) for every drawer; a screen inside it is laid out by the drawer's width through container queries (`@container/record`, `@container/drawer`), never by the screen's: below 64rem of drawer width a document frame is one column (the summary groups "Tiền" and "Thanh toán" above the tabs, as in design §5, the rest of the property column under the body, the line-details panel a sheet), below 48rem a table becomes cards. Nothing overflows sideways, is cut or overlaps at 480, 640, 768 and 1024px of drawer width; a new screen is checked at those four before it is done (`tests/playwright/drawer-shrink.test.ts` drags the edge to 480px on an invoice and a dunning notice).
35. **A tab strip that does not fit scrolls sideways, never cuts a label** (coordinator 2026-12-06, wave 2 mockup). The edge that still hides tabs fades over 48px from transparent to the background (the left edge only once scrolled); the selected tab is scrolled into view when the screen opens; the line under the strip does not fade. No tab label is ever half visible without the fade.
36. **A narrow head keeps its controls; the prev/next arrows move first** (coordinator 2026-12-06). The code and its status chips stay on one line from 480px of drawer width. When the head does not fit, the ‹ › buttons move into the ⋯ menu ("Bản trước", "Bản sau"); the expand button stays wherever the drawer can still grow and hides only where it cannot (the drawer already fills the screen). The facts line (rule 3) wraps whole label-value pairs, never inside a value, and never turns into a grid of label-over-value cells.

## Icons (owner 2026-12-06)

26. **One icon set: the app's own lucide icon for each meaning, the same in code, mockups and screenshots.** Use what the app already uses: `Settings2` for column settings, `EyeOff`/`Eye` for "Đã huỷ", `ArrowDown`/`ArrowUp` for sort, `Plus` for add, `ChevronRight` for opening a line, `Ellipsis`, `X`, `Minimize2`/`Maximize2`, `Lock`. Before drawing any control, look up which icon the app uses for it with grep. Never use a new icon, an emoji or a text glyph (⚙, ⊘, ＋, ▸) in its place. A mockup copies the icon's SVG from `node_modules/lucide-react`.

## Checking a screen

The rules that can be measured are measured by `scripts/ui-audit/` ([README](../../scripts/ui-audit/README.md); `node scripts/ui-audit/run.mjs --screens <id>` on staging): a change to a screen is not done until the audit shows 0 errors for its screens, or each remaining one has a reason the coordinator accepted. When the owner rejects a new measurable defect, add its measure there in the same change. Then open the screen at 1780 (drawer expanded), 1440, 1024, 768 and 390 with long real names, and for each figure on it point at its one place. A screen that prints the same value twice, draws a card in the property column, right-aligns a paragraph or shows a full-size empty input on an approved record breaks these rules.
