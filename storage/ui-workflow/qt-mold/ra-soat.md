# Rà màn hình erp-qt-mold (2026-12-22)

Kết quả: chạy mới đến hết thiết lập ban đầu, năm phân hệ sạch ở danh sách, form tạo và chi tiết với chữ kế toán; còn lộ ở bước thiết lập ban đầu, phần Cài đặt hệ thống và vài câu chữ. Mục 1 và 2 CHẶN thiết lập ban đầu nếu để mặc định của lõi. Không mục nào được sửa ở repo này (trừ hai chỗ chỉnh mặc định để đi tiếp, nêu ở mục 1 và 2): việc sửa là của erp2.

## Cách rà

- App dev của repo này, cổng 13600, DB SQLite mới trong `storage/database.sqlite` (không đụng DB, Redis của erp2-dev). Admin riêng, mật khẩu trong `admin.env` (mode 600) cùng thư mục. Đã tắt app và trình duyệt sau khi rà.
- Giao diện tiếng Việt (`i18n.defaultLocale: vi-VN` trong config.yml cục bộ); bước thiết lập chạy lúc giao diện còn tiếng Anh nên ảnh `setup-*` bằng tiếng Anh.
- Đi qua 1440×900 (chuột) và 390×844 (cảm ứng): menu của 5 phân hệ, mọi trang trong menu và trong mục Thiết lập của từng phân hệ, nút thêm/tạo đầu tiên (form), dòng đầu tiên (chi tiết). Tổng 68 trang, 155 ảnh ở 1440 và 115 ảnh ở 390; ảnh ở `shots/` (tên `<rộng>-<đường dẫn>-<list|form|detail>.png`), kết quả máy đọc ở `review-*.json`, quét chữ theo: kế toán, tài khoản, sổ cái, nhật ký chung, trung tâm chi phí, năm tài chính, khấu hao, ngoại tệ, tỷ giá, bút toán, sê-ri, truy xuất, chất lượng, POS, ...
- Dữ liệu thử đã tạo để có màn chi tiết: 1 khách, 1 nhà cung cấp, 3 mặt hàng (nhóm Khuôn, Sơn, Nhựa). Chưa có đơn, hoá đơn, lệnh sản xuất, định mức nên chưa xem được chi tiết của chúng.
- Đã xác minh đúng cấu hình: `GET /api/features` trả 13 khoá trần; ba công tắc bật sẵn và Sản xuất không nằm trong danh sách tắt; sau thiết lập có 56 đơn vị tính (55 mặc định + Phuy) và nhóm hàng Khuôn, Sơn, Nhựa.

## 1. Thiết lập ban đầu dừng giữa chừng (chặn)

Chọn mặc định của lõi: bước 2 "Ai giữ sổ kế toán?" mặc định "Kế toán làm việc trong app", rồi bước 3 Hoàn tất. Kết quả: "4 phần chưa nạp xong ... Chi tiết công ty, sơ đồ tài khoản và năm tài chính: You may not create fiscalYear" (ảnh `setup-4-done.png` của lần chạy đầu). Nguyên nhân: câu trả lời "trong app" bật phân hệ Kế toán, mà Kế toán nằm trong trần nên loại chứng từ năm tài chính bị đóng, `SetupService.declare` (`server/accounting/setup.ts`, `makeYear`) tạo năm tài chính qua đường có kiểm quyền thì bị từ chối. Ở repo này đã chỉnh để đi tiếp: mặc định câu trả lời là "nơi khác" (`emptyDraft` trong `client/pages/company-type/setup/model.ts`). Sửa gốc ở erp2: khi Kế toán đóng thì bỏ hẳn câu hỏi này và đi nhánh không người trông.

## 2. Thiết lập tự đóng Tài sản và tự chọn VAT trực tiếp (chặn / làm mất phân hệ)

- Tài sản: bước 3 để "Tài sản cố định" không tích; thiết lập tắt mọi phần nó không được bảo bật, nên `fixedAssets` bị ghi vào danh sách tắt (lần chạy thứ hai). Ở repo này đã chỉnh: tích sẵn Tài sản (`parts`). Ở erp2 nên cân nhắc: thiết lập không tắt một phần mà người dùng không được thấy rõ.
- VAT: doanh thu "Dưới 1 tỷ" cho mặc định "Trực tiếp trên doanh thu"; lưu thì báo "The direct method of VAT needs the tax industry groups: switch them on first" vì `salesTaxLocations` nằm trong trần. Người dùng bị kẹt ở "Tiếp tục nạp". Chưa chỉnh gì ở repo này (đi tiếp bằng doanh thu "1 đến 3 tỷ"). Sửa ở erp2: khi nhóm ngành thuế bị đóng thì thiết lập không đề xuất và không ghi phương pháp trực tiếp.
- Sau lỗi mục 1 và 2, thiết lập đã nạp một nửa và không quay lại được từ giao diện (cả "Tiếp tục nạp" lặp lại kế hoạch cũ): phải dựng lại DB. Nên có đường sửa kế hoạch ở erp2.

## 3. Chữ kế toán trong bước thiết lập (ảnh `setup-2-size.png`, `setup-2c-result.png`, `setup-3-details.png`, `setup-3-filled.png`)

