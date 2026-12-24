# Printing on a template ("In theo mẫu")

A person prints a record, a few records or a report on a Word or Excel template that an accountant owns and can change.
The PDF is the default; the filled Word or Excel file is the second choice. Nothing here prints the browser page.

## Where things are

| Part                  | Files                                                                                                                       |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Migration             | `database/main/migrations/202611300200_print_templates.ts`: `printTemplates`, `printTemplateRevisions`, `printSettings` (no longer read or written since `202612111400`), `printRuns` |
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
  until another one is. A shipped template (`builtin`) cannot be deleted. Shipped templates are added when no template
  has their `seedKey`; a later release may replace the file of one nobody edited ("Mẫu chuẩn và mẫu riêng" below).
- Two permissions on the `erp.print` settings item, granted to nobody by default and never to "Thành viên":
  `manage` (templates, preview) and `print`. Printing also needs the person's own view of the record (the data
  comes from the document service as them) and, for reports, `accounting.reports` view. Manage does not allow printing
  as a person; preview on a real record is the manager's way to try a template.
- One record prints at once; more than one (at most 100) and large reports run as a background job (`printRuns`,
  `GET /api/print/runs/:id`, file kept 7 days). Several records become one PDF in the order given.
- The letterhead (`company.name`, `taxId`, `address`, `phone`, `email`, `website`) is read from the company record,
  edited at System settings › Công ty; there are no print settings of their own. The dialog has a switch for "no header".
- Carbone's community edition cannot place a picture from data; `server/print/pictures.ts` does it on the filled Word file (below),
  so the company logo is on every document print through `{d.letterHeadImage}`. An Excel template still cannot carry it.
  Accounting reports draw it their own way (accounting.md).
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
Upload, new revision, default, on/off, delete and every print (preview counted apart) write an audit
row (module `print`, actions `print.*`); the admin screen's own "Nhật ký" tab lists them. Add a new tag by changing the
DTO or report data and its test, never by editing a shipped template alone.

## Verifying

`tests/server/print-renderer.test.ts` (checks, render of 0/1/many lines, special characters, missing converter, timeout,
cleanup), `tests/server/print-routes.test.ts` (401, 403 for each right, refused uploads, revisions, default and delete
rules, shipped templates' tags), `tests/database/print-templates-migration.test.ts`, `tests/server/print-report-dates.test.ts` (no ISO date on a statement's print),
`tests/client/print-pdf-pages.test.tsx` (pages drawn, read error, draw error, retry) and `tests/playwright/print-flows.test.ts`. A change to a shipped template needs
a PDF opened and looked at (`pdftoppm -r 50`), at least one record with several lines.

## Ảnh đầu thư trên bản in Word (2026-12-12)

Carbone 3.2.3 (community) cannot place a picture from data: it fills only the `descr` of the placeholder picture. `server/print/pictures.ts`
(`placePictures`, called by `renderer.ts` for `docx`) runs on the filled file and puts the real picture (PNG, JPEG or GIF from a data URL)
in place of every picture whose alt text became a `data:image/…` URL, sized by `letterHeadImageWidth/Height` and
`letterHeadFooterImageWidth/Height` of the data (ids 101 header, 102 footer, as `scripts/print/office.ts imagePara` builds them); an
unreadable value removes the picture. Every document print supplies `letterHeadImage` and its size (`PrintService.common` through `headPicture` in `server/print/letter-head.ts`); the invoice also brings its letter head's words and footer picture (`invoice-print.ts`). A template author marks a
picture with alt text `{d.letterHeadImage}`; the upload drawer says so. Test: `tests/server/print-pictures.test.ts`. The upload drawer
(`upload-drawer.tsx`, routes `upload` and `:templateId/replace`) offers the original template of the chosen type, the tag list and, after saving, "Thử in ngay". The strip In ấn
keeps Đầu thư and Điều khoản as two separate tabs, each with its own title.

## Bản in của báo cáo kế toán (PDF, 2026-11-30)

Menu ⋯ của báo cáo có "In": máy chủ dựng PDF từ bảng chung của xuất Excel (`POST /accounting/reports/export` với `format: 'pdf'`, task nền, một trang ngang khổ, hàng tiêu đề lặp mỗi trang, chân trang ngày giờ in và số trang) rồi vẽ bằng `PdfPages`; "In" mở thẻ trình duyệt, "PDF" tải về. Đây khác "In theo mẫu" (Word/Excel của kế toán): cả hai nằm chung menu, xem [accounting.md](accounting.md), "Xuất và in báo cáo".

