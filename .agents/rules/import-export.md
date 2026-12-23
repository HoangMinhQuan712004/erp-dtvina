# Excel import and export

The design is [docs/design/permissions.md](../../docs/design/permissions.md) sections 5 and 6 and
[build-plan.md](../../docs/design/build-plan.md), phase 12; what was built and why is in
[build-decisions.md](../../docs/design/build-decisions.md), "Giai đoạn 12".

## Server

- `exceljs` is in `dependencies`. `server/excel/service.ts` (`ExcelService`, `excelServiceToken`) holds everything;
  `layout.ts` builds the columns, `values.ts` reads and writes cells, `notify.ts` the Inbox notices and their template
  scenarios. Routes are `server/routes/excel.ts` under `/api/excel/*`; the audit trail's export is
  `POST /api/audit/events/export` in `server/routes/audit.ts`, which calls `startAuditExport`.
- Tables (migration `202611221000_create_excel`): `excelTasks` (one export, import or its undo; `seq` is "lần nhập
  #N", unique per import), `excelImportRecords` (each record an import wrote, its values before and after and the
  `updatedAt` stamp it left), `excelSettings` (`maxImportRows`). It shares its timestamp with
  `202611221000_create_record_comments`; the loader orders by the whole name, so `create_excel` runs first
  (`tests/database/excel-migration.test.ts` keeps that true). Give a new migration a timestamp nobody used.
- Every export, import and undo is a task run in the background on the jobs service (`server/providers/excel.ts`,
  job `erp2/excel-task`); before the jobs service starts, or without it, it runs in-process. `run()` is safe to call
  again after a crash: an import skips the records it already remembered. The task keeps the caller's identity and
  works through `DocumentService` as that person, so a file holds what they see and an import writes what they could
  write by hand. Grants are read again when the task runs.
- A task shares the event loop with every request, and SQLite's driver (better-sqlite3) is synchronous: a loop that
  only awaits queries never lets another request in. Every loop of a task calls its progress `tick`, which yields with
  `setImmediate` first; keep that in any new loop (a page, a record), or a long export or import freezes the app again
  (`tests/server/excel.test.ts`, "other requests stay fast while a large export runs").
