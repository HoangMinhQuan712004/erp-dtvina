/** Từ B20-1 (phần máy chủ): tài sản cố định, gồm nhóm tài sản, vị trí, hệ số ca, thẻ tài sản, sổ khấu hao của thẻ và điều chuyển. */

export const errors = {
  ACCOUNTING_ITEM_ASSET_STOCK:
    'Mặt hàng là tài sản cố định thì không được quản lý tồn kho.',
  ACCOUNTING_ITEM_ASSET_CATEGORY_REQUIRED:
    'Mặt hàng là tài sản cố định thì phải chọn nhóm tài sản.',
  ACCOUNTING_ITEM_ASSET_EXISTS:
    'Không bỏ được dấu "Là tài sản cố định", vì đã có thẻ tài sản của mặt hàng này.',
  ACCOUNTING_ASSET_CATEGORY_NON_DEPRECIABLE:
    'Không đặt nhóm là không khấu hao được, vì còn tài sản đang khấu hao thuộc nhóm.',
  ACCOUNTING_ASSET_CATEGORY_BOOK_COUNT:
    'Tổng số lần khấu hao của dòng sổ phải từ 1 trở lên.',
  ACCOUNTING_ASSET_CATEGORY_BOOK_FREQUENCY:
    'Số tháng giữa hai lần khấu hao của dòng sổ phải từ 1 trở lên.',
  ACCOUNTING_ASSET_CATEGORY_BOOK_SALVAGE:
    'Tỷ lệ giá trị thu hồi phải từ 0 đến 100.',
  ACCOUNTING_ASSET_CATEGORY_BOOK_RATE: 'Tỷ lệ khấu hao không được âm.',
  ACCOUNTING_ASSET_CATEGORY_ACCOUNTS_REQUIRED:
    'Nhóm tài sản cần một dòng tài khoản.',
  ACCOUNTING_ASSET_CATEGORY_ACCOUNT_DUPLICATE:
    'Nhóm tài sản chỉ có một dòng tài khoản.',
  ACCOUNTING_ASSET_CATEGORY_ACCOUNT_INVALID:
    'Tài khoản phải là tài khoản chi tiết, đang dùng.',
  ACCOUNTING_ASSET_CATEGORY_ACCOUNT_TYPE:
    'Loại của tài khoản này không đúng với ô đã chọn. Đổi loại tài khoản hoặc chọn tài khoản khác.',
  ACCOUNTING_ASSET_CATEGORY_ACCOUNT_CURRENCY:
    'Tiền tệ của tài khoản phải là tiền tệ của công ty.',
  ACCOUNTING_ASSET_CATEGORY_CWIP_ACCOUNT:
    'Bật hạch toán xây dựng cơ bản dở dang thì phải chọn tài khoản dở dang ở dòng tài khoản hoặc ở Tài khoản mặc định.',
  ACCOUNTING_ASSET_CATEGORY_DEPRECIATION_ACCOUNTS:
    'Nhóm còn tài sản đang khấu hao, nên phải có tài khoản hao mòn lũy kế và chi phí khấu hao (ở dòng tài khoản hoặc ở Tài khoản mặc định).',
  ACCOUNTING_ASSET_CATEGORY_ACCOUNT_IN_USE:
    'Không đổi được tài khoản của nhóm, vì nhóm còn tài sản đang dùng.',
  ACCOUNTING_ASSET_CATEGORY_FIXED_ACCOUNT_MISSING:
    'Hãy chọn tài khoản tài sản cố định trong nhóm tài sản.',
  ACCOUNTING_ASSET_DEPRECIATION_ACCOUNTS_MISSING:
    'Hãy chọn tài khoản hao mòn lũy kế và chi phí khấu hao trong nhóm tài sản hoặc ở Tài khoản mặc định.',
  ACCOUNTING_ASSET_SHIFT_FACTOR_VALUE: 'Hệ số ca phải lớn hơn 0.',
  ACCOUNTING_ASSET_SHIFT_FACTOR_DEFAULT:
    'Đã có hệ số ca mặc định khác. Hãy bỏ dấu mặc định ở đó trước.',
  ACCOUNTING_ASSET_ITEM_MISSING: 'Mặt hàng không còn tồn tại.',
  ACCOUNTING_ASSET_ITEM_DISABLED: 'Mặt hàng đã ngừng dùng.',
  ACCOUNTING_ASSET_ITEM_NOT_FIXED:
    'Mặt hàng của thẻ tài sản phải là mặt hàng tài sản cố định.',
  ACCOUNTING_ASSET_ITEM_STOCK:
    'Mặt hàng của thẻ tài sản không được quản lý tồn kho.',
  ACCOUNTING_ASSET_CATEGORY_MISSING: 'Mặt hàng chưa có nhóm tài sản.',
  ACCOUNTING_ASSET_NON_DEPRECIABLE:
    'Nhóm tài sản này không khấu hao. Hãy tắt tính khấu hao hoặc chọn nhóm khác.',
  ACCOUNTING_ASSET_NET_AMOUNT_REQUIRED: 'Nhập giá mua ròng của tài sản.',
  ACCOUNTING_ASSET_NET_AMOUNT_PURCHASE:
    'Giá mua ròng phải bằng giá mua của một tài sản.',
  ACCOUNTING_ASSET_PURCHASE_DOCUMENT_REQUIRED:
    'Nhóm này hạch toán xây dựng cơ bản dở dang, nên thẻ tài sản phải tạo từ phiếu nhập hoặc hóa đơn mua.',
  ACCOUNTING_ASSET_AVAILABLE_DATE_REQUIRED: 'Nhập ngày sẵn sàng sử dụng.',
  ACCOUNTING_ASSET_AVAILABLE_BEFORE_PURCHASE:
    'Ngày sẵn sàng sử dụng không được trước ngày mua.',
  ACCOUNTING_ASSET_FINANCE_BOOKS_REQUIRED:
    'Nhập thông tin khấu hao của tài sản.',
  ACCOUNTING_ASSET_FULLY_DEPRECIATED_CALC:
    'Tài sản đã khấu hao hết thì không tính khấu hao nữa.',
  ACCOUNTING_ASSET_OPENING_DEPRECIATION:
    'Khấu hao lũy kế đầu kỳ không được lớn hơn giá mua ròng.',
  ACCOUNTING_ASSET_OPENING_COUNT_REQUIRED:
    'Nhập số lần khấu hao đã ghi đầu kỳ.',
  ACCOUNTING_ASSET_COST_CENTER_GROUP:
    'Trung tâm chi phí là nhóm, không dùng để ghi chứng từ.',
  ACCOUNTING_ASSET_COST_CENTER_MISSING:
    'Chọn trung tâm chi phí cho tài sản, hoặc chọn trung tâm chi phí khấu hao ở Tài khoản mặc định.',
  ACCOUNTING_ASSET_FINANCE_BOOK_DUPLICATE:
    'Mỗi sổ tài chính chỉ có một dòng. Hãy chọn sổ khác.',
  ACCOUNTING_ASSET_FINANCE_BOOK_EMPTY:
    'Khi có nhiều dòng sổ, mỗi dòng phải chọn sổ tài chính.',
  ACCOUNTING_ASSET_BOOK_SALVAGE_NEGATIVE:
    'Giá trị thu hồi sau thời gian sử dụng không được âm.',
  ACCOUNTING_ASSET_BOOK_SALVAGE_TOO_HIGH:
    'Giá trị thu hồi sau thời gian sử dụng phải nhỏ hơn giá mua ròng.',
  ACCOUNTING_ASSET_BOOK_START_BEFORE_PURCHASE:
    'Ngày khấu hao tiếp theo không được trước ngày mua.',
  ACCOUNTING_ASSET_BOOK_START_BEFORE_AVAILABLE:
    'Ngày bắt đầu khấu hao không được trước ngày sẵn sàng sử dụng.',
  ACCOUNTING_ASSET_BOOK_COUNT: 'Tổng số lần khấu hao phải lớn hơn 0.',
  ACCOUNTING_ASSET_BOOK_FREQUENCY:
    'Số tháng giữa hai lần khấu hao phải lớn hơn 0.',
  ACCOUNTING_ASSET_BOOK_WDV_RATE:
    'Phương pháp số dư giảm dần cần tỷ lệ khấu hao hoặc giá trị thu hồi.',
  ACCOUNTING_ASSET_BOOK_OPENING:
    'Khấu hao lũy kế đầu kỳ không được lớn hơn phần có thể khấu hao.',
  ACCOUNTING_ASSET_BOOK_OPENING_COUNT:
    'Tổng số lần khấu hao phải lớn hơn số lần đã ghi đầu kỳ.',
  ACCOUNTING_ASSET_CAPITALIZE_FIRST:
    'Tài sản gộp phải được vốn hóa trước khi duyệt.',
  ACCOUNTING_ASSET_CANCEL_MAINTENANCE:
    'Tài sản đang hỏng hoặc đang bảo trì. Hoàn tất sửa chữa và bảo trì rồi mới huỷ được thẻ.',
  ACCOUNTING_ASSET_CANCEL_STATUS:
    'Không huỷ được thẻ tài sản ở trạng thái hiện tại.',
  ACCOUNTING_ASSET_CANCEL_LINKED:
    'Không huỷ được thẻ tài sản: còn chứng từ đã duyệt gắn với nó. Huỷ chứng từ đó trước.',
  ACCOUNTING_ASSET_MOVEMENT_ASSET_STATE:
    'Tài sản chưa được duyệt, đã bán, đã thanh lý hoặc đã vốn hóa, hoặc bị chọn hai lần, nên không điều chuyển được.',
  ACCOUNTING_ASSET_MOVEMENT_TARGET_LOCATION: 'Chọn vị trí đến.',
  ACCOUNTING_ASSET_MOVEMENT_SOURCE_LOCATION_WRONG:
    'Tài sản không ở vị trí đi đã chọn.',
  ACCOUNTING_ASSET_MOVEMENT_FROM_EMPLOYEE: 'Chọn người đang giữ tài sản.',
  ACCOUNTING_ASSET_MOVEMENT_FROM_EMPLOYEE_WRONG:
    'Người này không phải người đang giữ tài sản.',
  ACCOUNTING_ASSET_MOVEMENT_TO_EMPLOYEE: 'Chọn người nhận tài sản.',
  ACCOUNTING_ASSET_MOVEMENT_SAME_LOCATION:
    'Vị trí đi và vị trí đến không được giống nhau.',
  ACCOUNTING_ASSET_MOVEMENT_DATE_BEFORE:
    'Ngày điều chuyển không được trước ngày của lần điều chuyển trước.',
  ACCOUNTING_ASSET_MOVEMENT_LINES_REQUIRED: 'Thêm tài sản cần điều chuyển.',
  ACCOUNTING_ASSET_SCHEDULE_START_TOO_EARLY:
    'Tài sản đã có số kỳ khấu hao ghi sổ đầu kỳ; ngày bắt đầu khấu hao phải sau ngày sẵn sàng sử dụng ít nhất bấy nhiêu kỳ. Sửa lại các ngày.',
  ACCOUNTING_ASSET_SCHEDULE_LOW_VALUE:
    'Nguyên giá quá nhỏ để khấu hao trong số kỳ đã khai: kỳ đầu ra không dương.',
  ACCOUNTING_ASSET_SCHEDULE_NO_DEFAULT_SHIFT:
    'Cần đặt một hệ số ca mặc định để khấu hao theo ca.',
  ACCOUNTING_ASSET_SCHEDULE_NOT_FOUND:
    'Không tìm thấy lịch khấu hao của tài sản và sổ này.',
  ACCOUNTING_ASSET_SCHEDULE_NOT_CALCULATED: 'Tài sản này không tính khấu hao.',
  ACCOUNTING_ASSET_SCHEDULE_ASSET_NOT_APPROVED:
    'Thẻ tài sản chưa được duyệt; duyệt thẻ trước.',
  ACCOUNTING_ASSET_SCHEDULE_NOT_DRAFT:
    'Chỉ sửa được lịch khấu hao của thẻ chưa duyệt.',
  ACCOUNTING_ASSET_SCHEDULE_NOT_MANUAL:
    'Chỉ sửa tay được lịch của sổ khấu hao phương pháp Thủ công.',
  ACCOUNTING_ASSET_SCHEDULE_ROW_BOOKED:
    'Kỳ này đã có phiếu khấu hao, không sửa được.',
  ACCOUNTING_ASSET_SCHEDULE_MANUAL_AMOUNT:
    'Số tiền khấu hao của mỗi kỳ phải lớn hơn 0.',
  ACCOUNTING_ASSET_SCHEDULE_MANUAL_DATE:
    'Ngày khấu hao không được trước ngày sẵn sàng sử dụng.',
  ACCOUNTING_ASSET_SCHEDULE_MANUAL_TOTAL:
    'Tổng số tiền khấu hao các kỳ chưa ghi phải bằng giá trị cần khấu hao (giá trị còn lại trừ giá trị thanh lý).',
  ACCOUNTING_ASSET_EXPECTED_VALUE:
    'Giá trị thanh lý dự kiến không được nhỏ hơn giá trị còn lại sau khi chạy hết lịch.',
  ACCOUNTING_ASSET_DEPR_ENTRY_TYPE:
    'Phiếu có tài khoản khấu hao phải là loại Phiếu khấu hao.',
  ACCOUNTING_ASSET_DEPR_ENTRY_EXPENSE:
    'Tài khoản chi phí khấu hao phải là tài khoản chi phí.',
  ACCOUNTING_ASSET_DEPR_ACCOUNT_ROOT:
    'Tài khoản chi phí khấu hao phải là tài khoản thu nhập hoặc chi phí.',
  ACCOUNTING_ASSET_DEPR_ROW_BOOKED: 'Kỳ khấu hao này đã có phiếu.',
  ACCOUNTING_ASSET_DEPR_STATUS:
    'Thẻ tài sản không ở trạng thái ghi được khấu hao (cần Đã duyệt hoặc Đã khấu hao một phần, có tính khấu hao).',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_NO_SCHEDULE:
    'Không tìm thấy lịch khấu hao đang dùng của tài sản và sổ này.',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_NOT_SHIFT_BASED:
    'Lịch khấu hao của tài sản và sổ này không khấu hao theo ca.',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_BOOKED:
    'Kỳ đã ghi khấu hao thì không đổi ca được.',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_UNBALANCED:
    'Số ca tăng thêm không cân được bằng cách giảm ca của các kỳ sau kỳ đã đổi.',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_NO_MATCH:
    'Không tìm được ca phù hợp để bù phần chênh lệch hệ số.',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_RESTORE:
    'Không huỷ được: lịch khấu hao đã đổi hoặc đã ghi khấu hao sau khi phiếu phân ca được duyệt.',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_BOOK_REQUIRED:
    'Thẻ có nhiều sổ khấu hao: chọn sổ tài chính.',
  ACCOUNTING_ASSET_CWIP_ACCOUNT_MISSING:
    'Chưa chọn tài khoản xây dựng cơ bản dở dang ở nhóm tài sản hoặc ở Tài khoản mặc định.',
  ACCOUNTING_ASSET_AUTO_NAMING_SERIES_REQUIRED:
    'Mặt hàng tự tạo tài sản phải có mẫu số thẻ.',
  ACCOUNTING_ASSET_AUTO_LOCATION_REQUIRED:
    'Dòng hoá đơn tự tạo tài sản phải có vị trí tài sản.',
  ACCOUNTING_ASSET_PURCHASE_CANCEL_LINKED:
    'Không huỷ được hoá đơn: thẻ tài sản đã duyệt gắn với nó. Huỷ thẻ trước.',
  ACCOUNTING_ASSET_PURCHASE_RETURN_LINKED:
    'Không trả hàng được: thẻ tài sản đã duyệt gắn với hoá đơn gốc. Huỷ thẻ trước.',
  ACCOUNTING_ASSET_PURCHASE_DOCUMENT_DRAFT:
    'Hoá đơn mua của thẻ phải đã được duyệt.',
  ACCOUNTING_ASSET_PURCHASE_DOCUMENT_QTY:
    'Số thẻ tài sản vượt số lượng trên hoá đơn mua.',
  ACCOUNTING_ASSET_PURCHASE_EXISTING:
    'Tài sản có sẵn không gắn với hoá đơn mua.',
  ACCOUNTING_ASSET_SALE_ASSET_REQUIRED:
    'Dòng bán mặt hàng tài sản phải chọn thẻ tài sản.',
  ACCOUNTING_ASSET_SALE_RETURN_AGAINST_REQUIRED:
    'Hoá đơn trả hàng tài sản phải ghi hoá đơn gốc.',
  ACCOUNTING_ASSET_SALE_NOT_APPROVED: 'Thẻ tài sản bán phải đã được duyệt.',
  ACCOUNTING_ASSET_SALE_STATUS:
    'Thẻ tài sản không bán được ở trạng thái hiện tại.',
  ACCOUNTING_ASSET_SALE_ALREADY_SOLD: 'Thẻ tài sản này đã bán.',
  ACCOUNTING_ASSET_SALE_BEFORE_DEPRECIATION:
    'Ngày bán không được trước kỳ khấu hao đã ghi gần nhất.',
  ACCOUNTING_ASSET_SALE_QTY: 'Số lượng bán vượt số lượng của thẻ tài sản.',
  ACCOUNTING_ASSET_SALE_NOT_PREPARED:
    'Thẻ còn khấu hao chưa ghi hoặc phần chưa tách trước khi bán: duyệt hoá đơn trực tiếp từ bản nháp, hoặc ghi khấu hao đến ngày bán trước.',
  ACCOUNTING_ASSET_DISPOSAL_ACCOUNTS_MISSING:
    'Chưa chọn tài khoản thu nhập thanh lý, chi phí thanh lý và trung tâm chi phí khấu hao ở Tài khoản mặc định.',
  ACCOUNTING_ASSET_DISPOSAL_DATE_BEFORE_AVAILABLE:
    'Ngày thanh lý không được trước ngày sẵn sàng sử dụng.',
  ACCOUNTING_ASSET_SCRAP_STATUS:
    'Thẻ tài sản phải đã duyệt và chưa bán, huỷ bỏ hay vốn hoá.',
  ACCOUNTING_ASSET_SCRAP_FUTURE:
    'Không huỷ bỏ tài sản vào ngày trong tương lai.',
  ACCOUNTING_ASSET_SCRAP_BEFORE_PURCHASE:
    'Ngày huỷ bỏ không được trước ngày mua.',
  ACCOUNTING_ASSET_SCRAP_BEFORE_DEPRECIATION:
    'Ngày huỷ bỏ không được trước kỳ khấu hao đã ghi gần nhất.',
  ACCOUNTING_ASSET_RESTORE_NOT_SCRAPPED:
    'Tài sản chưa bị huỷ bỏ nên không khôi phục được.',
  ACCOUNTING_ASSET_SPLIT_STATUS:
    'Thẻ tài sản không tách được ở trạng thái hiện tại.',
  ACCOUNTING_ASSET_SPLIT_QTY:
    'Số lượng tách phải lớn hơn 0 và nhỏ hơn số lượng của thẻ.',
  ACCOUNTING_ASSET_NOT_FOUND: 'Không tìm thấy thẻ tài sản.',
  ACCOUNTING_ASSET_ADJUST_NOT_APPROVED:
    'Thẻ phải được duyệt trước khi đánh giá lại giá trị.',
  ACCOUNTING_ASSET_ADJUST_DISPOSED:
    'Thẻ đã bán, huỷ bỏ hoặc vốn hoá, không đánh giá lại được.',
  ACCOUNTING_ASSET_ADJUST_BEFORE_PURCHASE:
    'Ngày đánh giá lại không được trước ngày mua của thẻ.',
  ACCOUNTING_ASSET_ADJUST_BEFORE_DEPRECIATION:
    'Ngày đánh giá lại không được trước kỳ khấu hao đã ghi gần nhất.',
  ACCOUNTING_ASSET_ADJUST_NEGATIVE: 'Giá trị mới không được âm.',
  ACCOUNTING_ASSET_ADJUST_BOOK_NOT_ON_ASSET:
    'Sổ tài chính không có trên thẻ này.',
  ACCOUNTING_ASSET_ADJUST_BOOK_REQUIRED:
    'Chọn sổ tài chính, vì thẻ có sổ có tên.',
  ACCOUNTING_ASSET_ADJUST_NO_DIFFERENCE: 'Giá trị mới bằng giá trị hiện tại.',
  ACCOUNTING_ASSET_ADJUST_ACCOUNT:
    'Tài khoản chênh lệch phải là tài khoản chi tiết có thật.',
  ACCOUNTING_ASSET_ADJUST_SPLIT_AFTER:
    'Thẻ đã bị tách sau lần đánh giá lại này nên không huỷ được. Hãy đánh giá lại từng thẻ.',
  ACCOUNTING_ASSET_STOCK_ITEM:
    'Vật tư phải là mặt hàng giữ trong kho, không phải tài sản cố định và đang dùng.',
  ACCOUNTING_ASSET_STOCK_WAREHOUSE: 'Hãy chọn kho lấy vật tư.',
  ACCOUNTING_ASSET_STOCK_QTY:
    'Số lượng phải lớn hơn 0; dòng có số sê-ri thì phải đủ số sê-ri bằng số lượng.',
  ACCOUNTING_ASSET_STOCK_ACCOUNT:
    'Hãy chọn tài khoản ghi giá trị vật tư (tài khoản chi tiết).',
  ACCOUNTING_ASSET_STOCK_PERIODIC_CAPITALIZE:
    'Công ty kiểm kê định kỳ không ghi bút toán lúc xuất vật tư nên không đưa giá trị vào nguyên giá tài sản được.',
  ACCOUNTING_ASSET_CAPITALIZATION_NO_SOURCE:
    'Hãy nêu tài sản, dịch vụ hoặc vật tư được dùng.',
  ACCOUNTING_ASSET_RECEIPT_LOCATION:
    'Mặt hàng tài sản tự tạo thẻ phải có vị trí trên dòng.',
  ACCOUNTING_ASSET_RECEIPT_QTY:
    'Mặt hàng tài sản tạo một thẻ cho mỗi đơn vị nên số lượng phải là số nguyên.',
  ACCOUNTING_ASSET_RECEIPT_NAMING_SERIES:
    'Mặt hàng tự tạo thẻ nhưng chưa có chuỗi đặt tên.',
  ACCOUNTING_ASSET_RECEIPT_RETURN_LINKED:
    'Phiếu nhập có thẻ tài sản đã duyệt gắn với nó. Hãy huỷ các thẻ trước khi trả hàng.',
  ACCOUNTING_ASSET_RECEIPT_CANCEL_LINKED:
    'Phiếu nhập này gắn với thẻ tài sản đã duyệt. Hãy huỷ thẻ trước.',
  ACCOUNTING_ASSET_RECEIPT_PRICE_DEPRECIATING:
    'Thẻ tài sản do phiếu nhập tạo đã khấu hao nên giá của hoá đơn không đổi nguyên giá ở đây được.',
  ACCOUNTING_ASSET_REPAIR_STATUS:
    'Thẻ đã bán, huỷ bỏ hoặc vốn hoá, không sửa chữa được.',
  ACCOUNTING_ASSET_REPAIR_COMPLETION_REQUIRED:
    'Ngày hoàn thành là bắt buộc khi phiếu sửa chữa đã hoàn thành.',
  ACCOUNTING_ASSET_REPAIR_DATES: 'Ngày hoàn thành không được trước ngày hỏng.',
  ACCOUNTING_ASSET_REPAIR_BEFORE_AVAILABLE:
    'Ngày hỏng không được trước ngày sẵn sàng sử dụng của thẻ.',
  ACCOUNTING_ASSET_REPAIR_DUPLICATE:
    'Cặp hoá đơn mua và tài khoản chi phí trùng nhau giữa các dòng.',
  ACCOUNTING_ASSET_REPAIR_INVOICE_NOT_APPROVED: 'Hoá đơn mua phải được duyệt.',
  ACCOUNTING_ASSET_REPAIR_EXPENSE_ACCOUNT:
    'Tài khoản chi phí không phải của một dòng không nhập kho trong hoá đơn mua.',
  ACCOUNTING_ASSET_REPAIR_EXCEEDS:
    'Chi phí sửa chữa vượt phần hoá đơn mua chưa phân bổ cho phiếu sửa chữa khác.',
  ACCOUNTING_ASSET_REPAIR_NOT_COMPLETED:
    'Chỉ phiếu sửa chữa có trạng thái Hoàn thành mới duyệt được.',
  ACCOUNTING_ASSET_CAP_TARGET_TYPE: 'Tài sản đích phải là tài sản gộp.',
  ACCOUNTING_ASSET_CAP_TARGET_STATE:
    'Tài sản đích phải đang nháp, chưa bán, huỷ bỏ hay vốn hoá.',
  ACCOUNTING_ASSET_CAP_CONSUMED_STATE:
    'Tài sản dùng phải đã duyệt, chưa bán, huỷ bỏ hay vốn hoá.',
  ACCOUNTING_ASSET_CAP_CONSUMED_TARGET:
    'Tài sản dùng không được là tài sản đích.',
  ACCOUNTING_ASSET_CAP_CONSUMED_DUPLICATE: 'Tài sản dùng bị thêm nhiều lần.',
  ACCOUNTING_ASSET_CAP_CONSUMED_BEFORE_DEPRECIATION:
    'Tài sản dùng không vốn hoá được trước kỳ khấu hao đã ghi gần nhất.',
  ACCOUNTING_ASSET_CAP_SERVICE_ITEM:
    'Dòng dịch vụ cần mặt hàng dịch vụ, không quản lý kho và không phải tài sản.',
  ACCOUNTING_ASSET_CAP_SERVICE_AMOUNT:
    'Số lượng và đơn giá của dòng dịch vụ phải lớn hơn 0.',
  ACCOUNTING_ASSET_CAP_SOURCE_REQUIRED:
    'Phiếu vốn hoá cần ít nhất một dòng tài sản dùng hoặc dịch vụ.',
  ACCOUNTING_ASSET_CAP_TARGET_ACTIVE:
    'Tài sản đích đã có phiếu vốn hoá hoạt động.',
};