## Ngôn ngữ in, mẫu chuẩn và mẫu riêng (2026-12-01)

Theo Frappe: `printing/page/print/print.js` `set_default_print_language` (dòng 702) chọn ngôn ngữ in theo thứ tự `doc.language`,
`default_print_language` của print format (`print_format.json`), ngôn ngữ người dùng; ngôn ngữ đi theo bản in, PDF và email (`_lang`).
`print_format.py` (khoảng dòng 119 đến 150) tách mẫu `standard = "Yes"` (của app, dựng từ tệp của app, tự cập nhật) khỏi mẫu người
dùng tạo hay sửa (`standard = "No"`, app không đụng tới).

**Ngôn ngữ.** Ba ngôn ngữ có chữ: `en-US`, `vi-VN`, `zh-CN` (`server/print/language.ts`; mã của bản ghi Ngôn ngữ như `en`, `vi`,
`language-zh` đọc qua `printLanguage`, `zh-TW` và ngôn ngữ khác không có chữ nên bỏ qua). Màn hình in có ô "Ngôn ngữ in" (chỉ với mẫu theo ngôn ngữ, xem dưới), mặc định:
`language` của chứng từ, rồi `defaultPrintLanguage` của mẫu sẽ in nó, rồi ngôn ngữ giao diện của người in, rồi tiếng Việt.
`GET /api/print/documents/:type/language?id=&templateId=` trả hai bậc đầu (`PrintService.startLanguage`); bậc ba chỉ trình duyệt
biết. Mẫu có cột `defaultPrintLanguage` (sửa ở ngăn kéo của mẫu trong Mẫu in, `PATCH /api/print/templates/:id`). Yêu cầu in mang
`language`; thiếu thì máy chủ tự chọn như trên (chứng từ, mẫu, tiếng Việt), mỗi chứng từ của một lượt in nhiều bản theo ngôn ngữ riêng
của nó. Lượt in nền lưu `language` trong `request`. Nhãn lựa chọn và trạng thái do trình duyệt dịch (`usePrintLabels`) dịch theo
ngôn ngữ in chứ không theo giao diện (`t(key, { lng })`). Số vẫn viết theo kiểu Việt Nam (`1.234,5`) ở mọi ngôn ngữ, như Frappe
theo định dạng số của hệ thống chứ không theo ngôn ngữ. Số tiền bằng chữ (`...Words`): tiếng Việt, tiếng Anh (`VND One million ... only`,
dạng `money_in_words`), tiếng Trung để trống và mẫu giấu dòng đó (`{d.x:ifEM():hideBegin}`).

**Mẫu không theo ngôn ngữ và ô chọn (24/12/2026).** Mỗi mẫu trả `followsLanguage`: mẫu app cấp chưa ai sửa mà tệp
không có `{t(` (mẫu của Thông tư) là `false`; mẫu tự tải hay đã sửa luôn `true`. Đọc tệp một lần cho mỗi bản sửa. `false`
thì máy chủ in tiếng Việt dù được hỏi gì (cả số bằng chữ), hộp In và ngăn mẫu không hiện ô ngôn ngữ. Số tiền bằng chữ lưu
trên chứng từ (`inWords`) được viết lại theo ngôn ngữ in (`documentData`); ngôn ngữ chưa có chữ thì để trống.
`GET .../language` trả thêm `templateId` là mẫu sẽ in: hộp In chọn sẵn đúng mẫu đó và chỉ in sau khi biết mẫu và ngôn ngữ.
Không có mục "Mẫu mặc định"; in nhiều phiếu của loại có mẫu theo điều kiện mới có "Tự chọn theo từng phiếu". Một mẫu thì
không hiện ô chọn. Tên mẫu hiện hai dòng (`templateNameLines`: ngoặc cuối "Mẫu số…" hay "mẫu in chuẩn" xuống dòng nhỏ),
tên lưu không đổi.

**Nhãn trong mẫu.** Mẫu do app cấp viết nhãn bằng khoá locale, không bằng chữ: `scripts/print/words.ts` đổi khoá `print.sheet.number`
(hay tiêu đề trường của loại chứng từ) thành dấu của bộ máy `{t(print.sheet.number)}` trong mẫu theo ngôn ngữ in, hoặc thành chữ
tiếng Việt cố định trong mẫu luật. Bản dịch của dấu đọc ở lúc chạy từ ba tệp `client/locales/print/*` (nhóm `sheet`) và
`server/print/document-words.ts` (do `build-document-templates.ts` sinh, chứa tiêu đề trường của các mẫu chuẩn); thêm nhãn mới thì
thêm khoá vào ba tệp locale rồi chạy lại hai script. Câu có thẻ dữ liệu (`datePosting`, `datePrinted`, `currencyUnit`) mang luôn thẻ
trong bản dịch, nên mỗi ngôn ngữ xếp ngày, tháng, năm theo cách của nó. Một mẫu tự tải lên cũng dùng được `{t(khoá)}` với các khoá
này; khoá không có bản dịch thì in chính khoá.

