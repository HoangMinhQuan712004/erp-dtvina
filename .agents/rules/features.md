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
- It starts off ("mặc định tắt", below): a new installation has it off, and migration `202612220140` keeps it on, in `enabled`, for an installation that has users and had not switched it off.

## Mặc định tắt (`startsOff`, 2026-12-18)

- A key with `startsOff: true` in `server/features/manifest.ts` is off until an administrator switches it on, on a new installation and on a running one. It is kept in `featureToggles.enabled` (JSON array) once on; any other key is kept in `disabled` while off. Closed = ceiling + `disabled` + the `startsOff` keys not in `enabled`, then `withRequirements` (`storedOff` in `server/features/closed.ts`). No row at all means every `startsOff` key is off. A key in both columns counts as off.
- `FeaturesService.read` returns `disabled` already combined, so `closed()` and `settings()` read it as before. `save` keeps its body: `disabled` lists every key the screen shows off, `startsOff` keys included; one left out of it is switched on. `GET /api/features` and the settings view do not change; the screen shows such an item as any switched-off item (`offBecause: 'toggle'`).
- A migration that makes a key `startsOff`, or adds one, writes `enabled` for an installation that already uses it (data in its own tables, or `user` rows when no table tells), and leaves the rest off. See `202612220140_feature_toggles_enabled.ts` for the shape. A test that needs a `startsOff` key calls `foreignCurrencyOn(app)` (`tests/server/foreign-currency-on.ts`) or writes `enabled` itself.

## Ba công tắc K57b (2026-12-19)

- `serialNumbers`, `batchExpiry`, `traceability`: con của `stock`, mặc định tắt, mỗi cái khai `types`, `apiPaths`, `routes`, `hiddenFields` trong manifest. `batchExpiry` giấu cả danh sách Lô; `serialNumbers` giấu danh sách Số sê-ri và sổ sê-ri. Tắt bị chặn khi còn dữ liệu (xem mục K57b trong `stock.md`); thêm mã chặn mới thì thêm vào `Blocker.code` (`client/pages/settings/features/model.ts`) và `PLACE` (`dialogs.tsx`).

## Bán hàng không cần Kế toán (vòng 0, 2026-12-19)

- `sales` không còn `needs: ['accounting']`. Khách hàng, nhóm khách, hoá đơn bán (cả trả hàng, ghi nợ), thu tiền, công nợ phải thu và bảng giá bán chạy khi Kế toán tắt. Đăng ký nhắc nợ và gói đăng ký là mục của Bán hàng nhưng đóng cùng Kế toán (`typesNeeding` của `sales`: dunning, dunningType, subscription, subscriptionPlan, processSubscription).
- Cách làm giống Mua hàng 0b: tuyến riêng `/api/sales/*` (`server/routes/sales.ts`: formSettings, exchangeRate, taxTemplate, paymentSources, reports/aging|partyLedger|partySummary, options/:kind, invoices/:id/advances ở `payments.ts`), quyền riêng `sales.reports` và `sales.settings` (`server/sales/access.ts`, migration `202612230200_sales_own_settings` cấp cho ai đang giữ `accounting.reports` / `accounting.settings`). Báo cáo đi qua cùng dịch vụ của Kế toán nên số liệu bằng nhau; khi Kế toán tắt các khoá sổ sách (`BOOK_KEYS`) bị lược bỏ (`withoutBooks`).
- `salesTaxesAndChargesTemplate` thuộc `MONEY_TYPES` (dùng chung với Mua hàng, Kế toán). Trường kế toán của khách hàng, nhóm khách, hoá đơn bán và mẫu thuế bán nằm ở `hiddenFields` của `accounting`; ghi vào thì 400 `FIELD_NOT_ALLOWED`. Dòng thuế bán không có tài khoản thì máy điền 33311 (hay 3331) (`outputVatAccount` trong `server/accounting/records.ts`).
- Thu tiền khách dùng chính màn phiếu thu của Kế toán, đường `/accounting/payments` giữ mở vì cột Bán hàng liệt kê nó (`view('collections', 'accountingPaymentEntries')` trong `client/lib/module-map.ts`). Khi Kế toán tắt biểu mẫu chỉ hỏi "Nguồn tiền" (`paymentSource`: `cash` hoặc id tài khoản ngân hàng) thay cho tài khoản; luật `payment-rules.ts` suy ra tài khoản và hình thức thanh toán từ đó. Khi Kế toán tắt, phiếu tiền nhận đối tác `supplier` hoặc `customer`.
- Màn báo cáo công nợ (tuổi nợ, sổ khách, tổng hợp khách) là màn của Kế toán đọc qua `ReportsBase` (`client/pages/accounting/reports/reports-base.ts`); trang bọc ở `client/pages/sales/reports-pages.tsx`, tuyến `salesAgingReceivable`, `salesPartyLedger`, `salesPartySummary` có `authz sales.reports`, ghi trong `module-map.ts` cột Bán hàng cả khi Kế toán bật. Ở nền `sales` không có lọc tài khoản, trung tâm chi phí, chiều, sổ tài chính và không có nút Xuất Excel.
- Chưa làm: xuất Excel và in báo cáo công nợ từ Bán hàng khi Kế toán tắt, yêu cầu thanh toán cho hoá đơn bán, các cột chuyển sang Bán hàng của loai-cong-ty-plan §3.7.
- Test: `tests/server/sales-without-accounting.test.ts` (tắt Kế toán: số khớp, bật lại số vẫn đúng, bút toán cân; 200/401/403; ghi trường kế toán bị từ chối).