/** Tên loại danh mục (`catalogs.types`). */
export const catalogTypes = {
  location: 'Vị trí',
  assetShiftFactor: 'Hệ số ca',
  assetCategory: 'Nhóm tài sản',
};

/** Các cột của mặt hàng và của danh mục tài sản (`catalogs.fields`). */
export const catalogFields = {
  isFixedAsset: 'Là tài sản cố định',
  assetCategory: 'Nhóm tài sản',
  assetNamingSeries: 'Dãy số của tài sản',
  autoCreateAssets: 'Tự tạo thẻ tài sản khi mua',
  isGroupedAsset: 'Gộp thành một thẻ',
  parentLocation: 'Vị trí cha',
};

export const assetCategory = {
  fields: {
    enableCwipAccounting: 'Hạch toán xây dựng cơ bản dở dang',
    nonDepreciableCategory: 'Nhóm không khấu hao',
    fixedAssetAccount: 'Tài khoản tài sản cố định',
    accumulatedDepreciationAccount: 'Tài khoản hao mòn lũy kế',
    depreciationExpenseAccount: 'Tài khoản chi phí khấu hao',
    capitalWorkInProgressAccount: 'Tài khoản xây dựng cơ bản dở dang',
  },
  lines: {
    financeBooks: 'Sổ khấu hao',
    accounts: 'Tài khoản',
  },
};