**Mẫu luật giữ tiếng Việt cố định** (nhóm A, nêu một lần): Phiếu thu `01 - TT` (`paymentEntry.receipt`), Phiếu chi `02 - TT`
(`paymentEntry.payment`), B01-DN, B02-DN, B03-DN gián tiếp và trực tiếp (`tt99.*`): các mẫu có số hiệu theo Thông tư 99/2025/TT-BTC.
Hai script dựng chúng bằng chữ Việt, không có `{t()}`, nên ngôn ngữ in không đổi gì ở đó. Theo ngôn ngữ in: Phiếu kế toán, hai
hoá đơn nội bộ (bán, mua), ba báo cáo theo cây tài khoản, hai mẫu của nhắc nợ và mọi mẫu in chuẩn của các loại chứng từ kế toán khác.
Ba báo cáo theo cây tài khoản: `PrintTarget.labels` là hàm theo ngôn ngữ in, trang báo cáo dịch `rowLabel` (hàng không phải tài khoản) và
`columnLabel` (tên cột kỳ, theo khoá cột) bằng `t(key, { lng })`; câu kỳ ("Tại ngày…", "Từ ngày … đến ngày …") và tên tiền tệ
lấy ở máy chủ (`treeData`, khoá `print.sheet.periodAsAt/periodRange`). Tên tài khoản là dữ liệu, không dịch. Trình duyệt chỉ tải
ngôn ngữ đang hiển thị, nên `usePrintLanguageReady` nạp bản dịch của ngôn ngữ in trước khi dựng nhãn (nếu không, `lng: 'zh-CN'` lúc
giao diện là tiếng Việt rơi về tiếng Việt/Anh). Ba báo cáo TT99 vẫn tiếng Việt cố định.

**Mẫu chuẩn và mẫu riêng.** Cột `seedHash` giữ SHA-256 của tệp app đã cấp lần cuối. Mẫu có `seedKey` mà bản sửa đang dùng còn băm
đúng `seedHash` là mẫu chuẩn (chưa ai sửa); lệch (đã tải bản sửa lên, hay dùng lại bản sửa cũ) là mẫu của người dùng (`edited`, nhãn
"Đã sửa"). `PrintService.seedNow` chạy một lần mỗi tiến trình: mẫu chuẩn mà tệp mới của bản phát hành khác `seedHash` thì thêm một
bản sửa mới (bản cũ vẫn còn, ghi chú "Updated to the file of the new release"), đổi `currentRevisionId` và `seedHash` bằng một câu
`UPDATE` có điều kiện `currentRevisionId` và `seedHash` còn như cũ; hai tiến trình cùng chạy thì bản sửa số `n+1` trùng khoá duy nhất
`(templateId, revision)` nên chỉ một bên ghi được. Mẫu riêng không bao giờ bị viết đè. Tên, bật tắt, mặc định, điều kiện và ngôn ngữ
mặc định của mẫu chuẩn không bị đổi khi cập nhật (chỉ tệp). Một mẫu tải lên không có `seedKey`, luôn là mẫu riêng. Migration
`202612011200_print_language` thêm hai cột và gán `seedHash` cho mẫu đã cấp từ trước bằng băm của bản sửa 1.

Test: `tests/server/print-language.test.ts` (thứ tự chọn ngôn ngữ, nhãn tiếng Anh, tiếng Việt, tiếng Trung đọc lại bằng `pdftotext`,
mẫu luật luôn tiếng Việt, mẫu chưa sửa được cập nhật và mẫu đã sửa giữ nguyên, hai tiến trình cùng cập nhật),
`tests/database/print-language-migration.test.ts`.


## Hai chế độ kế toán trong in (2026-12-09)

