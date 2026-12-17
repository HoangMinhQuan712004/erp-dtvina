# Tắt phân hệ và mục nhỏ

Thiết kế: [docs/design/tat-phan-he.md](../../docs/design/tat-phan-he.md). Code: `server/features/`, `server/config/features.ts`.

## Luật khi thêm code

- Loại chứng từ hoặc danh mục mới phải khai trong `server/features/manifest.ts`: một phân hệ (theo `client/lib/module-map.ts`,
  không theo trường `subsystem` của loại), `SHARED_TYPES` hoặc `CORE_TYPES`. Thiếu thì `tests/server/features.test.ts` đỏ.
- Đường `/api/accounting/*` mặc định đóng khi Kế toán tắt. Muốn để mở thì thêm vào `ACCOUNTING_OPEN_PATHS` và test.
- Đường có kiểu chứng từ trong đường dẫn thêm vào `TYPE_PATHS`.
- Đường mở theo id (tác vụ, lần chạy, mẫu in, việc duyệt) và danh sách trộn nhiều loại phải tự lọc theo
  `featuresServiceToken.closed().types`: middleware không nhìn thấy loại ở đó.
- Việc nền tạo chứng từ hoặc gửi thư bọc `unlessOff(container, '<tên>', …)` và khai tên trong `jobs` của mục.
- Quyền `settings` chỉ có nghĩa khi phân hệ bật thì khai trong `permissions`. Không khai `accounting.settings`: màn Công
  ty còn dùng.
- Đường ghi sổ ngầm (`posting`, `server/stock/gl.ts`) không hỏi quyền và không được chặn.

## Các lớp chặn

1. `guardAuthorization` bọc `authz.for`: không ai, kể cả `root`, có quyền trên loại đã tắt. Quyền đã cấp vẫn còn trong dữ liệu.
2. Middleware `erp2/features`: 404 `FEATURE_OFF` theo đường dẫn.
3. `DocumentService`: quyền tự động (người tạo, người liên quan) và ô chọn trỏ vào danh mục đã tắt.

Trạng thái đọc lại mỗi request (`memoizePerRequest`), không giữ trong bộ nhớ tiến trình.

## Trường bị ẩn (2b)

`GET /api/features` trả:

```json
{
  "data": {
    "disabled": ["accounting"],
    "hiddenFields": {
      "item": {
        "fields": ["enableDeferredRevenue"],
        "lines": { "itemDefaults": "*", "taxes": "*" }
      },
      "stockEntry": {
        "fields": ["costCenter"],
        "lines": { "items": ["expenseAccount"] }
      }
    },
    "hiddenSettings": {
      "stock": ["stockCountShortageAccount", "stockCountSurplusAccount"]
    }
  }
}
```

- Khoá ngoài là khoá loại trong sổ đăng ký; `lines` theo khoá bảng con. `"*"` nghĩa là ẩn cả bảng con.
- `hiddenSettings` theo nhóm của `/api/settings/:group`.
- Loại đã đóng hẳn thì không có trong `hiddenFields`.
- Khai ở `server/features/manifest.ts` (`hiddenFields`, `hiddenSettings`). Thêm trường kế toán vào một loại còn mở thì khai ở đây.
- Ghi có kèm trường ẩn thì 400 `FIELD_NOT_ALLOWED`. Đọc, danh sách, lọc, Excel, AI và xem trước không trả trường ẩn. Sửa bản
  ghi thì giá trị ẩn đã lưu được giữ (`server/features/hidden.ts`, theo mặt hàng hoặc diễn giải của dòng).
- Báo cáo, phiếu in và Excel của Kho đọc số dư thẳng từ sổ: khi Kế toán tắt phải bỏ cột và dòng tài khoản
  (`server/features/stock-views.ts`, `server/stock/reports-excel.ts`, `server/print/service.ts`).

## Khi Kế toán tắt

- Màn Công ty đọc và sửa bằng quyền `erp.systemSettings`, chỉ các trường trong `COMPANY_OPEN_FIELDS`
  (`server/features/company-access.ts`).
- Lưu công ty lần đầu tự nạp sơ đồ theo `features.accountingRegime`, mở năm tài chính, bình quân di động, kê khai thường
  xuyên. Đã có sơ đồ thì không cài lại.
- Đường ghi sổ tự mở năm tài chính còn thiếu (`ensureFiscalYearFor`).
- Nhóm hàng tắt: mặt hàng lấy nhóm mặc định của thiết lập kho, chưa đặt thì một nhóm ghi vào tài khoản kho chung (156)
  (`server/features/item-group.ts`).
- Chứng từ kế toán vẫn chọn được khách hàng, nhà cung cấp khi Bán hàng hoặc Mua hàng tắt (`LENT_TO_ACCOUNTING`).
- Test xuyên suốt: `tests/server/features-books.test.ts` (TT133 và TT99).

## Chưa lọc

Thông báo cũ về phần đã tắt rời Hộp thư (danh sách, số chưa đọc, tìm kiếm) và trở lại khi bật lại: `server/features/inbox.ts`
bọc kho thông báo của plugin. Thông báo mới dẫn tới một địa chỉ kiểu khác thì khai cách nhận ra loại ở `aboutOf`. "Đọc hết"
không đánh dấu các thông báo đang ẩn. Số việc chờ duyệt và việc được giao cũng đã lọc.