export const assetShiftFactor = {
  fields: {
    shiftFactor: 'Hệ số ca',
    isDefault: 'Mặc định',
  },
};

export const assetFinanceBook = {
  fields: {
    financeBook: 'Sổ tài chính',
    depreciationMethod: 'Phương pháp khấu hao',
    totalNumberOfDepreciations: 'Tổng số lần khấu hao',
    frequencyOfDepreciation: 'Số tháng giữa hai lần khấu hao',
    depreciationStartDate: 'Ngày bắt đầu khấu hao',
    expectedValueAfterUsefulLife: 'Giá trị thu hồi sau thời gian sử dụng',
    valueAfterDepreciation: 'Giá trị còn lại sau khấu hao',
    valueAdjustmentAmount: 'Chênh lệch do đánh giá lại',
    rateOfDepreciation: 'Tỷ lệ khấu hao',
    isRateOfDepreciationEntered: 'Tỷ lệ khấu hao do người dùng nhập',
    salvageValuePercentage: 'Tỷ lệ giá trị thu hồi',
    dailyProrataBased: 'Chia theo ngày',
    shiftBased: 'Theo ca',
    totalNumberOfBookedDepreciations: 'Số lần khấu hao đã ghi',
    increaseInAssetLife: 'Số tháng kéo dài thời gian sử dụng',
  },
  options: {
    depreciationMethod: {
      straightLine: 'Đường thẳng',
      doubleDecliningBalance: 'Số dư giảm dần kép',
      writtenDownValue: 'Số dư giảm dần',
      manual: 'Nhập tay',
    },
  },
};