Báo cáo Thông tư 133 có khoá in riêng `tt133.b01a|b01b|b02|b03|f01` (mẫu `tt133.*` trong `seeds.ts`, tệp `b01a-dnn.docx`…), khoá `tt99.*` giữ nguyên. Phiếu thu/chi dùng chung loại chứng từ `paymentEntry` nên hai chế độ có mẫu riêng (`paymentEntry.receipt|payment` cho 99, hậu tố `.tt133` cho 133); `REGIME_SEEDS` ghi mẫu nào thuộc chế độ nào và `PrintService.pick()` bỏ mẫu cấp sẵn của chế độ kia theo `deps.framework`. Dữ liệu F01: `trialData` trong `report-data.ts` (tài khoản cấp 1, tổng = tổng các dòng in). Thẻ chung của năm: `period.yearText`. Dựng lại mẫu: `pnpm exec tsx scripts/print/build-templates.ts` (zip không cố định thời gian nên mọi tệp `.docx` đổi byte dù nội dung như cũ).

## Mẫu in làm lại (2026-12-12, docs/design/lam-lai-5-module.md)

`templates.tsx` is a plain DataTable (Tên mẫu, In cho, Tệp with a Word/Excel icon, Mặc định ✓, Cập nhật); the filter Tất cả/Mẫu riêng/Mẫu chuẩn is a select in the toolbar and only own templates carry a badge. The template drawer (`template-drawer.tsx`) leads with the PDF preview (`preview.tsx`: the template tried on the newest record of its type via `GET documents/:type/records?limit=1`, a report on its default period; the print counts as a preview, `erp.print` manage), then In thử / Tải về / Thay tệp, the switch "Mặc định cho [loại]", the default language and the revisions. A type with no record yet shows `printRedo.noRecord` instead of a preview (the old record picker is gone: no server endpoint previews without a record). `upload-drawer.tsx` names the template from the file name; the note of a version is asked only when replacing a file. Data tags (`tags.tsx`): the meaning column is the plain name of the field (`printRedo.tags.<tag with . as _>`); clicking a tag copies it. Đầu thư, Điều khoản and Tiêu đề in are shared catalog pages (`client/pages/catalogs/list-page.tsx`): their head block is the shared component's, not changed here.

## Round 2 of the owner's review (2026-12-12, docs/design/vong-2-in-an-ai.md)

- A group of tags, a kind of action in the Nhật ký, a file type (Word blue, Excel green) each keep their own tinted icon through `IconTile` and `tone-*` tokens; an icon that would be the same on every row of a list (every document type) is not drawn.
- Nhật ký filters by one select, not a row of six buttons (more than four choices is a select).
- The Thẻ dữ liệu table is three columns only from 768px; below that it is a list of tags, each a button that copies (a three-column table cut at 390 was a defect). Never let a table of settings scroll sideways on a phone when each row can be a card.
- A catalog card (Đầu thư, Điều khoản) shows a yes/no field by its name when it is yes and not at all when it is no; the card never prints a raw `true`.
- Screens and flows to open after a change: `storage/ui-workflow/vong-2-in-an-ai/chup-print.mjs` and `chup-print-flow.mjs` (list, search, drawer with preview, upload drawer, tags, log, the three catalogs).

### Mẫu in là lưới ảnh trang đầu (2026-12-12, docs/design/vong-2-in-an-ai.md)

- Trang Mẫu in mặc định là lưới thẻ (`templates-gallery.tsx`); "Danh sách" (bảng cũ) vẫn có, lựa chọn nhớ trong trình duyệt. Thẻ nào cũng phải cho thấy bản in, không chỉ tên.
- Ảnh trang đầu do máy chủ dựng: `GET /api/print/templates/:id/thumbnail` (cần `manage`), dựng từ tệp của bản hiện hành với dữ liệu mẫu, lưu ở `print-thumbnails/v1/<revisionId>.png`; bản mới là ảnh mới (địa chỉ ảnh mang `?v=<revisionId>`). Dựng từng ảnh một (`inThumbnailLine`), không bao giờ nhiều LibreOffice cùng lúc; ảnh chỉ tải khi thẻ gần màn hình. Đổi cách dựng thì tăng `v1`.
- Form tải mẫu dùng `FeedbackForm`, không dùng `<form>` thường: form thường luôn hỏi "Bỏ các thay đổi?" sau khi lưu. Sau khi xoá mẫu, làm mới mọi truy vấn trừ truy vấn của mẫu vừa xoá (nếu không ngăn còn mở sẽ gọi lại và nhận 404).

## Vòng 3: mật độ (2026-12-12, docs/design/vong-3-day-dan.md, bản phác storage/ui-workflow/vong-3/in-an-ca-nhan/v2/)

