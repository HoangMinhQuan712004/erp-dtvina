# Vietnamese interface: no English words

Owner order, 2026-12-02: when a person picks Vietnamese, every word they read is Vietnamese. This rule says what stays English, which Vietnamese word each business name has, where English comes from, and how to look for it.

## What may stay English

- The technical terms the owner kept: agent, coding agent, prompt, runner, Skill, plugin, collection, migration, seed, schema, endpoint, route, token, webhook, queue, provider, lifecycle, workflow, realtime, model, API key, Web Push, User-Agent, IP. On the background-jobs page also `worker` and `backend` (owner, 2026-11-20).
- Product, format and key names: Superbase, Gmail, Excel, Word, PDF, VND, USD and other currency codes, account codes, Enter, Ctrl, Esc, Delete, and the names in `NAMES` and `KEEP` of `scripts/i18n/english-words.mjs`.
- Form codes of the circulars: `DN` and `DNN` (doanh nghiệp, doanh nghiệp nhỏ và vừa) are the circulars' own suffix in B01a-DNN, B02-DNN, F01-DNN, and `DNNKLT` (không đáp ứng giả định hoạt động liên tục) and `DNSN` (doanh nghiệp siêu nhỏ) in B01-DNNKLT, B01-DNSN, B02-DNSN; all are in `KEEP`, and none is English. `CP` in the decree number "80/2021/NĐ-CP" is also kept.
- Data a person typed (a customer's name, a note) is never translated.
- The kept words live in one place, `scripts/i18n/english-words.mjs` (`KEEP`, `NAMES`). A new word goes there only when the owner keeps it.
- Nothing else, including the business names of ERPNext (Submit, Amend, Dunning, Payment Entry, Journal Entry, Cost Center, Draft, Cancelled…), and not in brackets after a Vietnamese word either: write "Xoá số lẻ", never "Xoá số lẻ (write-off)".

## One concept, one Vietnamese name

| English                                         | Vietnamese in this app                                                                                                                                                         |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| file                                            | tệp                                                                                                                                                                            |
| link                                            | liên kết                                                                                                                                                                       |
| menu                                            | trình đơn                                                                                                                                                                      |
| logo                                            | biểu trưng                                                                                                                                                                     |
| website                                         | trang web                                                                                                                                                                      |
| module (a row of the permission matrix)         | mô-đun                                                                                                                                                                         |
| server                                          | máy chủ                                                                                                                                                                        |
| process                                         | tiến trình                                                                                                                                                                     |
| service (model service)                         | dịch vụ (dịch vụ model)                                                                                                                                                        |
| view (database)                                 | khung nhìn                                                                                                                                                                     |
| index (database)                                | chỉ mục                                                                                                                                                                        |
| check (constraint)                              | ràng buộc kiểm tra                                                                                                                                                             |
| naming series                                   | mẫu số                                                                                                                                                                         |
| Submit / Cancel / Amend                         | Duyệt / Huỷ / Sửa đổi                                                                                                                                                          |
| Draft                                           | Nháp                                                                                                                                                                           |
| Dunning                                         | Phiếu nhắc nợ                                                                                                                                                                  |
| Journal Entry                                   | Phiếu kế toán                                                                                                                                                                  |
| Journal Entry lines (accounts table, first tab) | Định khoản (a debit and a credit line; the tab reads "Định khoản N")                                                                                                           |
| General Ledger of a document (ledger tab)       | Bút toán (the same name on every accounting document)                                                                                                                          |
| Journal Entry `user_remark` / `remark`          | Diễn giải (the wide box the user types, above the tabs) / Diễn giải tự động (the line the server writes until "Diễn giải tự nhập" is on; ERPNext's "User Remark" and "Remark") |
| Cost Center                                     | Trung tâm chi phí                                                                                                                                                              |
| Mode of Payment                                 | Phương thức thanh toán                                                                                                                                                         |
| advance                                         | trả trước                                                                                                                                                                      |
| write-off                                       | xoá số lẻ                                                                                                                                                                      |
| deposit / withdrawal                            | tiền vào / tiền ra                                                                                                                                                             |
| log                                             | nhật ký                                                                                                                                                                        |
| script (of a letter head)                       | mã lệnh                                                                                                                                                                        |

`scripts/i18n/fix-vi-values.mjs` applies the word swaps and drops English glosses in brackets in every `vi-VN` file; run it again after pasting copy from elsewhere. Capitalised words inside a sentence (the File plugin, the Server entry) are names and stay.

## Where English comes from, and what to do

1. Text written in a `.tsx` component. Every string goes through `t()`. `tests/client/vi-copy-english.test.ts` fails on a new one. The start-up error (`client/startup.tsx`) has no translation runtime, so it holds its own table in three languages.
2. Text the server sends. Notices, e-mail and the type names in them are written in the recipient's language: `server/locales/`, and for the title of a catalog or document type `clientWord` (`server/shared/client-words.ts`), which reads the client's words so the server never names a type by its key (`bankTransaction`, `customer`). An error shown to a person has a `docs.errors.<REASON>` key in every language; the English `message` is only the fallback.
3. A plugin's own words. Plugins ship `vi-VN`; where one is missing or English, add an `overrides` block for the package in `client/locales/vi-VN.ts`. `node scripts/i18n/plugin-vi.mjs` lists the gaps.
4. Data the app creates. Records made by a seed or a migration carry Vietnamese names, as ERPNext's `install_fixtures.py` does through `_()`. Rename old ones with a new migration that touches only records still carrying the seed's name (see `202612020100_vietnamese_default_names`).
   What the database keeps that a person reads later is a code and its facts, never English text: a failed submission-queue request stores `{"code","params","message"}` (`encodeFailure` in `server/documents/submission-queue.ts`); the notice words it with `failureText` (the client's `docs.errors.<code>`), and the queue screens do the same (`failureText` in `client/components/submission-queue/model.ts`); rows with plain text still read as they are. The Inbox plugin stores only a ready title and body, so a notice is worded in the recipient's language when it is sent and names its type through `clientWord`, never by its key. The samples of a notice type are written in the application's default language (Vietnamese). Old rows of the development database were moved by `202612020200_stored_notices_by_code`.
5. Dates, numbers, money: format with the interface language (`i18n.language` or `useLocale()`), never `toLocaleString()` without a locale.
6. A library's own English label (cmdk's list says "Suggestions", the breadcrumb's hidden "More") is replaced where the component is used: `CommandList label={t(...)}`, and `client/components/breadcrumbs.tsx` draws its own ellipsis. Never edit `client/components/ui/`.
7. Keys that are missing fall back to English at run time: the scan below finds them on the real pages.

## How to look

- `npx tsx scripts/i18n/vi-values.ts`: English words left in the client's Vietnamese words.
- `npx tsx scripts/i18n/server-vi.ts`: the same for `server/locales/vi-VN.ts`.
- `node scripts/i18n/hardcoded-tsx.mjs`: text hard-coded in components. `node scripts/i18n/english-strings.mjs server`: English sentences in server code (many are developer messages; check each one reaches a person).
- `node scripts/i18n/db-names.mjs`: names in the development database that read as English (read-only).
- `node scripts/i18n/scan-vi.mjs <label> [--locale vi-VN] [--max 110] [--width 1440] [--shots dir]`: signs in with the test account (`/root/.config/erp2-e2e.env`), crawls the pages, opens tabs, "new / filter / export / print" buttons, ⋯ menus and their dialogs (never confirms), and writes `/tmp/erp2-tiengviet/scan-<label>.json`; `node scripts/i18n/show-scan.mjs <label>` prints it. Heavy: run under `flock /tmp/erp2-heavy.lock`, one browser at a time.
- Look at the page itself in each language after a change: Vietnamese is longer than English, so check 1440 and 390 wide, light and dark, for text that overflows or is cut.
- `node scripts/i18n/scan-leak.mjs <label> --locale en-US|zh-CN`: the same crawl for the other two languages; it lists every Vietnamese word a person can read (output `/tmp/erp2-tiengviet/scan-<label>.json`, print with `show-scan.mjs`). The signed-in person's saved language wins over the browser's, so the script answers the read of `/api/users/me/preferences` with the language under test; the test account's saved language is never changed (do not change it for a scan: other runs share the account). Default records the application created (a unit named "Kế toán", a country) show up as data: they are named in the install language and are not translated for the viewer, as ERPNext does. A Vietnamese word anywhere else is a leak.
- `tests/client/locale-no-vietnamese.test.ts`: no Vietnamese letter in the client's or the server's en-US and zh-CN words. `tests/client/vi-copy-english.test.ts`: no English word in vi-VN, none hard-coded in a `.tsx`. `tests/client/locale-key-parity.test.ts`: the three languages carry the same keys.

## Long Vietnamese words and layout

Vietnamese is about 20 to 40 percent longer than English. After a change of words look at the page at 1440, 1024, 768 and 390 (touch), light and dark; nothing may be cut, overflow, or push the page sideways at 390. Fix with layout, never by shortening the words to English: give a column `meta.minWidth` / `meta.wrap` (DataTable), drop `whitespace-nowrap`, let a button label wrap onto a second line in a flex row. `tests/playwright/responsive-check.mjs` reports overflow, one-word-per-line and cut headings; its "one word per line" and "clipped by its container" lines on `<span>` rows of a flex line (a key hint such as `Ctrl ↵`, the IP column of a table that scrolls on purpose) are false alarms: look at the picture before changing anything.
A diagram's screen-reader label of an edge without a name uses the names of its two states (`nodeName` in `client/components/flow-diagram.tsx`), never their ids.

## Product name: Superbase (owner order 2026-12-09)

A person reads "Superbase", never "NocoBase", in every language: page titles, the loading screen, the password-reset e-mail (`appName` in `server/config/auth.ts`), invitations (`client.app.title` in `config.yml`), plugin copy and the assistant's answers (a rule in `server/agents/report-guide.ts`). The template's own copy (`client/locales/system/`, replaced by an upgrade) and the plugins' strings are rewritten at export by `rebrand()` in `client/locales/rebrand.ts`, which also holds the per-plugin `overrides`; a new plugin string that says NocoBase gets an entry there. What stays: identifiers a person copies or never reads (`@nocobase/*`, `nocobase-runner`, `nocobase-check/`, Skill names, cookies, localStorage keys, extension folders, `docs.nocobase.com` link target) and the existing account `admin@nocobase.com` (data). `tests/client/rebrand-superbase.test.ts` guards all of this. The logo files in `public/assets/` still draw the NocoBase cube; `logo.png`/`logo-dark.png` carry the word "NocoBase": waiting for the owner's new artwork.