- Export: the type's `export` action; `forEdit` ("Xuất để sửa") needs `import` too, since its columns are the
  template's. `startExport` runs the list query once with `limit: 1` before queuing, so a filter or sort the person's
  list refuses (`FIELD_NOT_ALLOWED` on a hidden group's field) is a 400 at once, and the count becomes the task's
  total. Columns the client asks for that the person cannot read are dropped silently. `all` reads every matching id
  in the list's order once (`documents.list(…, { idsOnly: true })`), then the rows 200 ids at a time (`list` takes no
  more; an OR of 1 000 ids is past SQLite's expression depth). Reading by offset re-sorted the table for every page.
  The next page is read while the current one is written (`byIds`): `writePage` yields first so that read reaches
  the database before the synchronous writing starts; on PostgreSQL that hides most of the wait. Each column has one
  style object shared by all its cells (`addRow`): exceljs remembers styles by object, so a fresh style per cell was
  rendered and compared again for every cell. A ranked search (words, no sort) still reads by offset, `MAX_SCAN`
  (1 000) rows a page. Rows go through the
  `WorkbookWriter` and are committed row by row; exceljs 4.4 still keeps the sheet until `commit()` (about 17 MB for
  100 000 rows), so never hold the rows themselves as well. Only an export of more than 1 000 rows sends an Inbox
  notice.
- Template and "Xuất để sửa" share one layout: a hidden first row of field keys (what the import reads), the titles
  (`*` when required) and a guidance row; data from row 4, one row per line. The key is a catalog's `code` or a
  document's `referenceNo`; a manual-number type adds `number`. A hidden or view-only group's fields are absent.
- The import upload checks `import` on the type before reading the body, then streams it through `receiveUpload`
  ([files.md](files.md)); over the disk's limit is 413 `FILE_TOO_LARGE` (domain `excel`, `metadata.maxMb`). Task
  files (`GET /api/excel/tasks/:id/file|errors`) go out through `sendStoredFile` (`ExcelService.file` returns the key,
  not a stream): length, validators, 304 and Range.
- Import: upload previews (status `previewed`, nothing written; the plan is stored on the drive); `confirm` numbers it
  and queues it. One record per transaction through `documents.create`/`update`, so a refused line drops its document.
  The import's `excelImportRecords` row is written inside that transaction through `DocumentWriteHooks.inTransaction`,
  so a record and the import's knowledge of it commit together (a resume cannot write a record twice) and each record
  costs one commit. The exception is "submit after": the submit changes the record again, so its row is written after
  the submit, as before. An update compares `updatedAt` with the preview's stamp in `DocumentWriteHooks.check`, on the
  row the update itself reads under its lock (no separate read first); a moved stamp fails with
  `CHANGED_SINCE_PREVIEW` and writes nothing. The import takes the same path as an interactive save otherwise: rules,
  numbering, lifecycle, chain registry and audit all run. What it saves is work only a person at the screen needs:
  re-reading the record after the save, and (for every create, interactive too) deleting lines a new document cannot
  have and recomputing the chain scope of a document linked to nothing. Empty cells keep the old
  value; line cells, when present, replace the line table. Only Nháp and Bị trả lại documents update (`NOT_EDITABLE`).
  The row limit is `maxImportRows` (default 5 000, at most 50 000), checked before parsing rows (`TOO_MANY_ROWS` with
  `metadata.max`).
- Undo: once, after a finished import, by its importer while they still have `import`, or by settings item
  `erp.excel` › `undo`. Added documents are deleted while still drafts (a catalog record is turned off); updated
  records get their old values unless their `updatedAt` differs from the stamp (`EDITED_SINCE`). Each skipped record
  keeps its reason (`excelImportRecords.undoReason`).
- Audit: `excel.import` and `excel.importUndo` once per run plus the records' own `record.*` rows, all with
  `source: 'import'` and `importId` (`withAuditOrigin`); `excel.export` / `audit.export` once per export (category
  `export`); `excel.settingsUpdate`. A new action code goes in `client/pages/settings/audit/model.ts` and the three
  locales (`tests/client/app-locale-coverage.test.ts`).
- Accounting reports: `POST /api/accounting/reports/export` queues an export of typeKey `@report` (`ExcelService.startReportExport`, needs `accounting.reports` view, not a document type) in `format` xlsx, csv or pdf; its options carry `request {report, filters, locale, labels, ...}` and `AccountingReportExporter` gives an `OutSource` (`server/accounting/reports/output/`: a table model with typed columns, `indent` for tree reports, group/total rows) that the xlsx and csv writers stream and the PDF path builds as a workbook for LibreOffice (`CarboneRenderer.toPdf`, 10000 rows at most). Choices as ERPNext's export dialog: `includeFilters` (the applied filters in words above the table), `includeIndentation` (tree reports), `csv {delimiter, quoting 0-3, decimalSep}`. The file keeps its own extension and content type; the audit action is `accounting.reportOutput`. History names the report by its `typeTitle` option. `POST /accounting/reports/columns` lists the columns for "Pick columns". `.agents/rules/accounting.md`, "Xuất và in báo cáo".
- Settings item `erp.excel`: `read` (everyone's history), `undo` (anyone's import), `update` (the row limit). The hourly
  sweep removes unconfirmed previews after a day and files after 7 days; the task stays in the history.

- "Bảng giá" of the short edition is not a list, so its file is its own route (`GET /api/priceBoard/export`,
  `server/catalogs/price-board-excel.ts`): built in the request from the board's own read (a side the person may not see
  has no column), needs `export` on the price list, audited as `excel.export`.

## Client