- **Mẫu in**: lưới thẻ dày (`templates-gallery.tsx`, 6 đến 9 thẻ một hàng ở 1440, `minmax(7.25rem,1fr)`): mỗi thẻ chỉ có ảnh trang, tên, chip "Mẫu riêng" hoặc "n mẫu"; không dòng phụ, không biểu tượng Word/Excel. Danh sách (`templates.tsx`) là bảng dày: Loại, Mẫu đang dùng ("Mẫu chuẩn" mờ, hoặc chip Mẫu riêng và tên), Tệp, In 30 ngày (`GET print/stats`, số 0 khi chưa in, để trống khi chưa đọc được), Cập nhật. Mặc định là Danh sách khi có trên 20 loại (`LIST_BY_DEFAULT_OVER`); lựa chọn của người dùng (`erp2.print.templates.layout`) thắng mặc định.
- **Bảng nhỏ của trang cá nhân** (thiết bị, API key, loại thông báo) dùng `#components/dense-table` (`DenseTable`, `DenseTableFrame`): dòng 38px (44px khi chạm), chữ 13px, đường kẻ dọc mảnh. Hàng tiêu đề là của `styles.css` (không ghi đè được bằng class tiện ích, `[data-slot='table-head']` không nằm trong layer). Dưới 640px (`useNarrow`) mỗi dòng thành một thẻ. Bảng cần sắp xếp, lọc, phân trang vẫn là `DataTable`.
- **Còn theo bản cũ, chưa dựng lại theo v2** (không có bản phác v2): ngăn mẫu (`template-drawer.tsx`), tải mẫu mới, Nhật ký, Thẻ dữ liệu, trang Agent, Tạo khoá. Ngăn mẫu đã có "Lần in gần nhất" dạng danh sách dày chứ chưa có hàng ô số.
- Ảnh chụp thật và kịch bản: `storage/ui-workflow/vong-3/in-an-ca-nhan/build/chup.mjs <rộng> <tên màn>...` (đăng nhập bằng API, đọc `/root/.config/erp2-e2e.env`, không in mật khẩu).

## Bộ đếm lượt gọi của API key (DUY NHẤT, 2026-12-12)

`server/security/api-key-usage.ts`: `ApiKeyUsage.hit(keyId)` (một `INCR` Redis mỗi lượt gọi, qua `apiKeyUsageMiddleware`), `ApiKeyUsage.counts(keyIds, days)` (mỗi ngày một số, hôm nay đứng đầu, tối đa `KEEP_DAYS` = 8 ngày), lấy bằng `apiKeyUsageOf(app)`; không có Redis thì mỗi tiến trình đếm riêng. Đọc từ trình duyệt: `GET /api/me/apiKeyUsage?ids=a,b` (`server/routes/api-key-usage.ts`, chỉ trả khoá của chính người gọi), hook `useKeyUsage(ids)` ở `client/pages/me/api-keys/shared.ts`. Trang API key trong Cài đặt hệ thống phải dùng lại bộ đếm này, không dựng bộ đếm khác; nếu cần khoá của mọi người thì thêm một route có quyền quản trị ở cạnh route `me`, vẫn gọi `counts()`.

### Vòng 3 đợt hai: mật độ còn lại

Bảng ngắn (Nhật ký in, Thẻ dữ liệu) dùng `DenseTable` (`#components/dense-table`): dòng 38px (44px khi chạm), chữ 13px. Ngăn mẫu in: từ `@2xl` hai cột (xem trước bên trái, nút/công tắc/số lượt in/các mẫu cùng loại bên phải), nút "In thử/Tải về/Thay tệp" xếp dọc ở cột phải; điện thoại một cột, khung xem trước cao tối đa 42dvh. Danh sách mẫu in ở 390 là dòng 44px trở lên (`data-testid='print-row'`): tên, số lượt in 30 ngày, mẫu đang dùng (hoặc "Mẫu chuẩn").

## Đầu trang của chứng từ in (2026-12-15, storage/ui-workflow/vong-3/dau-trang-ban-in/)

Chứng từ in thật có cùng "Đầu trang khi in" với thẻ ở trang Công ty: logo bên trái; bên phải tên công ty in hoa đậm (14 pt), rồi Mã số thuế, Địa chỉ, Điện thoại cùng Email trên một dòng, Website (10 pt); một đường kẻ ngang dưới cùng.