## Phần client

Client chỉ biết trạng thái qua một nguồn: `client/routing/features-provider.tsx` đọc `GET /api/features` khi biết người
đăng nhập, `client/lib/features.ts` chia cho cả app. Màn bật tắt lưu xong gọi `reload()`, `authorization.invalidate()` và
`forgetAnswers()`, nên không cần tải lại trang. Đọc lỗi thì giữ câu trả lời cũ; chưa đọc được lần nào thì trang thuộc phần
tắt được (`isSwitchableRoute`) không được vẽ.

- Đường vào: chỉ `openRoutes()` (`client/routing/feature-routes.ts`) bỏ route. Router, menu, Ctrl+K, sơ đồ, breadcrumb
  và "Tất cả báo cáo" đọc chung cây đã lọc; không lọc riêng ở từng nơi. Gõ địa chỉ đã tắt thì như địa chỉ sai.
- `MOVED` trong file đó: trang còn dùng khi Kế toán tắt nhưng quyền `accounting.settings` bị đóng (Công ty, Cài đặt
  chung, Thiết lập kho) đổi sang quyền máy chủ hỏi. Trang client hỏi quyền của Công ty dùng `useCompanyItem()`.
- Trường ẩn: dùng `useVisibleDescription` (`#lib/visible-type`), `useCatalogConfig` (danh mục) và `useHiddenSettings(nhóm)`
  (màn thiết lập). Bảng, form và body dựng từ mô tả đã lọc nên trường ẩn không được gửi (máy chủ trả 400 nếu gửi).
  Màn viết tay không đọc mô tả (tồn kho, báo cáo, trang chủ) thì hỏi `useFeatureOff('accounting')` và không gọi API đã đóng.
- Loại đóng hẳn (bảng giá khi tắt cả Mua và Bán) thì không hỏi bản ghi: `useTypeClosed(type)`.
- Đường của Kế toán mà màn ngoài Kế toán hay gọi (chiều kế toán, bộ báo cáo đã lưu, chế độ kế toán) phải được bỏ qua ở
  client khi Kế toán tắt. Mục "Cài đặt" của Ctrl+K chỉ giữ tab còn trong cây route; nhà của phân hệ đã tắt không phải
  một "Trang".
- Thêm mục mới: tên và lời giải thích ở `client/locales/features/`, tông màu ở
  `client/pages/settings/features/model.ts`.
- Không tắt gì thì mọi hàm lọc trả đúng đối tượng cũ. Test: `tests/client/features.test.tsx`.

## Checked by using it (2026-12-16)

- What the project's configuration leaves out (`lockedByCeiling`) has no row on "Phân hệ và tính năng": the owner wants it unseen, not shown as locked.
- The only subsystem left opens straight from `/`; whoever still has to declare the company gets the declaration first (`OnlyModule` in `client/pages/home/index.tsx`).
- The default cost method is one choice in two columns (`companies`, which the ledger reads, and `stockSettings`, which Thiết lập kho shows). Write it only through `writeDefaultMethod` (`server/stock/context.ts`); once stock has moved it changes only from a set day.
- With Bán hàng off the item has no selling price, so the Retail method and its margins page go too.
- Lists that name types or kinds filter by `closed()`: process types, notification kinds (`erp2.accounting.*`), the audit list (no `accounting.chartLoad`, `withoutBooks` on the company's rows). A new such list does the same.
- To look for leftovers, start an app with `FEATURES_DISABLED=accounting` on its own database and read every page for accounting words, the settings pages included.
- Thiết lập kho and the number settings open with their own items (`stock.settings`, `erp.systemSettings`) with Kế toán on or off. Who holds
  only `stock.settings` reads and saves the company's stock columns through `/accounting/company` (`COMPANY_STOCK_*` in
  `server/features/company-access.ts`), and nothing else of the company.
- Check a screen as a person with few rights, not only as the administrator: it showed a set account as "Chưa đặt" and a locked
  method as a free choice.
- "Phân hệ và tính năng" is one bordered list with ruled lines, not a card per subsystem; a small item is an indented line
  under its subsystem (vong-3-day-dan.md, 17).
- A field that names a role reads `erp/permissions/roleNames` (`useRoleNames`: key and title, everyone signed in). `useRoles` needs
  "Vai trò" read and is only for the screens about roles: it turned the role fields of Thiết lập kho into empty text boxes.

## Ngoại tệ (công tắc `foreignCurrency`, 2026-12-17)

- A small item with no parent, hidden everywhere: its `hiddenFields` are currencies and rates. A write of such a field with its resting value (nothing, the company's currency, a rate of 1) is taken, any other is refused `FOREIGN_CURRENCY_OFF` (`server/features/currency.ts`). A new currency or rate field of a type goes into that list.
- A screen that shows a currency only when there is another one asks `useCurrencies`: its list holds the company's currency alone while off. A hand-written currency control that does not ask it reads `useFeatureOff('foreignCurrency')`.
- The `currency` catalog stays readable (every amount asks for the company's own); its page closes by route name and its writes are refused. Reports asked in a foreign currency (`presentationCurrency`, `inPartyCurrency`, the foreign books) answer 404 (`features/http.ts`).
- On an installation with users and no other currency in use, migration `202612180600` switches it off; a new installation starts with it on.
