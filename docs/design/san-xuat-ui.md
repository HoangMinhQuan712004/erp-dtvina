# Sản xuất lõi: màn hình và mẫu cần vẽ

> **Phạm vi (chủ dự án 2026-12-22):** bố cục trong tệp này chỉ đúng cho bản đủ. Dự án đóng `fullEntry` theo [`.agents/rules/short-form.md`](../../.agents/rules/short-form.md) và các mẫu ghi ở đó, ở cả màn nhập lẫn màn xem. Luồng, trạng thái và luật nghiệp vụ đúng cho cả hai bản.

Đi kèm `san-xuat.md` và `san-xuat-fields/`. Khuôn: `ban-hang-ui.md`, `mua-hang-ui.md`, `record-layout.md`, `line-details.md`. Mẫu đặt ở `docs/design/mockups/san-xuat/`, mỗi màn vẽ bản TẮT Kế toán trước (mặc định), bản bật Kế toán chỉ vẽ phần khác. Bốn khổ 1440, 1024, 768, 390 với cảm ứng. Mẫu dùng tham số trạng thái `?s=`.

Quy tắc chung: số lượng và ĐVT luôn hai cột riêng (`record-layout.md` 22b); dòng nhiều chi tiết dùng dòng phụ, bảng bên hoặc sheet điện thoại, không dải dưới dòng (`line-details.md`); mỗi chứng từ có tab "Nhật ký"; bảng dùng DataTable; thẻ không có viền một bên; không ngăn thông tin bằng dấu chấm giữa.

## 1. Danh sách màn

| Màn | Đường | Đợt | Ghi chú |
|---|---|---|---|
| Danh sách BOM, mở một BOM | `/manufacturing/boms` | 1 | |
| Danh sách Lệnh sản xuất, một lệnh | `/manufacturing/work-orders` | 2 | tab: Tổng quan, Nguyên liệu, Công đoạn, Phiếu liên quan, Nhật ký |
| Xuất nguyên liệu | `/manufacturing/transfers` | 3 | tạo từ lệnh |
| Phiếu công đoạn | `/manufacturing/job-cards` | 4 | màn xưởng, ưu tiên điện thoại |
| Nhập thành phẩm | `/manufacturing/entries` | 5 | tạo từ lệnh |
| Giá thành kỳ | `/manufacturing/costing` | 6 | chỉ khi bật Kế toán |
| Danh mục Công đoạn, Trạm; Thiết lập Sản xuất | trong thiết lập | 0 | một dòng thiết lập |

Menu: nhóm "Sản xuất" chỉ hiện khi công tắc `manufacturing` bật. Giá thành kỳ ẩn khi tắt Kế toán.

## 2. Lệnh sản xuất (màn trung tâm)

Đầu: số lệnh, mặt hàng, số cần làm với ĐVT riêng, thanh tiến độ (đã làm / cần), trạng thái. Nút theo trạng thái, chỉ những nút ERPNext có: "Xuất nguyên liệu" (`work_order.js`), "Xuất thêm" (`work_order.js:935-1000`), "Nhập thành phẩm", "Trả nguyên liệu" (`work_order.js:316-330`, chỉ sau Hoàn thành hoặc Đóng), "Đóng".

Tab Nguyên liệu: bảng mỗi dòng có Cần, Đã xuất, Đã dùng, Đã trả (số lượng và ĐVT hai cột). Dòng bấm mở bảng bên với các phiếu xuất của dòng đó (không dải dưới dòng).

Tab Công đoạn: mỗi công đoạn một dòng: thứ tự, công đoạn, trạm, đạt, hao hụt, giờ, trạng thái; bấm mở Phiếu công đoạn.

Overview chỉ có tối đa ba thay đổi gần nhất, dẫn tới tab Nhật ký (quy tắc `AGENTS.md`, mục Nhật ký).

Trạng thái cần vẽ: Nháp; Chưa bắt đầu; Đang làm (một phần); Hoàn thành; Đóng; lệnh có công đoạn và không có công đoạn; tắt/bật Kế toán (cột chi phí ẩn/hiện); lỗi tải; trống.

## 3. Xuất nguyên liệu, kể cả nguyên thùng

Trên máy tính: bảng dòng nguyên liệu: mặt hàng, Số lượng, ĐVT (hai cột), lô, Quy ra ĐVT kho (số tự tính). Chọn ĐVT "Thùng" thì cột "Quy ra" hiện 20 kg. Gợi ý nhỏ dưới ô số lượng: "Cần 12 kg, đã xuất 0 kg" để người dùng thấy xuất vượt.

Báo lỗi khi vượt mức cho phép: nói rõ mức cho phép và nguồn cài đặt ("Vượt mức xuất thêm 10%"), gợi ý "Xuất thêm" (nút có sẵn).

Phiếu trả thừa: cùng bảng, mỗi dòng có Số lượng trả (tối đa đã xuất trừ đã dùng), hiện trần ngay dưới ô.

