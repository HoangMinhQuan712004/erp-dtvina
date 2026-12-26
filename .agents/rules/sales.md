# Bán hàng: Báo giá và Đơn bán (đợt 1, 2026-12-19)

Đặc tả: `docs/design/ban-hang-fields/dot-1-bao-gia-va-don.md`; nền: `dot-0-nen.md`; mẫu duyệt: `docs/design/mockups/ban-hang/`.

Bố cục màn nhập và màn xem ở tệp này (cột phải và thứ tự nhóm, dải ô đầu trang, dòng sự kiện, thanh tiến độ, thẻ dòng ở 390) là của bản đủ. Dự án đóng `fullEntry` theo [short-form.md](short-form.md) và mẫu ở đó. Số liệu, quyền, luật nghiệp vụ và lệnh đúng cho cả hai bản.

## Máy chủ

- Hai loại chứng từ `quotation` (BG) và `salesOrder` (DBH) khai ở `server/sales/documents.ts`; luật ở `rules.ts`; lệnh ở `commands.ts`; số trang chủ ở `home.ts`; bốn khối "Thiết lập bán hàng" ở `figures.ts`. Hai loại không ghi bút toán, nên chạy y nhau khi Kế toán tắt và khi bật (`tests/server/sales-orders-core.test.ts`).
- Tuyến riêng `server/routes/sales-selling.ts`: `GET /api/sales/home` (mọi người đã đăng nhập, số chỉ đếm phần người đó thấy), `GET /api/sales/settingsFigures` (cần `sales.settings`), `GET /api/sales/creditStatus`, `POST /api/sales/orders/:id/updateItems` ("Sửa đơn"), `POST /api/sales/quotations/:id/markLost`.
- Trạng thái quy trình: báo giá `approved` là Mở, `active` là Đã đặt một phần, `completed` là Đã đặt hàng; "Mất" và "Hết hạn" là cờ `isLost`, `isExpired` (việc đêm `quotationExpiry`, 00:10, tắt cùng `salesQuotes`). Đơn: `approved/active` hiện theo `progressDelivered` và `progressInvoiced` (Cần giao, Cần lập hoá đơn, ...), `paused` là Tạm dừng, `closed` cần `reason`.
- Đơn lập từ báo giá đi qua `process.from.lines.takenFrom`: số lượng nối `qty` với `qty` (cùng ĐVT và hệ số với dòng báo giá), `orderedQty` tính theo đơn vị của dòng. Không chặn đặt quá số báo giá (ERPNext cũng không).
- Kiểm hạn mức nợ khi xác nhận, tiếp tục và (với `preparePosting`) khi tiếp tục đơn tạm dừng: người kiểm soát hạn mức (`creditController` trong Thiết lập Kế toán) qua được, nút "Vẫn xác nhận". `server/documents/service.ts` gọi `preparePosting` cho cả `resume`.
- Migration `202612240200_sales_quotations_orders` (bảng dòng, thuế, lịch thanh toán, lý do mất); `202612240120_sales_shell_figures` bù cột số liệu cho máy dev dựng bằng vỏ cũ.
- Đơn đã đóng hoặc tạm dừng (#290, KHÁC ERPNext, nơi `check_for_on_hold_or_closed_status` chặn hoá đơn bán của mọi dòng theo đơn): vẫn lập hoá đơn cho hàng đã giao (dòng từ phiếu giao đã xác nhận), vì hàng đã rời kho và khách nợ tiền đó; dòng lấy thẳng từ đơn hoặc "Xuất kho luôn" bị chặn (`SALES_ORDER_CLOSED_UNDELIVERED`, `SALES_ORDER_PAUSED_UNDELIVERED`). Mua hàng cùng cách với phiếu nhận (`PURCHASING_PO_*_UNRECEIVED`). Đơn giữ nguyên trạng thái, chỉ phần trăm hoá đơn đổi.

## Màn hình

`client/pages/sales/selling/` (danh sách, ngăn tạo, ngăn bản ghi, hộp thoại Đóng đơn, Đánh dấu mất, Sửa đơn, hộp hạn mức nợ) và `client/pages/sales/home.tsx` (trang chủ). Chữ ở `client/locales/sales/selling-<ngôn ngữ>.ts`, gộp vào nhóm `sales` (tiêu đề trường server `sales.docs.*`, lỗi `sales.errors.SALES_*`, màn `sales.screens.*`, trang chủ `sales.home.*`). Thêm lỗi mới vào `server/sales/errors.ts` thì thêm khoá ở cả ba file.

## Trang chủ, menu, bản ghi (sửa lần hai)

- `server/sales/home.ts` trả thêm `receivable` (hoá đơn đã duyệt quá hạn, còn nợ) và `revenue` (tổng `baseNetTotal` hoá đơn đã duyệt theo ngày ghi sổ, tháng này và tháng trước). Thẻ số trên `home.tsx` chỉ hiện khi có dữ liệu và người xem có quyền loại chứng từ đó.
- Nợ đầu kỳ của khách khi Kế toán tắt: `POST /api/sales/openingDebts` (`sales.settings` sửa), màn con của Công nợ phải thu
  (`/sales/receivables/opening-debts`, mở từ "…" hoặc bước "Công nợ đầu kỳ" ở Trang chủ). Cùng bảng với công cụ của Kế toán
  (`accounting/opening/page.tsx`, `debts='sales' | 'purchase'`). Mỗi dòng thành một hoá đơn đầu kỳ đã duyệt.
- Sơ đồ trang chủ: làn `quoteToCash` (báo giá, đơn, hoá đơn, thu tiền, công nợ) trước làn thuê bao, ở `client/lib/module-process.ts`. Khi có Phiếu giao hàng (đợt 2) thêm nút giữa đơn và hoá đơn.
- Thứ tự menu ở `client/lib/module-map.ts`; đổi tên hiển thị chỉ qua locale, không đổi route id hay quyền.
- Bản đủ: trên trang bản ghi, khối tổng tiền đi vào ô thuộc tính (sau thân) để một cột thì Hàng hoá đứng trước (quy tắc 34); bảng dòng dùng `field-sizing: content` cho ô số lượng.
- Chụp Kế toán tắt: `scripts/ui-audit/ban-hang-dot1-shots.mjs <thư mục> <cỡ> tat` (chặn `/api/features`). Nếu Bán hàng biến mất khỏi menu thì Vite dev đang phục vụ `server/features/manifest.ts` cũ: khởi động lại `erp2-dev`.

## Gửi báo giá cho khách (đợt 1, 2026-12-19)

Đi đúng đường "Đề nghị báo giá" của Mua hàng, không có cơ chế mới. Máy chủ: `server/sales/quotation-send.ts` (xem hộp gửi, gửi, tải PDF), `quotation-mail.ts` (loại
thông báo `erp2.sales.quotation` trong Thiết lập hệ thống › Thông báo, lời thư), ba route ở `server/routes/sales-selling.ts`: `GET /sales/quotations/:id/mail`,
`POST /sales/quotations/:id/send` (bắt buộc `Idempotency-Key`), `GET /sales/quotations/:id/pdf`. Màn hình: `client/pages/sales/selling/send-dialog.tsx`, nút "Gửi khách"
(bước trạng thái ở `record-drawer.tsx`).

- Quyền: xem và `submit` trên báo giá (`assertMayCorrect`, như "Đánh dấu mất"); RFQ cũng dùng `submit`. Không có quyền gửi riêng.
- Chỉ báo giá đã xác nhận (`approved`, `active`, `completed`), chưa mất, chưa hết hạn (hết hạn tính theo ngày: quá `validTill` là quá hạn, không đợi cờ `isExpired` của việc đêm; chỉ tính với báo giá chưa ai đặt (`approved`), đã đặt hàng thì vẫn gửi lại được; PDF vẫn xem và tải được). Lỗi: `SALES_QUOTATION_NOT_OPEN/LOST/EXPIRED`.
- Thứ tự: kiểm hộp thư (`SALES_MAIL_NOT_CONFIGURED/SWITCHED_OFF`), kiểm trạng thái, kiểm mọi địa chỉ (`SALES_QUOTATION_NO_EMAIL`), in PDF bằng
  `PrintService.renderRecord` (mẫu mặc định), `AccountingMailer.sendFiles`, rồi một dòng Nhật ký hành động `record.emailSent` (chỉ khi thật sự có thư mới đi; chi tiết `what` và `to`, đọc ra "đã gửi báo giá cho a@x, b@y" ở `activityLines`, `client/components/record-page/model.ts`). Yêu cầu báo giá (`server/purchasing/rfq-send.ts`) ghi cùng hành động.
- Không gửi trùng: khoá thư `báo giá:băm(Idempotency-Key):địa chỉ`; cùng khoá bấm lại thì `sendFiles` trả `false`, đi vào `already`, và PDF đã in được dùng lại từ ổ đĩa.
  Không có cột `emailKey` trên báo giá, nên không cần migration.
- Email người liên hệ: cột `contactEmail` trên báo giá và đơn (migration `202612250500_sales_contact_email`, ERPNext `contact_email`), kiểm định dạng ở `build.ts` (`INVALID_VALUE` tại ô), lấy sẵn email đầu tiên của khách khi chọn khách (`use-draft.ts`; đổi khách thì xoá địa chỉ cũ), chép từ báo giá sang đơn. Hộp gửi điền sẵn địa chỉ này và email công ty khách thành thẻ ở ô "Tới" (trùng thì một).
- Reply-To gồm email người bấm gửi (bảng `user`) và địa chỉ công ty khi đang đọc được hộp thư (xem "Thư với khách"). Chưa làm tài khoản email riêng từng nhân viên.
- Hộp "Gửi báo giá" (24/12, mẫu `storage/ui-workflow/qt-bo-o/mau-gui-bao-gia/`): `send-dialog.tsx`, `send-preview.tsx` (tờ PDF bằng pdfjs, xem trọn màn), `send-to.tsx`, `send-helpers.ts`. Từ 900px hai cột, hẹp hơn thì tệp là một hàng. "Lưu cho khách" hiện khi ô Tới có địa chỉ chưa có ở hồ sơ khách và người đó sửa được khách; ghi nối thêm (không đè) qua `PATCH documents/customer/records/:id` sau khi gửi xong. "Đổi hạn" ghi `validTill` qua đường sửa sau duyệt (chỉ báo giá `approved`, cần quyền sửa).
- Lời thư do máy chủ soạn (`quotation-mail.ts`, `salesDocs.quotationMail`): dòng nêu biến mà báo giá không có (ngày, tổng, hạn, người gửi) bị bỏ cả dòng; người không được xem giá thì không có dòng Tổng giá trị.
- Hộp thư chưa cấu hình hoặc đã tắt: hộp thoại báo lý do và nút chính thành "Tải PDF".
- Test: `tests/server/sales-quotation-send.test.ts` (máy thư giả `fake-smtp.ts`, đọc `To`, `Reply-To`, tệp đính kèm).

## Bản ghi đơn theo mock (19/12/2026, vòng duyệt ảnh)

- Đầu đơn: Khách hàng, Ngày đặt, Ngày giao, Kho giao (dấu * khi Kho bật; máy chủ vẫn chỉ đòi kho cho dòng hàng tồn kho, lấy kho mặc định của mặt hàng nếu có), Số đơn của khách. Bản đọc ở 390 thêm Báo giá nguồn.
- Cột "Tồn có thể bán" đứng trước Số lượng, chỉ khi Kho bật và đơn chưa xác nhận. `GET /api/sales/availability?items=&warehouse=&exclude=` (`server/sales/availability.ts`): tồn kho (`stock_bins`) trừ phần chưa giao của các đơn đã xác nhận khác, tính theo đơn vị kho, chia hệ số cho đơn vị dòng. Không giữ chỗ cứng. Kho giao lấy từ đầu đơn.
- Hộp "Vượt hạn mức nợ" nằm đầu thân, trên bảng dòng, bề rộng cả thân (`credit-box.tsx`, `CreditOverBox`): Hoá đơn còn nợ, Đơn đã xác nhận chưa lập hoá đơn (liên kết số đơn), Phiếu giao chưa lập hoá đơn (chỉ hiện khi có, đợt 2), Đơn này, Cộng so với hạn mức; câu hoá đơn quá hạn, tên người giữ vai trò kiểm soát hạn mức, nút "Thu tiền <khách>" mở `/sales/receipts/new?party=<id>` (trang Thu tiền nhận `party`). Số liệu từ `creditStatus.detail` (`server/sales/credit-detail.ts`) và `controllers`. Bản đủ: cột phải có nhóm "Hạn mức nợ của khách" (`CreditUsage`: Đang dùng kèm thanh, Hạn mức, Còn được nợ).
- Bản đủ, cột phải theo thứ tự mock: Tiến độ, Tiền, Thanh toán (Điều khoản, Đã thu trước), Hạn mức nợ của khách, Giao hàng (Địa chỉ giao, Người liên hệ, Email người liên hệ), Khác (Ngày đơn của khách, Mẫu thuế, Ghi chú), rồi nhóm Người dùng chung của mọi bản ghi (quy tắc 25 của `record-layout.md`: Người tạo, Người sửa cuối, Người phụ trách, Được giao). Thanh tiến độ dùng `bg-primary`.
- Nút "Lấy dòng từ báo giá" cạnh "Thêm dòng hàng" (`take-quotation.tsx`): chọn báo giá còn hiệu lực của khách, thêm phần chưa đặt, mỗi dòng ghi `quotation` và `quotationItem` để "Đã đặt" của báo giá chạy theo.
- Bản đủ, thẻ dòng ở 390: tên và thành tiền một hàng; số lượng kèm ĐVT và "giá một ĐVT"; tiến độ "Đã giao 8, hẹn 18/12, trễ 1 ngày" và "Hoá đơn 0", hoặc "Giao đủ", "Hoá đơn đủ". Chỉ chữ "trễ" và "đủ" mang màu trạng thái.
- Trang chủ rỗng: khối "Bắt đầu" (Thêm khách hàng, Đặt bảng giá bán, Đặt hạn mức nợ cho khách, Nhập công nợ đầu kỳ; dòng cuối bỏ khi Kế toán tắt) ở chỗ "Cần chú ý".
- Chụp: `ban-hang-dot1-shots.mjs <thư mục> <cỡ> bat|tat|kho` (kho: Kho tắt, cũng chặn `/api/features`).

Migration `202612250510_sales_index_gaps` (Bán hàng): quan hệ danh mục `<cột>Record` và quan hệ dòng cho báo giá, đơn bán, phiếu giao; index cho cột lọc, trigram PostgreSQL cho cột chữ và `search_text`. Loại chứng từ mới của Bán hàng khai báo cột lọc thì phải kèm index trong migration của nó; `tests/server/documents-indexes.test.ts` bắt thiếu.

## Phiếu giao hàng (đợt 2)

Spec: `docs/design/ban-hang-fields/dot-2-giao-hang.md`. Loại `deliveryNote` (PGH-{YYYY}-{#####}), máy chủ ở `server/sales/delivery.ts`, nối vào `server/providers/sales.ts`.

- Sổ kho và giá vốn đi qua `StockLedgerService` (`registerStockVoucherType`); bút toán Nợ 632 (hoặc tài khoản chi phí của dòng) / Có tài khoản kho chỉ khi Kế toán bật và không kiểm kê định kỳ. Tiến độ ghi ngược lên đơn bán qua `process.from[salesOrder].lines` (`sources` + `source` từng dòng; giá trị `againstSalesOrder` đưa thẳng không liên kết đơn).
- Kiểm khi duyệt: khách dùng được, đơn còn mở và không giữ, giao vượt (ngưỡng `overDeliveryAllowance`, vai trò miễn), kho, lô FEFO tự chọn, sê-ri, hạn mức nợ. Lý do lỗi nằm ở `server/sales/errors.ts`.
- Nhóm tiền "Giá và chi phí" (khoá `price`, `highRisk`) không cấp cho vai trò nào theo mặc định. Thiếu nhóm: tiền, giá trị sổ kho và tab Bút toán ẩn; mẫu in có giá bị từ chối `PRICE_GROUP_REQUIRED` (403), mẫu không giá in được.
- In 02-VT: hai mẫu mỗi chế độ (TT99, TT133), "có giá" và "không giá" (`whenField: printWithoutAmount`). Đơn giá, thành tiền là giá vốn (`incomingRate`).
- Kho tắt thì loại phiếu và nút biến mất (`typesNeeding: ['stock']`). Kế toán tắt: không bút toán, ẩn tài khoản chi phí, trung tâm chi phí, dự án (`server/features/manifest.ts`).

### Mục "Tạo ▾" cho module khác

`client/lib/create-menu.ts`: `registerCreateMenuEntry({key, from, creates, feature?, label, visible?, to})` thêm một mục vào "Tạo ▾" của bản ghi loại `from`; trả về hàm gỡ. Mỗi mục có công tắc module (`feature`, qua `useFeatures`), quyền tạo loại `creates` (`canAccess`) và điều kiện `visible(record)` riêng. Chỉ liệt kê việc làm được lúc này; không có việc nào thì không vẽ nút "Tạo". Màn bản ghi lấy danh sách bằng `useCreateMenuState(from, t)` (trả `{ createItems, dialog }`; ngăn đơn bán đã dùng, vẽ `dialog` một lần trong cây); `useCreateMenu(from, t)` chỉ trả các mục có link.

**Mục mở hộp thoại ngay trên đơn (ERPNext mở hộp thoại "Make" trên chính đơn).** Thay `to` bằng `dialog`: một component lazy nhận `{ orderId, recordId, record, onClose }` (kiểu `CreateMenuDialogProps`), được vẽ ngay trên ngăn bản ghi nên người dùng vẫn thấy đơn bán. Mục cũ dùng `to` vẫn chạy. Ví dụ của Sản xuất:

```ts
registerCreateMenuEntry({
  key: 'workOrder',
  from: 'salesOrder',
  creates: 'workOrder',
  feature: 'manufacturing',
  label: 'manufacturing.createFromOrder',
  visible: (record) => ['approved', 'active'].includes(String(record.status)),
  dialog: lazy(() =>
    import('../manufacturing/from-order/dialogs.js').then((m) => ({
      default: m.OrderMakeDialog,
    })),
  ),
});
```

`OrderMakeDialog` (`client/pages/manufacturing/from-order/dialogs.tsx`) cần nhận `orderId` và `onClose` đúng kiểu trên; phiên Sản xuất tự đổi hai mục sang `dialog`. Ví dụ đang dùng: `client/pages/sales/selling/routes.ts` (đơn bán → phiếu giao hàng, `/sales/delivery-notes/new?source=salesOrder:<id>`). Sản xuất đăng ký "Lệnh sản xuất", "Yêu cầu nguyên liệu" bằng chính hàm này từ routes của họ.

### Màn phiếu giao (bản ghi và danh sách)

- Bản ghi (`record-drawer.tsx`, `fields.tsx`): đầu phiếu có "Giao lúc" (ngày và giờ lúc xác nhận), đơn bán (liên kết), số đơn của khách, kho xuất; thông báo vàng "Giao …, đã N ngày chưa lập hoá đơn" (`unbilled-notice.tsx`; căn cứ Nghị định 254/2026 Điều 9 khoản 1 và 3, `storage/legal-sources/mua-hang/nd254-2026.txt:182,184`) khi phiếu chờ lập hoá đơn; cột phải có nhóm "Bút toán đã ghi" (`posted-entries.tsx`, cộng theo tài khoản, chỉ khi Kế toán bật và người xem có nhóm Giá). "In không thể hiện tiền" là công tắc.
- Danh sách: cột Đơn bán là liên kết, phiếu không theo đơn ghi "Không theo đơn"; phiếu chờ lập hoá đơn có dòng "N ngày chưa lập hoá đơn" dưới trạng thái.
- Bảng dòng của đơn bán đã xác nhận có hai cột chỉ đọc "Đã ra lệnh" (`workOrderQty`) và "Đã sản xuất" (`producedQty`), chỉ khi Sản xuất bật (`server/features/manifest.ts` ẩn hai trường khi tắt); "Cấu hình cột" ẩn bớt. Bảng giữ mức tối thiểu của đợt 1 (Mặt hàng 14rem, ĐVT `minmax(6rem,max-content)`, cột tiến độ 5.5rem để tiêu đề tối đa hai dòng) và cuộn ngang khi rộng hơn ngăn, không bóp cột cũ. Thẻ dòng ở điện thoại thêm "Đã ra lệnh N" và "Đã sản xuất N" khi Sản xuất bật và số lớn hơn 0.
- Phiếu nháp (vòng hai, mock `phieu-giao-nhap`, `-thieu-ton`, `-giao-quet`): từ đơn bán thì dòng tóm tắt chỉ đọc (khách, đơn bán, số đơn của khách) và hàng ô sửa là Kho xuất, Ngày giao, Giờ giao (`postingTime`, lưu `HH:MM:SS`, kèm `setPostingTime`), Ghi chú; lập tay thì Khách hàng vẫn là ô chọn. Cột dòng: Mặt hàng (chip lô "Lô …, hạn …", chip "Sê-ri 4 trên 6"), Còn phải giao, Số lượng, ĐVT (kèm "= 100 m" khi khác đơn vị kho), Tồn ở kho; Đơn giá và Thành tiền ẩn mặc định (`defaultHidden` của `DocLineColumn`, bật bằng "Cấu hình cột"). Số liệu một lần cho cả phiếu: `POST /api/sales/deliveryContext` (`server/sales/delivery-context.ts`, gọi `entryContext` của kho, thêm còn phải giao, cờ sê-ri/lô, hạn lô; hook `use-delivery-context.ts`). Thiếu tồn: ba cách xử lý (`ShortagePanel`); thiếu sê-ri: dải vàng + "Quét sê-ri" (`SerialDialog`, dùng `ScanInput` với `apply`, `delivery-serials.ts`). "Lấy dòng từ đơn bán" là `take-order.tsx`. "Bút toán khi xác nhận" cộng số lượng × `estimatedRate` của phiếu kho, chỉ khi Kế toán bật và người xem có nhóm Giá. Phiếu nháp không có khối "Tiền".
- Danh sách phiếu: số đếm trên hai tab (tổng của chính bộ lọc, nên phạm vi dữ liệu vẫn giữ), sắp theo `progressInvoiced` tăng rồi ngày giảm, câu cuối trang qua `footnote` của `DocumentListView`.
- Phiếu đã huỷ: khung đỏ "Đã huỷ <ngày>, <người huỷ>. <lý do nếu có> Sổ kho đã ghi ngược" (`CancelledNotice`; người, lý do đọc từ dòng `record.cancel` của nhật ký của chính phiếu). Không có "Sửa đổi" và "Tạo bản sao" (`copyable={false}`, đúng mock `da-huy`/`thao-tac`; trang bản ghi dùng chung vẫn có hai thao tác này cho đơn mua, nhận hàng). Thao tác huỷ của phiếu giao hiện không hỏi lý do.
- "Hàng lên xe" (mock `hom-nay`, `giao-mo`, `giao-quet`, `giao-du`, chỉ điện thoại): ở dưới 48rem, tab "Giao hôm nay" của danh sách là trang `DeliveryToday` (thẻ phiếu, "Gọi", "Mở phiếu"), "Mở phiếu" đặt `?load=<id>` và danh sách đổi thành `DeliveryLoad` (tích từng dòng, quét sê-ri, "Xác nhận đã giao"). Hai màn thay cho bảng ngay trong trang danh sách nên không có route và không có quyền trang riêng. Dòng tích lưu ở cột `loaded` của dòng phiếu (migration `202612260410`), sê-ri ghi qua `POST /api/sales/deliverySerials`, tích qua `POST /api/sales/deliveryLoad`; cả hai cần quyền sửa chính phiếu và chỉ nhận phiếu nháp (400). Dòng giữ sê-ri tự tích khi đủ sê-ri. Từ 768 trở lên không có màn riêng.
- Giờ giao dùng `TimeInput` chung (24 giờ). Danh sách phiếu giao xếp phiếu đã xác nhận trước (đã huỷ, nháp sau), chưa lập hoá đơn trước, ngày mới trước; phiếu giao trong ngày và phiếu chờ hoá đơn vì thế đứng đầu.
- Hoá đơn bán (đợt 3): dùng chung màn hoá đơn kế toán (`client/pages/accounting/invoices/`), phần riêng ở `client/pages/sales/invoice/` (`sources.tsx` "Lấy dòng từ", `chain-facts.tsx` liên kết đơn và phiếu) và `server/sales/invoice-*.ts`. "Tạo ▾" từ đơn bán và phiếu giao mở `/sales/sales-invoices/new?source=<loại>:<id>`; nguồn dòng lấy ở `GET /api/sales/invoiceSources`. Mọi nơi ghi `deliveredQty` đi qua `writeDeliveredWithInvoices`. Hạn mức nợ chỉ kiểm khi dòng không theo đơn hay phiếu hoặc khách được miễn (`creditLimitApplies`). Cờ `soRequired`, `dnRequired` của khách MIỄN yêu cầu đơn/phiếu trong thiết lập bán hàng (như ERPNext). Hoá đơn kiêm xuất kho ghi sổ kho lúc duyệt (`salesInvoiceApproval`, người duyệt thật), kiểm ngày đóng băng và kỳ đã khoá như phiếu giao.
- Hoá đơn bán, đợt 3 pha 2 (màn theo mẫu `hoa-don-*`): cột phải gồm Tiền (chỉ số), Thanh toán (Thu tiền luôn), Hoá đơn điện tử, Bút toán (`client/pages/sales/invoice/journal-preview.tsx`: nháp xem trước, đã duyệt "Bút toán đã ghi"), Khác (có cả các ô kế toán; hoá đơn bán KHÔNG còn nhóm "Kế toán"). Nhóm thuế, mẫu thuế và chiết khấu thêm của hoá đơn bán nằm trong mục "Thuế và phí" dưới dòng hàng (hoá đơn mua giữ ở "Tiền"). "Thu tiền luôn" là `is_pos` của ERPNext với một dòng thanh toán: cột `isPos`, `paymentSource` (`cash` hoặc tài khoản ngân hàng), `cashBankAccount`, `paidAmount`, `basePaidAmount` (migration `202612270600_sales_invoice_pos`); luật ở `invoice-rules.ts` dùng chung với `isPaid` của hoá đơn mua; bút toán Nợ tiền / Có 131 cùng chứng từ ở `invoice-build.ts`; nguồn tiền ở `GET /api/sales/invoicePaymentSources`. Hoá đơn trả hàng bỏ qua `isPos`. Hoá đơn bán mới lấy mẫu số và ký hiệu hoá đơn điện từ hoá đơn gần nhất có chúng. `GET /api/sales/invoiceNotices` trả thêm `payment` (thu đủ ngày…, quá hạn N ngày) cho hoá đơn đã duyệt. Xem trước bút toán (`posting.preview`) gom cả lỗi của trình dựng thành `issues`, không trả 400. Cột "Phiếu giao" chỉ hiện khi các dòng đến từ nhiều phiếu.
- Chưa làm: "Tạo ▾" trên phiếu giao (hoá đơn bán hàng: đợt 3; trả hàng bán: đợt 4); các trạng thái đã đóng, hoàn thành, một phần hoá đơn đến cùng hoá đơn (đợt 3), vì "Đóng phiếu" cần phần thực hiện của quy trình gắn hoá đơn.

`ScanCamera` (`#components/scan-camera`) có `inline` (khung camera nằm trong trang, không nút/hộp thoại, tự nêu lý do khi không có camera) và `continuous` (quét liền, bỏ mã trùng 2,5 giây); màn "Hàng lên xe" dùng cả hai. Bộ đọc: `BarcodeDetector` sẵn của trình duyệt khi nó đọc được `code_128` (Chrome Android), còn lại nạp `barcode-detector/ponyfill` với file `zxing_reader.wasm` lấy từ chính bản build (`?url`, không CDN), vì Safari iPhone không có bộ đọc sẵn (chủ, 2026-12-20). Hộp "Quét sê-ri" của phiếu nháp là MỘT ô "Quét mã hoặc gõ sê-ri rồi Enter" cộng nút Camera (màn cảm ứng) mở khung camera quét liền ngay trong hộp; nó không dùng `ScanInput`, vì ô quét đó thuộc công tắc "Mã vạch" (`itemBarcodes`) và chỉ đọc mã hàng, tắt công tắc là hộp mất cả ô lẫn camera. Mỗi mã nhận được kêu một tiếng "ting" và rung ngắn, mã bị từ chối (trùng, mặt hàng khác, không tìm thấy, không lưu được) kêu hai tiếng trầm và rung hai nhịp: gọi `scanBeep('ok' | 'error')` từ `#components/scan-beep` ở chỗ quyết định nhận hay từ chối, không ở `ScanCamera`. iPhone không rung được từ trang web và tắt tiếng khi gạt sang im lặng. Camera quét liền chỉ trả lại cùng một mã khi mã đó đã ra khỏi khung 2,5 giây. `ScanCamera` chỉ đọc vùng dưới khung ngắm (dải giữa, `AIM` trong `scan-camera.tsx`, phần ngoài làm tối), cắt từ ảnh camera có tính `object-cover`; đọc liên tục theo khung hình (`requestVideoFrameCallback`, không có thì `requestAnimationFrame`), mỗi lúc một lần thử, không chờ cố định. Việc đọc chạy trên điện thoại, server chỉ nhận mã đã đọc. Trang tạo phiếu giao chuyển về danh sách khi người dùng không có quyền tạo, để không gọi API nháp khi thiếu quyền.

## Trả hàng bán (đợt 4)

Spec `docs/design/ban-hang-fields/dot-4-tra-hang.md`, mã `server/sales/return-note.ts` (phiếu giao trả), `return-invoice.ts` (hoá đơn trả hàng / giảm giá), route `server/routes/sales-returns.ts`. Số lượng và tiền của phiếu trả lưu âm, đơn giá dương; người dùng gõ số dương. Trả không bao giờ vượt số đã giao / đã bán trừ số đã trả (khoá dòng gốc khi duyệt). Không trả từ chứng từ trả; chứng từ gốc đã có trả thì không huỷ được. Hoá đơn giảm giá không dòng hàng: `qty = -1`, `rate = +tiền`, trần là thành tiền dòng gốc trừ các lần trả/giảm trước. TT99 ghi nợ TK 521 (lá, đang dùng); TT133 ghi thẳng TK doanh thu của dòng. Hoàn tiền thật (phiếu chi) thuộc đợt 5; đợt này chỉ ghi số còn nợ khách ở hoá đơn trả. Mỗi cột lọc có chỉ mục, kể cả `returnKind`.

## Thư với khách (2026-12-25)

- Mỗi thư đi và thư trả lời của một báo giá nằm ở `quotationMails`; trạng thái thư mới nhất ghi thẳng lên báo giá (`mailState`, `mailAt`, `mailUnread`) để danh sách lọc, sắp mà không thêm truy vấn (`server/sales/quotation-mails.ts`). Mở bản ghi chỉ thêm một truy vấn theo chỉ mục `(quotationId, createdAt)`; không gọi mạng. Màn: `client/pages/sales/selling/mail-card.tsx`, `mail-reader.tsx` (thân thư tải khi mở).
- Đọc thư trả lời: `server/sales/mail-inbox.ts`, việc định kỳ `quotationInbox` 2 phút. Khoá cấu hình `mailInbox` (`server/config/mail-inbox.ts`): không đặt gì thì suy từ mailer của kênh email (`smtp.gmail.com` → `imap.gmail.com:993`, cùng tài khoản); `enabled: false` hoặc `MAIL_INBOX_ENABLED=false` là tắt. Không suy được thì không đọc gì.
- Chỉ đọc: mở INBOX bằng EXAMINE, tải bằng BODY.PEEK; không đánh dấu đã đọc, không chuyển, không xoá. Thư không khớp thư đã gửi thì không lưu, không ghi log.
- Khớp: In-Reply-To/References chứa Message-ID của mình; dự phòng: tiêu đề có số báo giá và người gửi là địa chỉ đã nhận thư. Thư báo không tới làm thư gốc thành "Không gửi được". Thư trả lời tự động được lưu, không tính là khách trả lời, không báo.
- Tệp kèm: tối đa 10 MB một tệp, 20 MB một thư, stream thẳng xuống ổ; to hơn chỉ ghi tên. Luôn tải về dạng đính kèm. HTML của khách đổi thành chữ, không bao giờ dựng.
- Thông báo `erp2.assignment.customerReply` (id không được chứa "quotation": màn thông báo cá nhân ẩn những id đó), gửi qua `noticeOutbox` nguồn `customerReply`, khoá theo thư nên đọc lại không báo hai lần. Tên loại phải có ở cả `server/locales` và `client/locales`.
- Sai mật khẩu hộp thư: `quotationMailbox.error = 'password'`, mục Gửi email trong Tình trạng hệ thống thành Hỏng và cảnh báo quản trị đi theo luật cảnh báo sẵn có. Lỗi khác: lùi dần tới 30 phút.
- Reply-To gồm địa chỉ công ty (chỉ khi đang đọc được hộp thư) và email thật của người gửi; bản vá `@nocobase/app-plugin-notification-providers` cho phép `replyTo` nhiều địa chỉ cách nhau bằng dấu phẩy.
- Máy chủ thư giả để thử: `storage/ui-workflow/qt-bo-o/thu-gia/` (`smtp.mjs`, `imap.mjs`, `thu.mjs`).

## Trả lời khách trong phần mềm (2026-12-25)

- Một khối cuộc trao đổi cho ba chỗ (`conversation.tsx`): Hộp thư, hộp "Thư với khách", điện thoại. Đầu vào duy nhất `GET /api/sales/quotations/:id/conversation` (`quotation-conversation.ts`); nội dung thư cũ chỉ tải khi mở dòng.
- Thư cũ nhất ở trên; thư mới nhất và thư được chỉ tới mở sẵn; quá 5 thư thì đoạn giữa gập, mỗi khoảng gập ghi số của riêng nó.
- Nút dưới thư khách (Đặt đơn bán, Báo mất) chỉ khi làm được; "Gửi trả lời" là nút đặc duy nhất, khoá khi trống. Bản nháp giữ trên máy theo từng báo giá, chung giữa Hộp thư và báo giá.
- Trả lời (`POST …/reply`, có `Idempotency-Key`): từ hộp thư công ty, `In-Reply-To` là thư khách mới nhất, `References` cả chuỗi, chữ ký theo thư báo giá; 10 MB một tệp, 20 MB một thư. Thư gửi đi không có PDF thì `kind` là `reply`, Nhật ký `what: 'reply'`.
- Người không xem giá: không có nội dung thư, ô trả lời hay tên, địa chỉ khách ở thư; tên người gửi phía mình vẫn hiện.
- Chữ là "Báo mất" ở mọi chỗ (không còn "Đánh dấu mất").

## Báo giá lại (2026-12-25)

- Báo giá mới ghi `supersedes` (chỉ đặt lúc tạo, `rules.ts` kiểm quyền và `assertRequotable`); báo giá cũ chỉ mang `isSuperseded`, `supersededBy(Number)` khi báo giá mới được duyệt hoặc xác nhận (`replaceOld`), huỷ báo giá mới thì mở lại. `supersededBy*` không được đánh dấu `figure`: lúc xác nhận các số đó bị đặt về 0.
- Đã thay thì máy chủ chặn đặt đơn, gửi, báo mất, báo giá lại (`SALES_QUOTATION_SUPERSEDED`, chỉ số mới). Chỗ đọc `isLost`/`isExpired` mới phải đọc thêm `isSuperseded`.
- `server/sales/requote.ts`: bản sao đầy đủ của báo giá, dòng đổi giá thì bỏ chiết khấu và phần cộng thêm cũ. Hộp `requote-dialog.tsx`; "Sửa thêm trên phiếu" là `/sales/quotations/new?requote=<id>`.
