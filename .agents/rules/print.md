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
| Shipped templates     | `server/print/templates/*.docx` and `server/print/shipped-templates.ts` (the same files as base64, because `tsc` carries no `.docx`), both written by `scripts/print/build-templates.ts`, seeded by `server/print/seeds.ts`; change a template by changing the script and running it |
| Client                | `client/components/print/` (`PrintDialog`, `usePrint`, `PrintButton`), admin `client/pages/print/`, strings `client/locales/print/` |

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

## Writing a template

Tags are Carbone's: `{d.number}`, `{d.postingDate}`, loops with `{d.items[i].name}` and `{d.items[i+1]}`. `GET
/api/print/tags?kind=&key=` lists every tag a target offers with an example; the admin screen shows the same list. The
rules the data keeps:

- Dates are `dd/MM/yyyy` text with `Raw`, `Day`, `Month`, `Year` beside them (`{d.postingDateDay}`); no ISO date or UUID
  reaches a template. Amounts come as a number and as `...Text` (grouped with dots) and `...Words` (in Vietnamese).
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
([build-and-deploy.md](build-and-deploy.md)). LibreOffice Calc is not installed on the dev machine, so an Excel template
prints PDF only where Calc exists; the error says so.

## Rules for writes

Every write route installs `auth.required()` and the `erp.print` check for its action, takes an `Idempotency-Key`
(derived ids come from the key), validates input with `apiValidator()` and describes itself with `describeRoute()`.
Upload, new revision, default, on/off, delete, settings change and every print (preview counted apart) write an audit
row (module `print`, actions `print.*`); the admin screen's own "Nhật ký" tab lists them. Add a new tag by changing the
DTO or report data and its test, never by editing a shipped template alone.

## Verifying

`tests/server/print-renderer.test.ts` (checks, render of 0/1/many lines, special characters, missing converter, timeout,
cleanup), `tests/server/print-routes.test.ts` (401, 403 for each right, refused uploads, revisions, default and delete
rules, shipped templates' tags), `tests/database/print-templates-migration.test.ts`. A change to a shipped template needs
a PDF opened and looked at (`pdftoppm -r 50`), at least one record with several lines.