## Bán hàng đợt 0 — nền (2026-12-19)

- Hai công tắc `salesQuotes` (Báo giá) và `salesOrdering` (Đặt hàng trước khi giao), cùng `needs: ['sales']`: tắt `sales` thì cả hai tắt theo (`tests/server/features.test.ts` kỳ vọng `['sales', 'salesQuotes', 'salesOrdering']`). `salesQuotes` giữ đường `sales/quotations` và ẩn thiết lập `allowOrderFromExpiredQuotation`; `salesOrdering` giữ `sales/orders` và ẩn `soRequired`, `skipDeliveryNoteForServiceItems`, `allowAgainstMultiplePo`. Phiếu giao (`deliveryNote`) thuộc `typesNeeding: ['stock']`; khi Kho tắt thì các thiết lập `dnRequired`, `skipDeliveryNoteForServiceItems`, `overDeliveryAllowance`, `overDeliveryRole` cũng ẩn.
- Ba loại `quotation`, `salesOrder`, `deliveryNote` mới là khung (đầu chứng từ + bảng `quotations`, `salesOrders`, `deliveryNotes` ở migration `202612240110`); đợt 1 và 2 thêm trường và dòng bằng migration riêng. Khung có sẵn `baseGrandTotal`, `progressDelivered`, `progressInvoiced` (đơn) và `salesOrder`, `isReturn` (phiếu giao) để hạn mức nợ đọc được từ giờ.
- Nhóm thiết lập `selling` (bảng `sellingSettings`, đường `/api/settings/selling`, ghi cần `sales.settings` hoặc `accounting.settings`; đọc thì ai đã đăng nhập cũng được). `creditController` không nằm trong `sellingSettings` mà ở `accountSettings` (`storedIn`). Tên cột `allowAgainstMultiplePo` viết thường chữ `o`: tên có hai chữ hoa liền nhau (`PO`) lệch với tên cột vật lý và migration vỡ.
- Cột HĐĐT trên hoá đơn bán (`einvoice*`) kiểm ở `server/sales/einvoice.ts` (mẫu số 1 chữ số; ký hiệu 6 ký tự; số tối đa 8 chữ số, từ 1; dẫn file:dòng ở đầu file). Mã cơ quan thuế chưa có văn bản về độ dài nên không kiểm dạng. Trùng bộ (mẫu số, ký hiệu, số) trả 409 `ALREADY_EXISTS` (`EINVOICE_NUMBER_TAKEN`, ràng buộc `uq_sales_invoices_einvoice_number`, đọc ở `server/documents/unique-target.ts`).
- `taxMode` (`vat` hoặc `plain`) lấy từ `companies.vatMethod` lúc lập hoá đơn (`direct` là `plain`).
- Khi Kế toán tắt, lỗi về sổ sách của loại bán (khách, nhóm khách, hoá đơn bán, mẫu thuế bán, báo giá, đơn bán, phiếu giao) trả `SALES_SETUP_INCOMPLETE` (400 `FAILED_PRECONDITION`), của loại mua trả `PURCHASING_SETUP_INCOMPLETE` (`server/features/book-refusals.ts`). Ngoại lệ: người dùng tự ghi vào ô kế toán đang ẩn thì vẫn nhận `FIELD_NOT_ALLOWED`, không đổi thành "chưa thiết lập".
- `SALES_CREDIT_LIMIT_EXCEEDED` (409): `checkCreditLimit` ở `server/accounting/credit-limit.ts`. Số nợ = sổ cái + đơn chưa lập hoá đơn + phiếu giao không thuộc đơn chưa lập hoá đơn. Khách có `bypassCreditLimitCheck` (chỉ trên dòng hạn mức của chính khách, không lấy từ nhóm) thì từ đơn chỉ tính phần đã giao chưa lập hoá đơn. Vai trò `creditController` qua được. Đợt 0 chỉ có hàm; đợt 1 đến 3 gọi khi duyệt.