export const asset = {
  actions: {
    scrap: 'Huỷ bỏ tài sản',
    restore: 'Khôi phục tài sản',
  },
  title: 'Tài sản cố định',
  fields: {
    assetName: 'Tên tài sản',
    itemCode: 'Mặt hàng',
    itemName: 'Tên mặt hàng',
    assetCategory: 'Nhóm tài sản',
    assetType: 'Loại tài sản',
    location: 'Vị trí',
    custodian: 'Người giữ',
    costCenter: 'Trung tâm chi phí',
    department: 'Bộ phận',
    purchaseDate: 'Ngày mua',
    purchaseInvoice: 'Hoá đơn mua',
    purchaseInvoiceItem: 'Dòng hoá đơn mua',
    purchaseReceipt: 'Phiếu nhận hàng',
    purchaseReceiptItem: 'Dòng phiếu nhận',
    availableForUseDate: 'Ngày sẵn sàng sử dụng',
    disposalDate: 'Ngày thanh lý',
    journalEntryForScrap: 'Bút toán huỷ bỏ',
    calculateDepreciation: 'Tính khấu hao',
    isFullyDepreciated: 'Đã khấu hao hết',
    netPurchaseAmount: 'Giá mua ròng',
    purchaseAmount: 'Giá mua',
    additionalAssetCost: 'Chi phí thêm',
    totalAssetCost: 'Nguyên giá',
    valueAdjustmentAmount: 'Chênh lệch do đánh giá lại',
    valueAfterDepreciation: 'Giá trị còn lại',
    openingAccumulatedDepreciation: 'Khấu hao lũy kế đầu kỳ',
    openingNumberOfBookedDepreciations: 'Số lần khấu hao đã ghi đầu kỳ',
    depreciationMethod: 'Phương pháp khấu hao',
    totalNumberOfDepreciations: 'Tổng số lần khấu hao',
    frequencyOfDepreciation: 'Số tháng giữa hai lần khấu hao',
    nextDepreciationDate: 'Ngày khấu hao tiếp theo',
    defaultFinanceBook: 'Sổ tài chính mặc định',
    deprEntryPostingStatus: 'Kết quả ghi khấu hao',
    assetStatus: 'Trạng thái tài sản',
    bookedFixedAsset: 'Đã ghi tăng tài sản cố định',
    splitFrom: 'Tách từ thẻ',
    assetQuantity: 'Số lượng',
    serialNumber: 'Số sê-ri',
    manufacturer: 'Hãng sản xuất',
    image: 'Ảnh thiết bị',
    policyNumber: 'Số hợp đồng bảo hiểm',
    insurer: 'Đơn vị bảo hiểm',
    insuredValue: 'Giá trị bảo hiểm',
    insuranceStartDate: 'Bảo hiểm từ ngày',
    insuranceEndDate: 'Bảo hiểm đến ngày',
    comprehensiveInsurance: 'Bảo hiểm toàn diện',
  },
  lines: {
    financeBooks: 'Sổ khấu hao',
  },
  options: {
    assetType: {
      existingAsset: 'Tài sản có sẵn',
      compositeAsset: 'Tài sản gộp',
      compositeComponent: 'Cấu phần của tài sản gộp',
    },
    depreciationMethod: {
      straightLine: 'Đường thẳng',
      doubleDecliningBalance: 'Số dư giảm dần kép',
      writtenDownValue: 'Số dư giảm dần',
      manual: 'Nhập tay',
    },
    deprEntryPostingStatus: {
      successful: 'Thành công',
      failed: 'Lỗi',
    },
    assetStatus: {
      draft: 'Nháp',
      submitted: 'Đã duyệt',
      cancelled: 'Đã huỷ',
      partiallyDepreciated: 'Đã khấu hao một phần',
      fullyDepreciated: 'Đã khấu hao hết',
      sold: 'Đã bán',
      scrapped: 'Đã huỷ bỏ',
      outOfOrder: 'Đang hỏng',
      capitalized: 'Đã vốn hoá',
      workInProgress: 'Đang xây dựng',
    },
  },
};