- **Một khối dùng chung**: `scripts/print/page-head.ts` (`pageHead(width, words)`), gọi từ `build-templates.ts` (`phieu-ke-toan`, `hoa-don-ban`, `hoa-don-mua`) và `build-document-templates.ts` (mọi `*-chuan.docx`, `dunning-thu-nhac-no`). Nhãn đi qua `sheet('taxId'|'address'|'phone'|'email'|'website')`, nên theo ngôn ngữ in. Khối cũ "Đơn vị/Địa chỉ/Mã số thuế" ở các mẫu này đã bỏ.
- **Mẫu biểu của Thông tư KHÔNG dùng khối này**: phiếu thu 01-TT, phiếu chi 02-TT (cả hai chế độ), B01 đến B09, F01 và ba báo cáo theo cây tài khoản giữ đầu mẫu Thông tư quy định ("Đơn vị", "Địa chỉ", "Mẫu số"). Test `print-page-head.test.ts` khoá điều này: chỉ `*-chuan`, `hoa-don-*`, `phieu-ke-toan`, `dunning-thu-nhac-no` có `{d.letterHeadImage}`.
- **Dòng không có dữ liệu thì ẩn cả nhãn** (`{d.company.x:ifEM():hideBegin}`; các cặp ẩn lồng nhau chạy được trên Carbone 3.2.3). Điện thoại và Email chung một dòng: Email nằm trong cùng đoạn, có cặp ẩn riêng; khi không có điện thoại, Email thành dòng riêng (`ifNEM`). Có logo thì khối là bảng 2 cột không viền; không có thì các dòng chữ dồn trái. Tắt "In tiêu đề công ty" (`letterhead: false`) làm `company` rỗng và `headPicture` trả ảnh rỗng, nên cả khối, đường kẻ cũng mất.
- **Ảnh**: `headPicture(ownImage, companyLogo, letterhead)`: ảnh của Đầu thư đang dùng cho chứng từ (hoá đơn có `letterHead`), nếu không thì `companyLogo` của công ty, nếu không thì không ảnh. Cỡ lấy từ chính ảnh (giữ tỉ lệ): cao tối đa 18 mm (68 px), rộng tối đa 50 mm (189 px); `pictureSizes` đọc `letterHeadImageWidth/Height`. `{...data, ...common}`: `common()` ghi đè `letterHeadImage` của hoá đơn bằng kết quả này.
- **Giới hạn đã kiểm**: ảnh PNG, JPEG, GIF được vẽ. WebP (công ty cho phép tải lên) và SVG thì LibreOffice không vẽ trong tệp Word: `headPicture` bỏ ảnh đó, thử ảnh kế tiếp, rồi in chữ dồn trái. Muốn logo WebP lên bản in thì tải lại PNG hay JPEG ở trang Công ty.
- **Mẫu tự tải lên**: dùng được `{d.letterHeadImage}` (alt text của ảnh giữ chỗ, id 101) và `{d.company.*}`; câu hướng dẫn ở ngăn tải mẫu (`lam-lai-chung-tu` › `logo`) đã nói đúng. Thẻ `{d.letterHeadImage}` nằm trong `COMMON_TAGS` (`tags.ts`) nên mọi đích đều nhận.
- **Dựng lại**: `pnpm exec tsx scripts/print/build-templates.ts` rồi `pnpm exec tsx scripts/print/build-document-templates.ts`; mẫu đã gieo nhận bản mới qua `seedNow` (mẫu chuẩn chưa sửa), mẫu riêng không bị đè. Ảnh trang đầu ở trang Mẫu in dựng từ dữ liệu mẫu (không logo) nên chỉ thấy phần chữ.
- Test: `tests/server/print-page-head.test.ts`.

## Mẫu in của chứng từ kho: 01-VT, 02-VT, 05-VT (K2p, 2026-12-16)

Phiếu kho in trên Mẫu số 01 - VT (Phiếu nhập kho, mục đích Nhập) hay 02 - VT (Phiếu xuất kho, mục đích Xuất và Chuyển); Kiểm kê in trên 05 - VT (TT99 "Biên bản tổng hợp kiểm kê…", có "Số:", "Ban kiểm kê/Hội đồng kiểm kê"; TT133 "Biên bản kiểm kê…", không "Số:", "Ban kiểm kê"). Mỗi mẫu có tệp riêng cho từng chế độ (`phieu-nhap-kho-01-vt[-133].docx`, `phieu-xuat-kho-02-vt[-133].docx`, `bien-ban-kiem-ke-05-vt[-133].docx`; seed `stockEntry.receipt|issue[.tt133]`, `stockReconciliation.count[.tt133]` trong `REGIME_SEEDS`), `PrintService.pick()` chọn theo chế độ của công ty. 01 - VT có điều kiện `purpose = materialReceipt`; 02 - VT không điều kiện nên phiếu Xuất và phiếu Chuyển rơi vào đó. Nút In là mục "In" sẵn có của trang bản ghi chứng từ, không cần nối thêm.