## Sản xuất đợt 0 — nền (2026-12-19)

- Công tắc `manufacturing` (`subsystem`, `startsOff`, `needs: ['stock']`): bật thì mở chín loại (hai danh mục `operation`, `workstation`; bảy chứng từ khung `bom`, `workOrder`, `jobCard`, `manufactureTransfer`, `manufactureEntry`, `manufactureConsumption`, `productionCosting`), đường `/api/manufacturing`, nhóm thiết lập `manufacturing` và quyền `manufacturing.settings`. `productionCosting` còn cần Kế toán (`typesNeeding`). Chi tiết ở `manufacturing.md`.
- Khi Kế toán tắt, `hiddenFields.workstation` giấu `hourRateElectricity`, `hourRateConsumable`, `hourRateRent`, `hourRateLabour`, `operatingComponentAccountId`, `normalCapacityHours`, và `hiddenSettings.manufacturing` giấu `defaultOperatingCostAccountId`; ghi vào thì 400 `FIELD_NOT_ALLOWED`, đọc không thấy. Màn hình ẩn cùng các ô này (`useFeatureOff`).
- Test: `tests/server/manufacturing-foundation.test.ts` và `manufacturing-migrations.test.ts`; test cần Sản xuất bật thì gọi `PUT /features/settings` với `disabled` không chứa `manufacturing`.

## Báo giá và Đơn bán (đợt 1)

Công tắc `salesQuotes` (đóng `sales/quotations`, việc đêm `quotationExpiry`) và `salesOrdering` (đóng `sales/orders`). Chi tiết: [sales.md](sales.md) (AGENTS.md đã sát giới hạn 32 KB nên chưa có dòng chỉ mục riêng).

## Công tắc cho xưởng nhỏ (qt-mold, 2026-12-22)

Bốn công tắc con mới, không `startsOff` (erp2 giữ nguyên hành vi). Test: `tests/server/features-qt-mold.test.ts` (cấu hình, 404) và `features-qt-mold-routes.test.ts` (hoá đơn và phiếu giao thật, từ chối ghi, chặn tắt).