export const assetMovement = {
  title: 'Điều chuyển tài sản',
  fields: {
    purpose: 'Mục đích',
    transactionDate: 'Ngày giờ điều chuyển',
    referenceDoctype: 'Loại chứng từ tham chiếu',
    referenceName: 'Chứng từ tham chiếu',
    asset: 'Tài sản',
    assetName: 'Tên tài sản',
    sourceLocation: 'Vị trí đi',
    targetLocation: 'Vị trí đến',
    fromEmployee: 'Người giao',
    toEmployee: 'Người nhận',
  },
  lines: {
    assets: 'Tài sản',
  },
  options: {
    purpose: {
      issue: 'Giao cho người dùng',
      receipt: 'Nhận vào',
      transfer: 'Chuyển vị trí',
      transferAndIssue: 'Chuyển vị trí và giao người',
    },
  },
};

export const assetShiftAllocation = {
  title: 'Phân ca khấu hao',
  fields: {
    asset: 'Tài sản',
    financeBook: 'Sổ tài chính',
    previousDepreciationSchedule: 'Lịch trước',
    scheduleDate: 'Ngày khấu hao',
    depreciationAmount: 'Số tiền khấu hao',
    accumulatedDepreciationAmount: 'Hao mòn luỹ kế',
    journalEntry: 'Phiếu kế toán',
    shift: 'Ca',
  },
  lines: {
    depreciationSchedule: 'Phân ca các kỳ',
  },
};
/** B20-4: the value adjustment, the repair and the capitalization of an asset. */
export const assetValueAdjustment = {
  title: 'Đánh giá lại tài sản',
  fields: {
    asset: 'Tài sản',
    assetCategory: 'Nhóm tài sản',
    financeBook: 'Sổ tài chính',
    date: 'Ngày đánh giá lại',
    currentAssetValue: 'Giá trị hiện tại',
    newAssetValue: 'Giá trị mới',
    differenceAmount: 'Chênh lệch',
    costCenter: 'Trung tâm chi phí',
    differenceAccount: 'Tài khoản chênh lệch',
    journalEntry: 'Phiếu kế toán đánh giá lại',
  },
};
export const assetRepair = {
  title: 'Sửa chữa tài sản',
  fields: {
    failureDate: 'Ngày hỏng',
    completionDate: 'Ngày hoàn thành',
    repairStatus: 'Trạng thái sửa chữa',
    description: 'Mô tả sự cố',
    repairedBy: 'Người sửa',
    actionsPerformed: 'Việc đã làm',
    downtime: 'Thời gian ngừng máy (giờ)',
    repairCost: 'Chi phí sửa chữa',
    asset: 'Tài sản',
    assetName: 'Tên tài sản',
    capitalizeRepairCost: 'Vốn hoá chi phí sửa chữa',
    costCenter: 'Trung tâm chi phí',
    project: 'Dự án',
    totalRepairCost: 'Tổng chi phí sửa chữa',
    increaseInAssetLife: 'Kéo dài thời gian sử dụng (tháng)',
    assetValueUpdated: 'Đã cộng vào giá trị tài sản',
    purchaseInvoice: 'Hoá đơn mua',
    expenseAccount: 'Tài khoản chi phí',
    invoiceRepairCost: 'Chi phí sửa chữa của dòng',
    consumedItemsCost: 'Giá trị vật tư đã dùng',
    stockItemCode: 'Mặt hàng (vật tư)',
    itemName: 'Tên mặt hàng',
    warehouse: 'Kho',
    consumedQuantity: 'Số lượng dùng',
    valuationRate: 'Đơn giá xuất kho',
    totalValue: 'Giá trị',
    batchNo: 'Lô',
    serialNo: 'Số sê-ri',
    stockExpenseAccount: 'Tài khoản ghi giá trị',
  },
  lines: {
    invoices: 'Hoá đơn mua của lần sửa chữa',
    stockItems: 'Vật tư đã dùng (lấy từ kho)',
  },
  options: {
    repairStatus: {
      pending: 'Đang chờ',
      completed: 'Hoàn thành',
      cancelled: 'Đã huỷ',
    },
  },
};
export const assetCapitalization = {
  title: 'Vốn hoá tài sản',
  fields: {
    title: 'Tiêu đề',
    targetItemCode: 'Mặt hàng đích',
    targetAsset: 'Tài sản đích (tài sản gộp)',
    targetAssetName: 'Tên tài sản đích',
    postingDate: 'Ngày ghi sổ',
    postingTime: 'Giờ ghi sổ',
    setPostingTime: 'Đặt giờ ghi sổ',
    assetItemsTotal: 'Tổng giá trị tài sản dùng',
    financeBook: 'Sổ tài chính',
    serviceItemsTotal: 'Tổng dịch vụ',
    totalValue: 'Tổng giá trị',
    targetIncomingRate: 'Giá trị ghi vào tài sản đích',
    costCenter: 'Trung tâm chi phí',
    project: 'Dự án',
    targetFixedAssetAccount: 'Tài khoản tài sản cố định đích',
    asset: 'Tài sản',
    assetName: 'Tên tài sản',
    itemCode: 'Mặt hàng',
    itemName: 'Tên mặt hàng',
    assetValue: 'Giá trị còn lại',
    assetGrossValue: 'Nguyên giá',
    fixedAssetAccount: 'Tài khoản tài sản cố định',
    currentAssetValue: 'Giá trị hiện tại',
    serviceItemCode: 'Mặt hàng dịch vụ',
    expenseAccount: 'Tài khoản chi phí',
    qty: 'Số lượng',
    uom: 'Đơn vị tính',
    rate: 'Đơn giá',
    amount: 'Thành tiền',
    stockItemsTotal: 'Tổng giá trị vật tư',
    stockItemCode: 'Mặt hàng (vật tư)',
    warehouse: 'Kho',
    stockQty: 'Số lượng',
    valuationRate: 'Đơn giá xuất kho',
    batchNo: 'Lô',
    serialNo: 'Số sê-ri',
    purchaseReceiptItem: 'Dòng phiếu nhập',
  },
  lines: {
    assetItems: 'Tài sản được dùng',
    serviceItems: 'Dịch vụ được dùng',
    stockItems: 'Vật tư đã dùng (lấy từ kho)',
  },
};

/** The notice of a depreciation job that left rows unbooked; merged into `accounting.notices` by the locale index. */
export const notices = {
  depreciationFailed: {
    name: 'Khấu hao không ghi được',
    trigger:
      'Việc nền khấu hao không ghi được một số dòng của thẻ tài sản, hoặc dòng rơi vào kỳ đã khoá',
    recipients:
      'Những người giữ vai trò đặt trong Thiết lập kế toán (người của công ty nếu chưa ai giữ)',
    rule: 'Hộp thư, và email nếu người đó có địa chỉ. Dòng lỗi được thử lại ở lần chạy sau; dòng ở kỳ đã khoá được ghi khi kỳ mở lại.',
    title: 'Khấu hao chưa ghi được {{count}} dòng',
    body: 'Việc khấu hao ngày {{date}} còn {{count}} dòng chưa ghi ở các thẻ {{assets}}:\n{{errors}}',
  },
  variables: {
    date: 'Ngày chạy việc',
    assets: 'Các thẻ tài sản bị lỗi',
  },
};