- Chữ in sẵn lấy từ `tests/fixtures/circulars/kho/vt-forms.json` (chép từ lớp chữ Công báo); `scripts/print/build-stock-templates.ts` dựng sáu tệp và CHỈ ghi sáu dòng đó vào `shipped-templates.ts` (không chạy lại `build-templates.ts` chỉ vì thế: nó đổi byte mọi tệp). Đối chiếu từng chữ với Thông tư: `node storage/ui-workflow/kho/k2p/doi-chieu.mjs` ghi `doi-chieu.md`, phải không còn dòng Khác.
- Số liệu ở `d.vt.*` (`server/print/stock-print.ts`, `stockTags`): Nợ và Có là các tài khoản của bút toán thật của phiếu (`liveGlOf`; chuyển kho giữa hai kho không có bút toán nên là chấm chấm), kho và địa điểm lấy từ dòng, dòng hàng, cộng và số tiền bằng chữ lấy từ số đã lưu. Chỗ mẫu có mà app không giữ dữ liệu thì để chấm chấm hay ô trống: người giao, người nhận, "Theo … số … của", số chứng từ gốc, cột "Theo chứng từ" và "Yêu cầu", ban kiểm kê, ba cột phẩm chất của 05 - VT, giờ kiểm kê khi không đặt giờ.
- Luật không có mẫu cho chuyển kho trong một đơn vị: phiếu Chuyển in trên 02 - VT, kho xuất ở "Xuất tại kho (ngăn lô)", kho nhập nằm cuối dòng "Lý do xuất kho". Dòng này in Diễn giải của phiếu; phiếu không có diễn giải thì in tên loại phiếu (ví dụ "Xuất dùng nội bộ"); phiếu Chuyển thêm ", chuyển đến <kho nhập>". Mẫu 05 - VT không có chỗ cho tên kho: "Bộ phận" ở góc trái giữ tên kho của biên bản.
- **Chính tả theo ảnh trang gốc khi có ảnh**: TT99 in "hoá", "HOÁ", "Uỷ viên" (lớp chữ viết "hóa", "Ủy"), nên fixture TT99 theo ảnh (tên cột B của 01-VT và 02-VT nằm ở `forms[x].columns` của từng chế độ, ghi đè cột chung); TT133 không có ảnh nên theo lớp chữ. `doi-chieu.mjs` so nghiêm từng dấu, không gộp hoá/hóa. Mẫu 05-VT TT99 ghi "Theo sổ kế toán" (ảnh in "sổ").
- **Tồn đầu kỳ KHÔNG in trên 05-VT** (nó không phải kiểm kê): mẫu chuẩn chung `openingStock-chuan.docx` (đầu trang công ty, "Phiếu nhập tồn đầu kỳ", Số và ngày, bảng Mã hàng, Tên mặt hàng, Kho, Đơn vị tính, Số lượng, Đơn giá, Thành tiền, dòng Cộng), một tệp cho cả hai chế độ (không có trong `REGIME_SEEDS`), seed `stockReconciliation.opening` điều kiện `purpose = openingStock`; 05-VT nay có điều kiện `purpose = stockReconciliation`. Số liệu `d.vt.rows[i].{no,code,name,warehouse,uom,qtyText,rateText,amountText}` và `d.vt.totalText` (`openingPrint`). Đây là mẫu duy nhất của nhóm kho dùng khối đầu trang công ty.
- Mẫu của Thông tư giữ đầu mẫu Thông tư ("Đơn vị", "Bộ phận", "Mẫu số"), không dùng khối đầu trang chung.
- Test: `tests/server/stock-print.test.ts` (mẫu đúng theo chế độ, chữ khớp fixture, thẻ nằm trong danh sách thẻ), `stock-print-tt99.test.ts` và `stock-print-tt133.test.ts` (in phiếu thật qua route: số, ngày, kho, dòng, Nợ/Có, cộng, tiền bằng chữ). `STOCK_PRINT_OUT=<thư mục>` giữ lại các PDF.

## Sổ nhật ký mua hàng và sổ ngoại tệ (MH4f)