- `salesPos` (con của `sales`): ẩn ô "Thu tiền luôn" `isPos` và `paymentSource` của hoá đơn bán, đóng `sales/invoicePaymentSources`. Dữ liệu đã nhập còn nguyên; "Phiếu thu" sau này không ở đây.
- `salesTaxLocations` (con của `sales`): đóng hai danh mục `taxIndustryGroup` và `businessLocation` (trước đây nằm thẳng trong `types` của `sales`), ẩn `item.taxIndustryGroup`, `salesInvoice.businessLocation` và dòng `taxIndustryGroup`, `deliveryNote.businessLocation`. Tắt thì `fillTaxAndLocation` và `checkTaxAndLocation` (`server/sales/tax-location.ts`) không điền, không kiểm, và phiếu giao không tự lấy trụ sở. Tính VAT trực tiếp (Luật GTGT Điều 12 khoản 2) làm việc theo nhóm ngành nên công tắc giữ bật: tắt bị chặn bằng `VAT_DIRECT_IN_USE` khi công ty đang ở phương pháp trực tiếp, và đổi công ty sang trực tiếp khi công tắc tắt bị 400 `ACCOUNTING_COMPANY_VAT_DIRECT_NEEDS_TAX_GROUPS` (`server/accounting/company.ts`).
- `periodValuation` (con của `stock`): "Chốt giá theo kỳ" gồm Cuối kỳ kho (`stock/valuation/periods`), phiếu kết chuyển `stockPeriodClosing` (`stock/period-closings`), quyền `stock.valuationPeriods` và `stock.periodClosing`, trang `stockPeriods`, việc nền `stockPeriod` (`unlessOff` trong `server/providers/stock.ts`), và bảng "hệ số các tháng đã chốt" trên bảng tồn mặt hàng. Biên lợi nhuận bán lẻ và giá chuẩn không đi theo. Tắt bị chặn bằng `PERIOD_METHOD_IN_USE` khi công ty kê khai định kỳ, hoặc công ty hay mặt hàng đang dùng phương pháp phải chờ chốt kỳ (`PERIOD_METHODS`). Khi tắt: bảng chọn phương pháp của mặt hàng và ô phương pháp, ô kiểm kê định kỳ ở Thiết lập kho bỏ nhóm này; bộ chọn loại công ty (`presetFor(..., { periodValuation: false })`) cho hộ và doanh nghiệp siêu nhỏ Bình quân di động thay Bình quân cả kỳ, doanh nghiệp thường FIFO; mọi đường ghi (`writeDefaultMethod`, Thiết lập kho, công ty `periodic`) trả 400 `ACCOUNTING_STOCK_PERIOD_VALUATION_OFF` (`server/stock/period-gate.ts`). Công tắc đọc qua `server/features/off-gate.ts` vì nơi ghi chỉ có giao dịch.
- `assetMaintenance` (con của `fixedAssets`): `maintenanceTeam`, `assetMaintenance`, `assetMaintenanceLog`, `assetRepair` (trước đây trong `types` của `fixedAssets`), báo cáo `assets/reports/maintenanceDue`, danh sách đội `assets/reports/options/maintenanceTeam`, xuất báo cáo bảo trì (`assets/reports/export` với `report = maintenanceDue`, chặn ở `server/features/http.ts`), trang `assetsReportMaintenanceDue`, việc nền `assets`, ô `asset.maintenanceRequired`. Thẻ tài sản, điều chuyển, vị trí, báo cáo theo vị trí giữ nguyên. Khấu hao, thanh lý, đánh giá lại đã đi theo `accounting` (`typesNeeding`, `assetBooks`).
- Kế toán tắt thì giá thành kỳ 154 đóng: loại `productionCosting` (đã có), thêm `manufacturing/costings` (chạy giá thành, sổ chi phí, Excel của sổ), `manufacturing/fixedOverheads`, quyền `manufacturing.fixedOverheads` và trang `manufacturingFixedOverheads`. Trước đây các đường API này vẫn mở.
- Đã có sẵn từ trước: `foreignCurrency`, `quotations`, `landedCosts`, `buyingLists`, `serialNumbers`, `traceability`, `qualityInspection`, `batchExpiry`, `itemVariants`, `itemBarcodes` (ba cái cuối bật được).

## Cài đặt đầu tiên khi trần đóng Kế toán (2026-12-22)

Việc của repo dự án dùng trần (erp-qt-mold): người dùng không thấy gì của kế toán mà sổ ngầm vẫn ghi.