Trạng thái: bình thường; xuất bằng Thùng; vượt mức (lỗi); xuất thêm; trả thừa; trả vượt trần (lỗi); lệnh chưa Hoàn thành khi mở "Trả nguyên liệu" (nút khoá kèm lý do).

## 4. Điện thoại cho người xưởng: ghi sản lượng và cân trả

Mục tiêu: một tay, ngón cái, nhập số thật nhanh. Hai tác vụ.

### 4.1 Ghi sản lượng công đoạn (Phiếu công đoạn)

Danh sách phiếu của tôi/trạm tôi, thẻ mỗi phiếu: công đoạn, lệnh, mặt hàng, Cần, Đã làm, trạng thái. Bấm vào mở phiếu toàn màn:
- Đầu: công đoạn, trạm, "Cần X, còn Y".
- Nút lớn "Bắt đầu" / "Tạm dừng" / "Kết thúc lượt" (ghi `timeLogs`, `fromTime` và `toTime`); giờ tự điền.
- Khi kết thúc lượt: hiện sheet dưới màn "Số đạt" (số lớn, bàn phím số) và "Hao hụt"; số có ĐVT riêng ghi bên cạnh.
- Công đoạn trước chưa có số: phiếu khoá, nói công đoạn nào (`validate_sequence_id`, `job_card.py:1755`).

### 4.2 Cân trả phần thừa

Mở từ lệnh Hoàn thành, nút "Trả nguyên liệu" (nút có sẵn). Màn điện thoại là danh sách dòng nguyên liệu còn thừa, mỗi dòng một thẻ:
- Tên nguyên liệu, "Đã xuất 20 kg, đã dùng 12 kg, thừa 8 kg".
- Ô "Số lượng trả" (số lớn) và cột ĐVT riêng bên cạnh. Điền sẵn bằng số thừa theo sổ.
- Đã chốt (`san-xuat.md` mục 10, điểm 8): chỉ MỘT ô nhập là "Số lượng trả" (người xưởng cân phần còn lại rồi gõ số đó), ĐVT là cột riêng. Dưới ô có dòng phụ tự tính "Thực dùng = đã xuất trừ số trả" để người xưởng thấy ngay. Dòng phụ chỉ để xem, không lưu thành trường; chỉ `qty` của dòng phiếu trả được lưu.
- Nút "Trả vào kho" cố định đáy màn; sau đó hiện xác nhận có số.

Trạng thái cần vẽ cho điện thoại: danh sách phiếu (trống, có, tải); phiếu chưa bắt đầu; đang chạy lượt; kết thúc lượt (sheet nhập); phiếu khoá do công đoạn trước; cân trả bình thường; cân trả có số lẻ; trả vượt trần (lỗi); mất mạng khi ghi (giữ số đã nhập, báo thử lại).

## 5. Nhập thành phẩm

Đầu: lệnh, số làm ra lần này với ĐVT riêng, hao hụt, kho nhập. Dòng nguyên liệu: mặt hàng, Số lượng dùng, ĐVT (hai cột), mặc định theo chế độ tiêu hao (theo BOM hoặc theo số đã xuất); cột "Định mức" để so sánh, chênh hiện màu. Cuối: Giá thành phẩm tạm tính (chỉ khi bật Kế toán hiện cả cấu phần NVL và chế biến; tắt Kế toán chỉ hiện một giá).

Trạng thái: theo BOM; theo số đã xuất; sửa xuống thực dùng; tiêu hao vượt định mức (nhãn "Vượt mức", gắn 632 khi bật Kế toán); lệnh có công đoạn chưa xong (lỗi, `validate_job_card_pending_production`); nhập vượt `overproduction`; hoàn thành lệnh sau phiếu cuối.

## 6. Giá thành kỳ (chỉ khi bật Kế toán)

Đầu: kỳ, nút "Chạy giá thành". Bảng dòng theo lệnh/sản phẩm: Đầu kỳ, NVL, Nhân công, SXC, Vượt mức, Cuối kỳ, Giá thành thực tế, Giá tạm tính, Chênh. Mỗi dòng bấm mở bảng bên nhập dở dang cuối kỳ: số lượng (ĐVT riêng), mức hoàn thành % theo công đoạn (biên bản kiểm kê). Có tab "Thẻ giá thành" in theo S37-DN (TT99) hoặc S18-DNN (TT133) và tab "Sổ chi phí" theo S36-DN hoặc S17-DNN; nút in dùng module In theo mẫu có sẵn.

Trạng thái: nháp; đã chạy; đã ghi sổ; thiếu dở dang cuối kỳ (cảnh báo); TT99 và TT133 (khác khoản mục); kiểm kê định kỳ (tuỳ TT, `san-xuat.md` mục 5.4).

## 7. Đánh số, quyền, thông báo

Số mọi chứng từ lấy từ trang Đánh số. Quyền theo `permission-workspace.ts`; người xưởng chỉ có quyền Phiếu công đoạn và Trả nguyên liệu; chỉ kế toán thấy Giá thành kỳ. Không thêm thông báo mới trong đợt này.