- Sổ in theo mẫu phía server như sổ kho: một mục báo cáo mỗi chế độ (`tt99.s03a3dn`, `tt133.s03a3dnn`; `tt99.s32dn`, `tt99.s33dn`, `tt133.s13dnn`, `tt133.s14dnn`), dữ liệu ở `server/print/buying-journal-data.ts` (`d.jn`) và `fx-book-data.ts` (`d.fx`), mẫu dựng bằng `scripts/print/build-buying-journal-templates.ts` và `build-fx-book-templates.ts` (chỉ ghi lại các tệp của chính chúng và dòng của chúng trong `shipped-templates.ts`).
- Sổ ngoại tệ lấy số liệu từ chính bộ đọc của màn hình (`fxBookKeys`, `readFxBook`) và các dòng của biểu mẫu Excel (`fxRows`), nên bản in và tệp Excel giống nhau, kể cả ô "x". Mỗi sổ (tài khoản, đối tượng, loại tiền) một trang; kỳ không có sổ nào thì in biểu mẫu trắng. Nút: menu ⋯ của màn hình, "In theo mẫu".
- **Carbone lặp từ đoạn đầu tiên có thẻ `[i]`**: muốn mỗi tờ lặp cả đầu mẫu (Đơn vị, Mẫu số, tên sổ), đặt thẻ rỗng `{d.xxx.pages[i].marker}` ở đoạn đầu tiên (đã sửa cho S03a3: trước đó chỉ bảng và chân trang lặp, đầu mẫu chỉ in một lần).
- Đối chiếu từng chữ: TT99 trang 532, 533 của bản quét (đọc bằng hình), TT133 `tt133full.txt` dòng 13087-13160; bảng đối chiếu ở `docs/design/ngoai-te-dac-ta.md` 4.3. Test: `tests/server/fx-book-print.test.ts`, `buying-journal-print.test.ts`.

## Thẻ tài sản và phiếu sửa chữa (TS0 2026-12-19)

`asset-chuan` và `assetRepair-chuan` dùng `HIDE_EMPTY_TABLE` trong `scripts/print/build-document-templates.ts`: mỗi bảng dòng (kể cả tiêu đề)
nằm trong khối `{d.<dòng>:ifEM():hideBegin}`…`hideEnd`, nên khi Kế toán tắt không in "Sổ khấu hao" hay bảng hoá đơn mua, dù rỗng.
Thẻ in thêm số serial và hãng sản xuất (`EXTRA_FIELDS`); phiếu sửa chữa in số thẻ và tên thật (`assetNumber`, `loadDocument` trong
`server/print/service.ts`) và người sửa. Đổi mẫu thì chạy lại `pnpm exec tsx scripts/print/build-document-templates.ts`, đừng sửa tay
`document-seeds.ts`.


## Mẫu "Báo giá" (Bán hàng đợt 1, 2026-12-19)

Mẫu chuẩn của báo giá, thư gửi khách, đi theo khuôn của "Đề nghị báo giá": `scripts/print/build-quotation-template.ts` ghi
`server/print/templates/quotation-chuan.docx` và `server/print/quotation-template.ts` (hạt `quotation.standard`, nối vào `seeds.ts` cạnh `RFQ_SEEDS`).
Đổi mẫu thì sửa script rồi chạy `pnpm exec tsx scripts/print/build-quotation-template.ts`, đừng sửa tay hai file sinh ra. Nội dung: tiêu đề thư của công ty
(`pageHead`), "Kính gửi" khách, người liên hệ, địa chỉ, số và ngày, "Có giá trị đến", bảng hàng (STT, tên hàng, Số lượng, ĐVT hai cột, đơn giá, thành tiền),
cộng tiền hàng, thuế (chỉ in khi lớn hơn 0), chiết khấu (như thuế), tổng cộng kèm mã tiền tệ, số tiền bằng chữ, điều khoản, chỗ ký. Chữ lấy từ `print.sheet.*`
(`quotationTitle`, `quotationValidTill`, `quotationSigner`, `discount`), nên theo ngôn ngữ in. Mục "In" của ngăn báo giá in đúng mẫu này; đơn bán hàng chưa có mẫu.
Bản gửi khách (`server/sales/quotation-send.ts`) chỉ đưa vào dữ liệu in các trường nằm trong danh sách `SENT_FIELDS` và `SENT_LINE_FIELDS`, để một trường
nội bộ thêm sau (ghi chú, lý do mất) không tự ra ngoài.
Tiêu đề thư có logo, tên công ty, MST, địa chỉ, điện thoại và email (`page-head.ts`): chúng đến từ khối `company` và `letterHeadImage` của `PrintService.common`, không nằm
trong `SENT_FIELDS`. Kiểm bằng `tests/server/sales-quotation-print.test.ts` (đặt công ty có logo, in PDF, đọc chữ và ảnh; `QUOTATION_PDF_OUT=<file>` giữ lại PDF để xem trang).
Bảng dòng của mẫu này thẳng lề với chữ: `table({ indent: 70 })` dời bảng sang phải đúng lề ô (70 twips) và bảng thu hẹp tương ứng. Mẫu Yêu cầu báo giá chưa đổi (bảng vẫn thò ra lề trái bằng lề ô).