- `SetupApply` (`server/company-type/apply.ts`) đọc kế hoạch "như bản cài này nhận được" (`normalised` cho câu trả lời mới, `effective` cho kế hoạch đã lưu, nên một thiết lập kẹt từ bản cũ tự chạy tiếp): khoá nằm trong trần (`lockedByCeiling`) bị bỏ khỏi `enable`; trần đóng `accounting` thì chế độ sổ là `FEATURES_ACCOUNTING_REGIME` (TT99 nếu nhận được cho loại này, không thì TT133) và năm tài chính mở cho hôm nay, ngày màn gửi không đọc. Trước đó kế hoạch còn `accounting` nên `declare` chạy như có người trông sổ và tạo năm tài chính bằng chứng từ `fiscalYear` đã bị trần đóng ("You may not create fiscalYear"). "Nơi khác" (màn không gửi `accounting`) và "trong app" cho cùng kết quả: sổ ngầm ghi như nhau.
- `salesTaxLocations` đóng: doanh nghiệp dưới 1 tỷ không được chọn trực tiếp (trực tiếp tính theo nhóm ngành), nó nộp khấu trừ. Căn cứ: Luật GTGT (VBHN 114) Điều 11 khoản 2 điểm b (cơ sở kinh doanh tự nguyện áp dụng khấu trừ) và Điều 12 khoản 2 điểm a1 (doanh nghiệp dưới ngưỡng 1 tỷ, trừ trường hợp tự nguyện khấu trừ), `storage/legal-sources/mua-hang/vbhn114-luat-gtgt.txt` dòng 149 và 158. Hộ kinh doanh bắt buộc trực tiếp: màn chặn nút Hoàn tất, máy chủ trả `VAT_DIRECT_UNAVAILABLE`.
- Đường sửa: gửi lại câu trả lời khi thiết lập còn dở (đã có phần xong, chưa `appliedAt`) thì thay phần chọn của các phần chưa xong (`enable`, giá xuất kho, VAT) và chạy lại `features` và `choices`; thông tin công ty, kiểu công ty và sổ giữ như lần đầu. Màn nạp có nút "Sửa câu trả lời" quay về bước 3 (hoặc bước 1 nếu trang mở lại và không còn câu trả lời). "Nạp tiếp" chỉ lặp kế hoạch đã lưu nên không sửa được lỗi nằm trong kế hoạch.
- Màn thiết lập đọc `useFeatureOff`: Kế toán đóng thì không hỏi "ai giữ sổ", chế độ sổ, ngày năm tài chính; kết quả không kể sổ cái, báo cáo, tờ khai; ngoại tệ đóng thì không có ô "mua bán ngoại tệ"; cả hai đóng thì không có ô "tiền tệ của sổ sách"; dòng Tài sản không ghi "khấu hao". Tài sản không tích thì bị tắt: đúng thiết kế ("bật khi cần", `loai-cong-ty-plan.md` mục 4).
- Danh sách nhóm theo phân hệ (Đánh số chứng từ, Quy trình duyệt) dùng `shownSubsystem` (`server/features/subsystem.ts`): loại còn mở của Kế toán (hoá đơn, phiếu thu chi, thẻ tài sản) xếp dưới phân hệ dùng nó. Bảng quyền Vai trò bỏ `bank`, `bankAccount`, `bankAccountType`, `bankAccountSubtype` khi Kế toán đóng và `currency` khi ngoại tệ đóng (`hiddenFromRoleTable`); quyền đã cấp vẫn còn trong dữ liệu. Ô "Tài khoản ngân hàng của công ty" của khách và nhà cung cấp nằm trong `hiddenFields` của Kế toán.
- Trang chủ "Phân hệ của bạn" có thẻ Sản xuất (`WELCOME_PAGES.manufacturing`). Mô tả Tài sản bỏ "bảo trì" khi `assetMaintenance` tắt, danh sách phân hệ bỏ "Khấu hao" khi Kế toán tắt.
- Chưa đổi: địa chỉ `/settings/accounting/company`. Ctrl+K ghép mục cài đặt với trang theo đường dẫn tĩnh trong `ACCOUNTING_TABS`, nên đổi đường dẫn khi đóng Kế toán phải đổi cách ghép đó trước.
- Test: `tests/server/features-qt-mold-setup.test.ts`, `tests/server/features-without-books-lists.test.ts`, `tests/client/company-type-setup-ceiling.test.tsx`.

