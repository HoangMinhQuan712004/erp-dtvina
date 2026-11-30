# Printing on a template ("In theo mẫu")

A person prints a record, a few records or a report on a Word or Excel template that an accountant owns and can change.
The PDF is the default; the filled Word or Excel file is the second choice. Nothing here prints the browser page.

## Where things are

| Part                  | Files                                                                                                                       |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Migration             | `database/main/migrations/202611300200_print_templates.ts`: `printTemplates`, `printTemplateRevisions`, `printSettings`, `printRuns` |
| Engine and converter  | `server/print/renderer.ts` (`CarboneRenderer`): carbone 3.2.3 fills, LibreOffice converts, `pdfunite` joins                  |
| Upload check          | `server/print/template-check.ts`: real format, 5 MB, zip safety, no macros, tag syntax, tags the target offers             |
| Data                  | `server/print/dto.ts` (documents), `server/print/report-data.ts` (B01 to B03 and the statements), `server/print/tags.ts`      |
| Service               | `server/print/service.ts` (`PrintService`, `printServiceToken`), provider `server/providers/print.ts`, routes `server/routes/print.ts` |
| Shipped templates     | `server/print/templates/*.docx` and `server/print/shipped-templates.ts` (the same files as base64, because `tsc` carries no `.docx`), both written by `scripts/print/build-templates.ts`, seeded by `server/print/seeds.ts`; change a template by changing the script and running it. The standard print format of the other accounting documents (dunning, payment request, bank guarantee, exchange rate revaluation, period closing, repost, process subscription, deferral, payment reconciliation, unreconcile, bank transaction, budget, cost centre allocation, asset, movement, repair, value adjustment, capitalization, shift allocation) is written by `scripts/print/build-document-templates.ts` into `server/print/templates/<type>-chuan.docx` and `server/print/document-seeds.ts` (seed keys `<type>.standard`; the dunning also has `dunning.letter`) |
| Client                | `client/components/print/` (`PrintDialog`, `PdfPages` with its reader `pdf-engine.ts`, `usePrint`, `PrintButton`), admin `client/pages/print/`, strings `client/locales/print/` |

## Choices that are fixed

- Carbone is pinned to **3.2.3** (Apache-2.0). Later 3.x releases moved to a restricted licence (CCL); do not raise the
  pin without the owner. LibreOffice is a separate process and is never linked.
- Templates are user data: uploaded in the admin module "Mẫu in" under System settings (`/settings/print/...`), each
  with revisions, a default per target, an on/off switch and an optional condition (`whenField`/`whenValue`, for example
  Receive or Pay on a payment). The first template of a target is its default; a default is not deleted or turned off
  until another one is. A shipped template (`builtin`) cannot be deleted. Shipped templates are added only when no
  template has their `seedKey`, and never touched again.
- Two permissions on the `erp.print` settings item, granted to nobody by default and never to "Thành viên":
  `manage` (templates, settings, preview) and `print`. Printing also needs the person's own view of the record (the data
  comes from the document service as them) and, for reports, `accounting.reports` view. Manage does not allow printing
  as a person; preview on a real record is the manager's way to try a template.
- One record prints at once; more than one (at most 100) and large reports run as a background job (`printRuns`,
  `GET /api/print/runs/:id`, file kept 7 days). Several records become one PDF in the order given.
- The letterhead comes from the company settings; the dialog has a switch for "no header".
- The preview is `pdfjs-dist` (a `devDependency`, pinned `5.6.205`, the "legacy" build for older phones) drawing every page on a
  canvas, not the browser's PDF viewer in a frame: Chrome on Android does not draw a frame's PDF, Safari on iOS shows only
  its first page and headless Chromium has none. "In" opens the PDF in a new tab for the browser to print (a frame's
  PDF cannot be printed on a phone); if the tab is refused the file is saved. Tests look for
  `[data-slot="print-pdf-page"][data-drawn="true"]`. Pages fit the width of the box (100%). The row under the pages has "−", "+", the percent and
  "Vừa bề rộng" (steps 100, 125, 150, 200, 250, 300%); two fingers pinch too (the pinch scales the drawn pages while the
  fingers are down and, when they lift, the pages are drawn again at the new size so the text stays sharp; the box scrolls
  both ways when zoomed; `data-zoom` on `[data-slot="print-pdf"]` holds the percent). Under 640px the print screen takes the
  whole screen like the command palette, so a page of A4 has every pixel. The canvas side is still capped at 4096 device
  pixels, so at 300% on a long page the drawing is a little coarser than the screen. A person can still open the PDF in a tab.

## Writing a template