- `#components/excel/export-menu`: `ExcelExportMenu` goes in a `DataTable`'s `toolbar` (page shown, all results,
  "Xuất để sửa" and "Nhập từ Excel…" when the person may import); picked rows export through `bulkActions`.
  `useExcelExport()` (`#components/excel/use-excel-export`) starts a task and follows it in a dialog that downloads
  the file when done.
  A choice cell is written as its words in the exporter's language, not the code: the client sends them among the
  titles as `<field>=<value>` (`importFieldTitles`; `<line>.<field>=<value>` for lines), the server's `labelsOf`
  puts them on the column, and an import takes the words or the code back. Up to 1 500 titles.
  `client/components/document-list.tsx` wires both from `GET /api/excel/types`; a list on its own page does the same.
- The row limit is a dialog (`settings/limits-dialog.tsx`, route `excelAdminSettings` child of the history, button in its header), not a tab (2026-12-12). The task drawer lists the records of the import; `GET excel/imports/:id/records` refuses a query key it does not know (400), so send only `limit` and `undo`.
- Pages (`client/pages/excel/routes.ts`, registered in `client/routes.ts`): `/excel` the person's history with the task
  drawer `tasks/:taskId` (the Inbox link), `/excel/import/:type` the three-step import, and System settings ›
  Nhập và xuất Excel (everyone's history, the row limit). The account menu links to `/excel`
  (`client/layouts/components/user-menu.tsx`, see [shell.md](shell.md)).
- Copy is `excel.*` in `client/locales/*.ts`; words written into files and notices are `excel.*` in `server/locales`.
  Problem and reason codes are translated on both sides; add a new code to both.

## Tests

`tests/server/excel.test.ts` covers each "Tình huống" through the routes on the fake types A and X;
`tests/server/excel-performance.test.ts` (100 000-row export under 100 MB of retained heap growth, sampled after a
forced collection, with the event loop and another request held under 2 s; 5 000 catalog rows imported under 2
minutes; 5 000 documents of type A with 2 lines each imported under 2 minutes) is slow:
run it alone, once, under the heavy lock. `EXCEL_PERF_OUT=<file>` writes its numbers, since a passing test's console
is not shown. Run both on SQLite and on Postgres (`NOCOBASE_TEST_DB_DIALECT=postgres`).

An import's time used to be mostly `@nocobase/db`: every transaction built a fresh Collection registry and inspected
every table it touched again (about 33 ms a record on Postgres). The application now patches `@nocobase/db` so
transactions share those resolutions, savepoints included; see [database.md](database.md). To see where an import or
export spends its time, count statements per record (knex `query` / `query-response` events on
`await connection.client()`) and take a CPU profile (`node:inspector/promises`, `Profiler.start`) around the task;
a statement's time measured that way includes the time the process was busy before it read the reply. Measure before
blaming the import's own steps;
build-decisions.md, "Giai đoạn 12", has the numbers before and after.

## Submission keys

`POST /api/excel/types/:type/exports`, `POST .../imports` (the preview upload; its digest is the workbook's name and
SHA-256 with the options), `POST /api/excel/imports/:id/confirm` and `POST .../undo` require an `Idempotency-Key` and
join the submission receipt; a replay answers the same task. `POST .../template` (a read) and `PUT` settings are left
out. The receipt helper and its rules are in `server/shared/operation-receipt.ts` and
[architecture.md](architecture.md), section 5.

- Hand-over to the jobs service: `ensureDispatched` claims `excelTasks.dispatchedAt` with a conditional update (null,
  and the task queued or undoing) and only then calls `dispatch`; a failed hand-over sets it back to null and the
  request fails. The first request and every replay call it, so a retry hands over a task the first request left
  waiting and an ordinary replay hands over nothing (jobs are not keyed by task id, so the column is the check). Undo
  sets the column back to null for its own hand-over. A crash between the claim and the hand-over leaves the task
  waiting, as before. Migration `202611231000_excel_task_dispatched` marks existing rows handed over.
- Preview: the files are written under a fresh id after the route checked the key, and removed again when the insert
  fails or a request with the same key won the race. A replay of a preview the sweep already removed is 400
  `PREVIEW_EXPIRED`, never the task it was.
- Confirm tries again only on a unique violation of `seq` (two imports numbered at once), never on a refusal.
- Undo refuses when it changed no row (`NOT_UNDOABLE`), so two undos never queue twice.
- Client: `useSubmissions` (one controller per export request and per chosen workbook) and `useSubmission` for
  confirm and undo.
- Tests: the last two tests of `tests/server/excel.test.ts` (the second covers a failed hand-over, two requests with
  one key at the same time, and a swept preview) and `tests/database/excel-dispatched-migration.test.ts`.

## Mẫu xuất báo cáo (Excel và PDF của báo cáo kế toán, 2026-12-15)

Mọi báo cáo có nút xuất chung (`REPORT_KEYS` ở `server/accounting/reports/export.ts`) ra cùng một khung; CSV không đổi (dữ liệu thô).

- **Khung** là `server/accounting/reports/output/frame.ts` (`buildFrame`, thuần: nói các dòng phía trên và phía dưới bảng; `drawTop`/`drawBottom` ghi
  chúng). `writers.ts` gọi nó cho cả ba đường: dòng chảy (`writeXlsx`, sổ cái hàng trăm nghìn dòng vẫn không nạp hết vào bộ nhớ; các ô gộp được ghi
  trước khi commit hàng đầu), file có logo (`buildLogoXlsx`) và bản dựng để in PDF (`buildPrintWorkbook`, LibreOffice). Khung gồm: đầu trang công ty bên
  trái (tên, địa chỉ, mã số thuế từ trang Công ty, dòng nào trống thì bỏ), tên báo cáo in hoa đậm giữa trang, dòng kỳ nghiêng, bộ lọc đang áp dụng
  thành MỘT dòng nhỏ nghiêng (khi chọn "Include filters"), "Đơn vị tính" bên phải (biểu Thông tư luôn có, báo cáo khác khi có cột tiền), bảng kẻ mảnh mọi
  ô, hàng tiêu đề đậm căn giữa (nền xám nhạt với báo cáo thường), dòng nhóm và dòng tổng đậm, rồi chỗ ký (Người lập biểu / Kế toán trưởng / Giám đốc, chữ
  qua khoá `accountingReports.frame.*` ba ngôn ngữ). Cột có `group` ghi hai hàng tiêu đề gộp ô (biểu giữa niên độ "Quý II" / "Luỹ kế").
- **Biểu theo Thông tư** (B01, B02, B03, B09 của TT99 và TT133): `OutSource.form` mang chữ pháp định (Mẫu số, dòng ban hành, tên, các dòng dưới tên, hàng ký,
  ghi chú), giữ tiếng Việt cho mọi ngôn ngữ; `numberRow` thêm hàng số cột 1, 2, 3, 4, 5. Cột đúng thứ tự Thông tư: Chỉ tiêu, Mã số, Thuyết minh, các cột số. Cột
  Thuyết minh để trống chừng nào engine chưa có mã thuyết minh (cột vẫn giữ). Chữ lấy từ các mẫu docx "In theo mẫu" trong `server/print/templates/` bằng
  `scripts/print/build-report-form-specs.py`, ghi ra `output/form-specs.ts` (file sinh, không sửa tay; sửa docx rồi chạy lại script và `prettier --write`).
  `formSpecOf(khoá báo cáo, phương pháp)` tìm biểu; B03 có hai biểu theo phương pháp. Báo cáo theo cây tài khoản (`balanceSheet`, `profitAndLoss`, `cashFlow`,
  `grossNet`), mẫu báo cáo tự đặt (`financialStatement`) và cân đối phát sinh không có biểu của Thông tư nên lấy khung chung (F01-DNN không nằm trong `REPORT_KEYS`).
- **Số**: ô số vẫn là số thật, ngày vẫn là ngày. Định dạng theo từng giá trị (`figureFormat`): số nguyên `#,##0;[Red](#,##0);` (âm trong ngoặc đỏ, 0 để trống), số
  lẻ giữ số lẻ của nó (tối thiểu 2, tối đa 6), phần trăm `#,##0.00"%"`; không còn `#,##0.##` (sinh "0."). Font Times New Roman, 11.
- **In**: A4, vừa một trang ngang, hàng tiêu đề (và hàng số cột) lặp mỗi trang, số trang "1/4" ở chân, khung cố định ngay dưới hàng tiêu đề. Hướng giấy: người chọn
  thì theo, không chọn thì từ 7 cột trở lên là ngang.
- **Đợt 2 (2026-12-15)**:
  - Tên loại chứng từ trong file (cột Loại chứng từ của sổ cái, tuổi nợ, đối chiếu sổ) đi qua một hàm duy nhất `voucherTypeName` (`output/sources-books.ts`): chữ màn hình gửi lên (`labels['voucherType:<khoá>']`), rồi chữ của server `accountingReports.voucherTypes.*` (3 ngôn ngữ), rồi "Chứng từ khác". Không bao giờ in khoá. Thêm một loại chứng từ ghi sổ cái thì thêm khoá vào `server/locales/*` và vào danh sách trong `tests/server/accounting-report-voucher-names.test.ts`.
  - Dấu ngăn nghìn: **Excel luôn giữ định dạng số chuẩn** `#,##0;[Red](#,##0);` để Excel hiện dấu theo máy người mở. **PDF** đi qua LibreOffice của server (locale tiếng Anh nên ra dấu phẩy), vì vậy khi người xuất dùng tiếng Việt `localized()` (`writers.ts`) thêm `[$-42A]` vào phần đầu của định dạng; en/zh PDF giữ định dạng chuẩn. Ngôn ngữ đi qua `OutOptions.locale` (đặt ở nhánh PDF của `ExcelService`). PDF gửi mail tự động (`reportPdf`) chưa mang ngôn ngữ nên theo mặc định của LibreOffice.
  - Cột Thuyết minh: **để trống**. Đối chiếu nguyên văn ngày 2026-12-15: B01a-DNN, B01-DNSN, B03-DNN (TT133) và B01-DN (TT99) in cột này trống ở mọi dòng; mọi mẫu docx B01/B02/B03 trong `server/print/templates/` cũng trống. Mã "V.01..." của hình mẫu không có trong Thông tư, không điền.
  - Cỡ chữ: dòng đậm của biểu Thông tư (TÀI SẢN, I., II., tổng cộng) cỡ 12, dòng chi tiết 11. Biểu Thông tư dùng cột hẹp (Chỉ tiêu 44, Mã số 7, Thuyết minh 10, mỗi cột số 15 ≈ 90 đơn vị) để A4 dọc không phải co chữ (PDF in ở khoảng 93% thay vì 75%).
  - Sổ cái: cột có độ rộng đặt tay (tổng ≈ 160 đơn vị trong 10 cột chính). PDF bỏ các cột `printHidden` (loại đối tượng, trung tâm chi phí, hạn, chứng từ đối ứng, số hoá đơn) khi người xuất không chọn "Pick columns"; Excel vẫn đủ 15 cột. ERPNext không có cột chọn sẵn (`report_print.js` chỉ cho người dùng tự chọn).
  - Chức danh ký: biểu Thông tư giữ chữ mẫu ("Người đại diện theo pháp luật"); các mẫu sổ của TT133 cũng ghi như vậy, nhưng báo cáo thường của app dùng "Giám đốc".
- **Hàng cao (2026-12-15, đo chữ thật)**: chiều cao dòng tính bằng hàm đo `server/accounting/reports/output/text-width.ts` (`linesIn`, `rowHeightFor`), **không đếm
  ký tự**. Hàm đo bề rộng chữ thật bằng bảng độ rộng glyph của Times New Roman (số đo của Liberation Serif, font LibreOffice dùng khi máy không có Times; bản thường,
  đậm, nghiêng, đậm nghiêng; chữ có dấu đo theo chữ gốc qua NFD), tách dòng theo dấu cách và sau dấu gạch nối như LibreOffice, rồi `rowHeightFor` ra point. Dùng cho
  MỌI chỗ đặt chiều cao: dòng dữ liệu (`writers.ts`, theo cỡ 11 hoặc 12 của dòng đề mục, chữ đậm, thụt lề), và `frame.ts` (`linesOf`: đầu trang, tiêu đề cỡ 16, dòng
  dưới tên, dòng lọc, nhãn cột, "Lập, ngày", chức danh ký, ghi chú). Dòng chỉ một dòng **không** đặt chiều cao (hoặc dùng hằng một dòng của loại dòng đó), nên mọi dòng
  một dòng cao đúng bằng nhau; chỉ dòng nhiều dòng mới có chiều cao tính ra. Cấm thêm hệ số "cho chắc" kiểu `chars * 1.1`.
  - Hiệu chỉnh lại khi đổi font hoặc cỡ chữ: dựng một xlsx thử (nhiều độ rộng cột 8 đến 55, chữ thường, đậm, nghiêng, cỡ 12, thụt lề 1 và 2, mỗi ô một chuỗi, mỗi dòng cao
    120pt để không đè nhau, ô căn trên, ô bọc chữ), đổi ra PDF bằng `soffice --headless --convert-to pdf` (cách gọi ở `server/print/renderer.ts`), đếm số dòng thật của
    mỗi chuỗi bằng `pdftotext -bbox` (nhóm chữ theo toạ độ y trong hàng của ô mã số). Đo lại bảng glyph từ file font (advance trong bảng `hmtx`), rồi dò `COLUMN_POINT`,
    `CELL_PAD`, `INDENT_POINT` cho số chuỗi đoán đúng nhiều nhất. Ghi kết quả vào `tests/server/fixtures/report-text-lines.json` (cột, cỡ, kiểu, thụt lề, số dòng thật,
    chuỗi). Lần đo 2026-12-15: 1.554 chuỗi, 1.524 đúng (98 %), phần còn lại lệch một dòng ở chỗ chữ vừa khít bề rộng (LibreOffice co khoảng cách chữ khác chút).
  - Test: `tests/server/accounting-report-text-width.test.ts` (đo so với số dòng LibreOffice ra, ít nhất 97 % đúng và không lệch quá một dòng ở cột từ 10 trở lên).
- Test: `tests/server/accounting-report-frame.test.ts` (khung, số, khung kẻ, ký, dòng chảy 6.000 dòng), `tests/server/accounting-reports.test.ts` (đọc bảng bằng
  `textOf` chỉ lấy các hàng có viền; khung đọc bằng `frameText`).

## Xuất báo cáo thiết bị (Tài sản, TS0 2026-12-19)

Hai báo cáo thiết bị (`byLocation` theo nơi dùng, `maintenanceDue` bảo trì sắp tới hạn) xuất Excel và PDF bằng `POST /api/assets/reports/export`
(`{report, filters, language, format: 'xlsx' | 'pdf'}`, trả 202 và việc nền như mọi lần xuất). Loại việc là `@asset-report`
(`ASSET_REPORT_EXPORT` trong `server/excel/service.ts`), quyền `settings:assets.reports` xem, đối tượng kiểm toán `assets.reports`;
`server/assets/reports-excel.ts` dựng sổ làm việc (tối đa 50.000 dòng, chữ vi/en/zh), PDF đi qua `deps.toPdf`. Đường này sống khi Kế toán
tắt (`/api/accounting/*` đóng), và loại việc bị ẩn khỏi Lịch sử Excel khi `fixedAssets` tắt. Nút ở `client/pages/assets/reports/export-buttons.tsx`.
Test: `tests/server/assets-own.test.ts` (xlsx, PDF, 400 báo cáo lạ, 403 không quyền).

