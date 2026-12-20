# Document numbering

The design is [docs/design/numbering.md](../../docs/design/numbering.md); what was built and why is in
[build-decisions.md](../../docs/design/build-decisions.md), phase 7. The code is `server/numbering/` (`pattern.ts`
pure, `service.ts` the `NumberingService` behind `numberingServiceToken`) and `server/routes/numbering.ts`.

## A type's numbers

- Every document type and catalog is numbered; nothing to register. Declare `numbering: { pattern, reset, dateField }`
  on the type only to change the defaults (document `<KEY>-{YYYY}-{#####}` reset yearly, catalog `<KEY>{#####}` never).
  `dateField` names a `date` or `datetime` field the period is read from; the creation time otherwise. The default
  pattern row `<type>:default` is created the first time the type needs a number; administrators add others.
- A document table has `number` and `numberingSeriesId`; a catalog table has `code` with a **unique index**
  (`c.unique(['code'], { name: 'uq_<table>_code' })`), which also serves the `code` filter. The registry's unique
  `(type, number)` guards documents. Never drop these: they are the last guard against a repeated number.
- **One numbering for the whole application** (owner 2026-12-18 "Đánh số chứng từ là cái mã cho cả module", repeated
  2026-12-19 on K57b). Every number or code a person reads (documents, catalog codes, lot numbers, serial numbers and
  anything a later module adds) comes from the patterns of the numbering page. No module keeps its own series field
  (ERPNext's `naming_series`, `batch_number_series`, `serial_no_series` and the like are not offered), its own pattern
  syntax or its own counter, on an item, in a module's settings or anywhere else. A screen that previews "the next
  number" reads it from the numbering service.
- Numbers are issued only by `DocumentService.create`. Anything else that creates records of a type (import, copy) goes
  through it; never write `number` or `code` yourself. A number never changes after it is issued.

## Inside the save

- `plan(type, values)` runs **before** the transaction (reads patterns and settings through a 30 s cache);
  `issue(tx, plan)` runs **inside** it as the last step before the insert, so the counter's row lock is held briefly.
  Do not move `plan` into the transaction: on SQLite a read through the root connection inside a transaction waits
  forever.
- `issue` adds one statement (two when the type ever had typed numbers or on a pattern's first number). It talks to
  `numbering_counters`, `numbering_series` and `doc_registry` through `tx.client<Knex>()` with their physical names,
  because a query-builder statement on a collection first reads that collection's metadata inside the transaction
  (seven statements on SQLite). A migration that renames those tables or columns must update the names in
  `service.ts`. `tests/server/numbering.test.ts` checks the count.
- Typed numbers: `assertManualAllowed` before the transaction, `useManual(tx, …)` inside. Catalogs take a typed code by
  default, documents do not, until an administrator changes it.
- A unique violation on create becomes `NUMBER_TAKEN` (409) and forgets the type's cache.

## Patterns

- Substitution codes are the open list `NUMBERING_TOKENS` in `pattern.ts`; add one (such as `{CN}`) there with the date
  parts it shows and whether it counts per entity, as `{DV}` (the unit id) does.
- A pattern starts with fixed text, has exactly one `{###…}`, shows the period it resets by, and its fixed prefix may
  not start, or be started by, another pattern's of the same type. A pattern that issued a number keeps its text and
  reset and is never deleted.
- Administration changes write an audit row with object type `numbering.series` (module `numbering` of System
  settings) in the same transaction. Permissions: settings item `numbering.series`, `read` and `update`.

## The administration page

- System settings › Document numbering is `client/pages/settings/numbering/`: route `/settings/numbering` (settings
  item `numbering.series`, `read`), the type in `?type=`, the day and unit the next numbers are read for in `?date=`
  and `?unit=`. A row click opens the pattern's drawer, child route `:seriesId` (`read`, no `update`). Dialogs are
  child routes that need `update`: `new`; `edit/:seriesId` and `next/:seriesId` from a row's menu, over the list; and
  `:seriesId/edit` and `:seriesId/next` stacked on the drawer (`client/pages/settings/numbering/routes.ts`).
- Every refusal reason maps to a field in `model.ts` (`REASON_FIELDS`) and reads from `numbering.errors.*`; a new reason
  needs both, or it shows at the top of the form. The pattern preview is `POST …/preview`, debounced 300 ms.
- The pattern list is in try-order and is reordered with the grip (from 1024px) or Move up/down in each row's menu, so
  its columns do not sort. Type, field and subsystem titles from the server are translated only when the key exists
  (`useKnownText`), otherwise shown as written.
- The dev application registers no document type, so the browser check (`storage/ui-workflow/numbering-ui/responsive.mjs`)
  mocks `/api/numbering/*`; `tests/client/numbering-page.test.tsx` covers the page against answered API calls.

## Search, kinds and replacing a pattern (2026-12-12)

The page's list of types searches by Vietnamese synonyms and folded words (`TYPE_ALIASES` in `model.ts`: "phiếu thu" finds the
payment document), splits into Chứng từ and Danh mục, and shows the next number of each pattern. A condition's value is a list of
the field's own choices (`options` from `documents/:type`); a field without a title shows its key humanised, never `accounting.…`.
"Đổi mẫu số" on a pattern opens the same dialog as "Thêm mẫu" with the old pattern's conditions: saving adds the new pattern and
turns the old one off, so numbers already issued stay. Dates show as dd/mm/yyyy.

## Submission keys

`POST /api/numbering/types/:type/series` requires an `Idempotency-Key` and joins the submission receipt (the replay
comes before the prefix check, so a retried add answers the same pattern). Left out, naturally idempotent: `preview`
(a read), `PUT` order and settings, `PATCH` and `DELETE` of a pattern, and `PUT .../next` (refuses going at or below
the last issued number). The pattern dialog sends the key from `useSubmission`. The receipt helper and its rules are in `server/shared/operation-receipt.ts` and [architecture.md](architecture.md), section 5. Tests:
`tests/server/submission-receipts.test.ts`.

## Records named by their own field (danhmuc, 2026-11-30)

A catalog whose ERPNext doctype is named by a field (`autoname: field:…`) has no series: its definition carries `naming` (`server/documents/naming.ts`) instead of `numbering`, and `code` equals the name (`number - name` for accounts and cost centres). Customer, supplier and item have no `naming`: the numbering page sets their code like every other numbered type (owner, 2026-12-18: "Đánh số chứng từ là cái mã cho cả module"). ERPNext's `cust_master_name`, `supp_master_name` and `item_naming_by` are not offered (their columns stay unused in the settings tables). While the type's "Cho nhập tay" is on the create form shows the code box, optional, and an empty box takes the series; off, the form has no code box and a typed code is refused `MANUAL_NUMBER_DISABLED`. The form reads the switch from `GET /documents/:type/numbering` (`useManualNumber`, forgotten when the numbering page changes it). A taken name is refused with `NAME_TAKEN`. Never issue a number for a record `naming.key` names, and never list such a catalog on the numbering page (`numbered` in `server/routes/numbering.ts`): a pattern for it would change nothing.

## Làm lại trang Đánh số (2026-12-12, docs/design/lam-lai-5-module.md)

One page, no head block: a left column (search, the segmented "Chứng từ / Danh mục" with counts, type names grouped by module, no icons) and, on the right, the type's title, the switch "Cho nhập số tay" (PUT settings `manualNumber`), "Lịch sử" and "Thêm mẫu". The table shows a big sample number (`samplePattern` in `model.ts`) | Áp dụng khi | Đặt lại | Số tiếp theo; Sửa and the ⋯ menu (set next number, replace pattern, move up/down, stop, delete). Drag-and-drop ordering became Lên/Xuống in the menu. Every child route is a drawer (`new`, `edit/:seriesId`, `next/:seriesId`, `history`; the old `:seriesId` drawer and dialogs are gone). `series-drawer.tsx` builds the pattern from pieces (Tiền tố, Số chạy, Năm/Tháng/Ngày/Đơn vị, Nối bằng; `buildPattern`/`parsePieces` in `model.ts`) with a big live preview; "Gõ mẫu" keeps typing a pattern with the old code buttons and opens by itself when a pattern cannot be rebuilt from pieces. "Áp dụng: Luôn" is not offered: the server accepts no condition-less pattern except the default (`NUMBERING_CONDITION_INVALID`). The history drawer reads `GET audit/events?module=numbering&q=<type>` and keeps rows whose object is the type.

## Round 2: one table for every type (2026-12-12, docs/design/vong-2-danh-so-quy-trinh.md)

This replaces the two-column layout above. `client/pages/settings/numbering/index.tsx` is ONE table: Loại | Số tiếp theo (large mono) | Đặt lại | Cho nhập tay (a switch in the row, saves at once) | ⋯. Rows are grouped by module with a tile; the toolbar holds search, the Chứng từ/Danh mục segmented control (disabled while searching) and "Thêm mẫu". A type with several patterns shows "n mẫu" and indented rows whose condition is a sentence ("Khi loại thanh toán là Thu tiền", "Mọi trường hợp khác"). At 390 each type is a card (name, switch, next number). Data comes from ONE call, `GET /numbering/overview?date=` (every type's state, read grant; 81 types, never one call per type). Drawers (`edit/<id>`, `new`, `next/<id>`, `history`) still read `?type=` from the URL, so a row click and "Thêm mẫu" (type picker first) put it there. Never `reset: never` as "Không bao giờ": the label is "Không đặt lại" and must not wrap. Never add `align-top` to cells (rule 30 in record-layout.md).

## Vòng 3: bảng dày và ngăn có kết quả (2026-12-12, docs/design/vong-3-day-dan.md)

- Bảng của trang có thêm cột "Đã dùng kỳ này" (`usedInPeriod` của `GET /numbering/overview`; một loại nhiều mẫu cộng các mẫu; mẫu có `{DV}` để trống vì không có đơn vị thì không có số, không hiện số 0 giả). Dòng 38px, số tiếp theo cỡ 13px đậm đơn cách. Chip "Sắp hết số" (`nearlyFull`, từ 90% sức chứa của số chạy) nằm cạnh số tiếp theo; ngăn sửa nói còn bao nhiêu số. Dòng của mẫu con dùng đường kẻ liền mảnh, không còn nét đứt.
- Ngăn sửa mẫu có khối kết quả (`SeriesFacts` trong `series-drawer.tsx`): số lớn là số sẽ cấp tiếp theo của mẫu nguyên trạng (`series.next`), rồi hai số kế tiếp (`GET /numbering/series/:id/nextNumbers?count=3`, chỉ đọc), số đã dùng kỳ này, lần cấp gần nhất. Mẫu chưa sửa chữ mẫu hay cách đặt lại thì số lớn là số cấp thật; sửa thì là số thứ nhất của mẫu mới (xem trước của máy chủ).
- Mẫu có `{DV}` chỉ hiện số kế tiếp và số đã dùng khi đã chọn đơn vị xem trước.
- Chưa dựng: nút "Đặt số tiếp theo" và "Lịch sử thay đổi" ngay trong ngăn (vẫn ở menu ⋯ của dòng), tab mô tả.

### Ngăn sửa mẫu số hai cột (vòng 3, đợt hai)

`series-drawer.tsx` theo bản vẽ `10-ngan-day-so-1440.png`: tiêu đề "Sửa mẫu số: <tên>" (tên = giá trị điều kiện, "Mẫu mặc định" cho mẫu mặc định), dòng phụ "<loại>: Khi ... là ...". Cột trái là form (Tiền tố, Số chạy, Thêm vào số, Nối bằng, Gõ mẫu, Đặt lại, Áp dụng khi); cột phải `ResultColumn` là "Số tiếp theo sẽ cấp" (số lớn và hai số kế tiếp, từ `GET numbering/series/:id/nextNumbers`), "Đã dùng <kỳ>", nút "Đặt số tiếp theo" (mở `next/:seriesId`), liên kết "Lịch sử thay đổi (N)" (N từ `useNumberingHistory` trong `data.ts`, ẩn nếu không đọc được nhật ký). Chân ngăn: "Ngừng dùng mẫu"/"Dùng lại mẫu" bên trái (PATCH `active`), Huỷ và Lưu bên phải. Điện thoại: một cột, cột phải lên trên (`order-first`). Độ rộng `DRAWER_WIDTH.numberingSeries`.
Chưa làm: "cấp gần nhất cho phiếu của ai": bộ đếm chỉ biết số và giờ, không biết chứng từ; muốn có phải lưu thêm chứng từ lúc cấp số (cần migration thêm cột).

## Bộ lọc của trang (2026-12-15, docs: storage/ui-workflow/vong-3/danh-so-lag-loc/brief.md)

- Bảng dùng bộ lọc chuẩn của `DataTable` (`conditions`, nút "Lọc" và các chip, ở 390 là sheet từ dưới lên), điều kiện nằm trên địa chỉ ở `?filter=` (JSON, như mọi bảng khác) cùng `?q=` cho ô tìm; "Chứng từ / Danh mục" nằm ở `?kind=catalog` (vắng = chứng từ). Không có tham số riêng `?module=`, `?reset=`.
- Bốn trường, lọc ngay trên máy khách từ `GET /numbering/overview`, không thêm request: Phân hệ (`module`), Tình trạng (`status`: Sắp hết số, Có nhiều mẫu, Có mẫu ngừng dùng, Đã dùng kỳ này, Chưa dùng kỳ này; "Có mẫu ngừng dùng" chỉ hiện khi có loại như vậy), Đặt lại (`reset`: Hằng năm, Hằng tháng, Hằng ngày, Không đặt lại) và Cho nhập tay (`manual`: Bật, Tắt). Mỗi lựa chọn có số đếm bên phải, đếm trên danh sách trước khi lọc (đã theo Chứng từ/Danh mục và ô tìm). `filterFactsOf` trong `model.ts` là nơi duy nhất nói một loại thuộc những lựa chọn nào; loại chỉ có mẫu `{DV}` (không có số đơn vị) không tính vào "Đã dùng" lẫn "Chưa dùng".
- Hết dòng vì lọc hoặc tìm: bảng được báo `listState='no-results'` (không thì nó tự coi là rỗng và bỏ qua `noResultsState`), hiện "Không có loại nào khớp với bộ lọc." cùng nút "Xoá lọc" (xoá `filter`, `q`, giữ `kind`).
- Chữ ở `numberingRedo.filters` của `locales/lam-lai-5-module/{vi-VN,en-US,zh-CN}.ts`.
- Cuộn mượt: xem `performance.md` mục 19 (mỗi hàng thân bảng là một lớp vẽ, `client/styles.css`). Trang này không nặng hơn các bảng khác; lag phần lớn đến từ việc rê chuột làm vẽ lại cả bảng.