Tags are Carbone's: `{d.number}`, `{d.postingDate}`, loops with `{d.items[i].name}` and `{d.items[i+1]}`. `GET
/api/print/tags?kind=&key=` lists every tag a target offers with an example; the admin screen shows the same list. The
rules the data keeps:

- Dates are `dd/MM/yyyy` text with `Raw`, `Day`, `Month`, `Year` beside them (`{d.postingDateDay}`); no ISO date or UUID
  reaches a place a person reads (`...Raw` is for formulas and no shipped template prints it). A statement's column titles
  are never the engine's own (they are dates): B01 prints "Số cuối năm" and "Số đầu năm" (or "Cùng kỳ năm trước", "Kỳ
  trước" when the screen compares so), B02 and B03 "Năm nay" and "Năm trước"; the tree reports show their column titles
  through `readableLabel` (`2026-01-01~2026-12-31` as `01/01/2026 - 31/12/2026`). `tests/server/print-report-dates.test.ts`
  walks the data and prints the shipped statements to check it. Amounts come as a number and as `...Text` (grouped with dots) and `...Words` (in Vietnamese).
- A catalog field is `{ id, code, name, label }`; a choice is `{ value, label }`. Lines are arrays and an empty array
  prints no rows.
- Common: `company.*`, `letterhead`, `printedAt*`, `printedBy`, `typeTitle`.
- Reports: the tree reports give `rows[i].label/labelIndented/number/totalText/v1Text..v4Text`, `cols.c1..c4`,
  `period.text`; B01 to B03 give `ms_<code>.cur/prev/curText/prevText`.
- Words that live in the client's locale files (choice labels, statuses, type titles, report row names) cannot be read by
  the server. The client sends them as `labels` with each print; `GET /api/print/labelKeys/:type` says which keys.
  A caller without them (a script) gets the raw values.

An upload is refused by name: `FILE_NOT_OFFICE`, `FILE_FORMAT_UNSUPPORTED` (old `.doc`/`.xls`), `FILE_CORRUPT`,
`FILE_UNSAFE` (macros, embedded objects, odd paths), `FILE_TOO_LARGE` (413), `FORMAT_MISMATCH`, `TAG_BROKEN`,
`TAG_UNKNOWN`. A template whose tags are not all known to its target cannot be saved.

## Building the conversion

One LibreOffice process per conversion, with its own profile directory under the system temp, killed with its process
group on timeout (`PRINT_CONVERT_TIMEOUT_MS`, default 60000); the directory is removed in every case. At most one
conversion runs at once in a process; `CarboneRenderer.leftovers()` lists directories a job left behind and must be
empty after any job. Run LibreOffice one at a time on the 8 GB dev machine. Fonts: the shipped templates use Times New
Roman, which Liberation Serif replaces; a PDF shows broken diacritics only when no such font is installed
([build-and-deploy.md](build-and-deploy.md)). An Excel template needs LibreOffice Calc (`libreoffice-calc`, installed on the
dev machine and checked 2026-11-30: an uploaded `.xlsx` fills and prints to PDF); where Calc is missing the error says so.
A sheet wider than one A4 page prints its extra columns on the next page: the template's author sets the page to fit one
page wide in Excel, the print does not rescale it.

## Rules for writes

Every write route installs `auth.required()` and the `erp.print` check for its action, takes an `Idempotency-Key`
(derived ids come from the key), validates input with `apiValidator()` and describes itself with `describeRoute()`.
Upload, new revision, default, on/off, delete, settings change and every print (preview counted apart) write an audit
row (module `print`, actions `print.*`); the admin screen's own "Nhật ký" tab lists them. Add a new tag by changing the
DTO or report data and its test, never by editing a shipped template alone.

## Verifying

`tests/server/print-renderer.test.ts` (checks, render of 0/1/many lines, special characters, missing converter, timeout,
cleanup), `tests/server/print-routes.test.ts` (401, 403 for each right, refused uploads, revisions, default and delete
rules, shipped templates' tags), `tests/database/print-templates-migration.test.ts`, `tests/server/print-report-dates.test.ts` (no ISO date on a statement's print),
`tests/client/print-pdf-pages.test.tsx` (pages drawn, read error, draw error, retry) and `tests/playwright/print-flows.test.ts`. A change to a shipped template needs
a PDF opened and looked at (`pdftoppm -r 50`), at least one record with several lines.

## Bản in của báo cáo kế toán (PDF, 2026-11-30)

Menu ⋯ của báo cáo có "In": máy chủ dựng PDF từ bảng chung của xuất Excel (`POST /accounting/reports/export` với `format: 'pdf'`, task nền, một trang ngang khổ, hàng tiêu đề lặp mỗi trang, chân trang ngày giờ in và số trang) rồi vẽ bằng `PdfPages`; "In" mở thẻ trình duyệt, "PDF" tải về. Đây khác "In theo mẫu" (Word/Excel của kế toán): cả hai nằm chung menu, xem [accounting.md](accounting.md), "Xuất và in báo cáo".