## Ô nhập đầy đủ (`fullEntry`, 2026-12-22)

Chủ yêu cầu: dự án cho xưởng nhập quá nhiều ô, phải BỎ chứ không ẩn sau một nút. `fullEntry` là khoá `projectOnly`: chỉ trần của dự án
(`features.disabled`, `PROJECT_CEILING`) đóng được, không có dòng nào ở "Phân hệ và tính năng". Đóng thì các ô, danh mục và thiết lập khai
ở mục đó trong `server/features/manifest.ts` không còn ở màn hình, danh sách, bộ lọc, Excel, AI; ghi vào thì 400 `FIELD_NOT_ALLOWED`.
Bản lõi để mở, vì công ty có kế toán vẫn cần.

Ô mà **không bên nào cần** thì xoá hẳn khỏi mã và cơ sở dữ liệu, không đưa vào đây (chủ duyệt 2026-12-22, migration
`202612290500_drop_unused_fields`): tiêu đề in, gộp hàng khi in và ngôn ngữ in của hoá đơn; phân khúc, ngành, người quản lý, ngôn ngữ,
website của khách; ngôn ngữ, website của nhà cung cấp; danh mục Phân khúc thị trường, Ngành, Nhóm đơn vị tính, Tiêu đề in; nhóm và mã
chung của đơn vị tính; cờ thùng chứa và toạ độ của vị trí; di động, địa chỉ dòng 2, tỉnh, mã bưu chính của kho. Đừng thêm lại.

- Thêm ô mới vào chứng từ hay danh mục của Mua, Bán, Kho, Sản xuất, Tài sản: hỏi một xưởng nhỏ có gõ ô này hằng tuần không. Không thì khai
  thêm vào `hiddenFields` của `fullEntry` trong cùng lần làm.
- Ô bắt buộc mà bị bỏ thì máy chủ phải tự điền: `DocumentService.hiddenDefaults` (ngày mua của thẻ tài sản lấy ngày bắt đầu dùng, ngày hoá đơn
  mua lấy `postingDate`), kho xưởng và kho thành phẩm của lệnh sản xuất lấy ở Thiết lập sản xuất (điền sẵn khi khai công ty).
- Kế toán tắt thì thẻ tài sản không cần mặt hàng: `assetRules` nhận thẻ chỉ có tên máy. Kế toán bật vẫn bắt buộc mặt hàng.
- Phần màn hình viết tay hỏi `description` có ô đó không trước khi vẽ; phần không phải là một ô (nút "Thêm dòng thuế", "Loại hoá đơn",
  công tắc công đoạn đang khoá) hỏi `useFeatureOff('fullEntry')`. Nhóm không còn ô nào thì bỏ luôn tiêu đề.
- Công tắc này cũng chọn khung nhập và khung xem của Bán hàng, Mua hàng, Kho, Tài sản, Sản xuất: đóng thì theo
  [short-form.md](short-form.md), mở thì theo [record-layout.md](record-layout.md).
- Máy chủ đọc danh sách qua `documents.list` thì không sắp xếp hay lọc theo ô có thể bị bỏ: danh sách trả 400.
- `createBody` và `changesOf` (`client/pages/catalogs/form-model.ts`) chỉ gửi ô có trong `description`, nên số do màn hình tính cho một ô đã bỏ
  không làm hỏng lần lưu. Màn tự ghép thân yêu cầu (trả hàng) phải tự bỏ ô đó.
- Phần của form danh mục chỉ còn một ô thì nhập chung vào lưới, không giữ tiêu đề riêng.
- Test: `tests/server/features-short-entry.test.ts` (đủ chuỗi mua, sản xuất, bán, tài sản với các ô rút gọn).