- Bước 2: "Trả lời vài câu để app chọn sổ sách luật yêu cầu", khối "Ai giữ sổ?" cùng hai lựa chọn ("Thêm phân hệ Kế toán", "Phân hệ Kế toán bị ẩn..."), thẻ "Sổ sách cho doanh nghiệp nhỏ và vừa, Thông tư 133/2016/TT-BTC", danh sách "Sơ đồ tài khoản, Sổ nhật ký chung và sổ cái tài khoản, Báo cáo tài chính năm, Tờ khai thuế GTGT", câu "Sau khi có bút toán, chuẩn mực chỉ đổi từ năm tài chính sau".
- Bước 3: ô "Phương pháp tính giá tồn kho" ghi "Bình quân di động ... chỉ doanh nghiệp siêu nhỏ", "Phương pháp VAT", "Tiền tệ của sổ sách", "Mua bán bằng ngoại tệ" (ngoại tệ đã bị đóng), mục "Các phần bật: ... Kế toán" (bật được nhưng bị trần khoá, nhìn như chọn được), "Tài sản cố định: Khấu hao xe, máy, thiết bị".

## 4. Cài đặt hệ thống

- Đánh số chứng từ (`settings/numbering`, `1440-settings-numbering-list.png`): còn nhóm "Kế toán".
- Quy trình duyệt (`settings/process/definitions`, `...-list.png`): còn nhóm "Kế toán".
- Vai trò (`settings/permissions`, `...-list.png`, `...-form.png`): bảng quyền liệt kê "Tài khoản ngân hàng", "Loại tài khoản ngân hàng", "Phân loại tài khoản ngân hàng", "Tiền tệ", "TÀI KHOẢN" (đối tượng của phần đã đóng).
- Công ty (`settings/accounting/company`, `1440-settings-accounting-company-list.png`): địa chỉ trang có chữ `accounting`; trang có "Phương pháp tính thuế GTGT", "Theo định dạng của tiền tệ", "Cách làm tròn"; không có ô tài khoản.
- Phân hệ và tính năng (`settings/features`, `...-list.png`): dòng Tài sản ghi "Khấu hao" (phần khấu hao đã đóng cùng Kế toán).
- Thiết lập kho (`settings/general/stock`): câu "Các nhóm Lô và hạn dùng, Số sê-ri chỉ hiện khi bật tính năng tương ứng" nói về Số sê-ri là phần đã tắt hẳn.
- Người dùng, "Thêm người" (`settings`, form): chữ "Tài khoản mới / Tạo tài khoản" là tài khoản đăng nhập, không phải kế toán: không cần sửa.

## 5. Tài sản

- Nhóm tài sản (`fixed-assets/asset-categories`, `1440-...-list.png`): trang mô tả "Mỗi nhóm có các tài khoản của nhóm và sổ khấu hao..." và "cách khấu hao", trong khi form chỉ còn ô Tên (rỗng và gần vô nghĩa khi tắt kế toán).
- Tổng quan Tài sản (`1440-fixed-assets-list.png`): "Thẻ thiết bị, điều chuyển, sửa chữa và bảo trì" nhắc sửa chữa, bảo trì (`assetMaintenance` đã tắt).
- Thẻ tài sản mới (`1440-fixed-assets-assets-form.png`): sạch; "Số sê-ri" ở đây là số máy của thiết bị, không phải phần Số sê-ri đã tắt.

## 6. Trang chủ và biểu mẫu

- Trang chủ, khối "Phân hệ của bạn" (`setup-4-done.png`, sau thiết lập): chỉ có Bán hàng, Mua hàng, Kho, Tài sản; thiếu thẻ Sản xuất dù phân hệ đã bật.
- Form khách hàng và nhà cung cấp (`1440-sales-customers-form.png`, `1440-purchasing-suppliers-form.png`): có ô "Tài khoản ngân hàng của công ty" (ngân hàng của đối tác; chủ cần quyết có giữ không, không chắc là sổ kế toán) và "Người quản lý tài khoản" (là người phụ trách khách, không phải kế toán).
- Thuế còn trên chứng từ Mua/Bán (hoá đơn mua `1440-purchasing-purchase-invoices-form.png`): "Nhóm thuế", "Mẫu thuế và phí", "Không làm tròn tổng", "Loại hoá đơn", "Hàng nhập khẩu". Không phải kế toán sổ sách nhưng là thuế: chủ quyết có giữ cho xưởng này không.

## Sạch (quét chữ cả trang, xem ảnh mẫu)

Hoá đơn, đơn, phiếu nhận, phiếu giao, trả hàng, phiếu thu, chi trả, công nợ, danh sách và form mặt hàng/kho/phiếu kho/kiểm kê/lô/sổ kho/tồn kho, lệnh sản xuất, phiếu công đoạn, xuất nguyên liệu, nhập thành phẩm, tiêu hao, định mức, công đoạn, quy trình công đoạn, trạm sản xuất, thẻ và điều chuyển tài sản, vị trí, các nhóm danh mục: không có ô tài khoản, trung tâm chi phí, sổ cái, ngoại tệ, sê-ri, POS, nhóm ngành thuế, hay chữ kế toán. Ở 390 không trang nào tràn ngang; danh sách mặt hàng thành thẻ như quy định.

## Chưa rà được

- 390: nút thêm của 8 trang không khớp tên mà script tìm (Trả lại hàng mua và bán, Thu tiền, Trả tiền, Kiểm kê, Nhập công nợ đầu kỳ, Xuất nguyên liệu, Nhập thành phẩm), nên form của chúng chỉ có ở 1440.
- Chi tiết của đơn mua và bán, hoá đơn, phiếu kho, lệnh sản xuất, BOM, phiếu công đoạn (chưa có dữ liệu): mới xem danh sách và form.
- Chỉ tài khoản quản trị; chưa thử vai trò ít quyền, chế độ tối, 1024 và 768; chỉ tiếng Việt.
- Báo cáo sâu (sổ kho, tồn kho, công nợ phải thu) chỉ xem trang đầu, không lọc, không xuất Excel/In.
