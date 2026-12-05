# Góp ý của chủ dự án về giao diện: theo dõi tới khi có bằng chứng

Đây là bảng theo dõi. Mỗi góp ý ghi kèm luật hoặc phép đo của máy chấm (`scripts/ui-audit/`) chặn nó, đợt làm, trạng thái và bằng chứng. Trạng thái "xong" chỉ được ghi khi có ảnh trên staging và máy chấm báo 0 lỗi cho phép đo đó. Cách bảo đảm xem ở [record-layout.md](record-layout.md) mục 10c. Người điều phối cập nhật bảng mỗi khi xong một đợt.

| # | Ngày | Góp ý | Chặn bằng | Đợt | Trạng thái | Bằng chứng |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 12-05 | Dải sổ xuống dưới dòng không tối ưu (PKT-2026-00002) | [line-details.md](../../.agents/rules/line-details.md); máy chấm: không có dải `--muted` dưới dòng | chi tiết dòng | đã dựng ở 9 chỗ, chờ máy chấm | `storage/ui-workflow/line-details-build/` |
| 2 | 12-05 | Tham khảo mẫu trước khi đề xuất | quy trình: bản đọc lại có ảnh mẫu (10c mục 3) | mọi đợt | đang áp | |
| 3 | 12-05 | Ghi thiết kế chung trước, rồi thay toàn bộ | luật dùng chung, sửa ở thành phần chung | mọi đợt | đang áp | |
| 4 | 12-05 | Dòng nháp xấu ("tởm lợm"), nhiều chỗ như vậy (HDB-2026-01030) | luật 22–23; máy chấm: cắt chữ, vượt ô, ô nhập lệch chiều cao | rà bảng dòng | đang làm | |
| 5 | 12-05 | Hai vùng trái phải cuộn độc lập ở mọi module | máy chấm: cuộn con lăn từng cột | khung hai cột | đang làm | |
| 6 | 12-05 | Thiết kế lại trái phải theo mẫu đơn mua, gọn và bao quát | luật 1–16; trang so sánh với mẫu | 2, 3–6 | chưa làm | |
| 7 | 12-05 | Lặp thông tin nhiều lần (HDM-2026-00003) | luật 17–19; máy chấm: số in hai lần | 2, 3–6 | chưa làm | |
| 8 | 12-05 | Cái tốt của mẫu thành luật, sửa toàn bộ erp2 | luật 1–26; đợt soát toàn bộ | 2–7 | luật xong, màn chưa đổi | |
| 9 | 12-05 | Học phông, màu, cỡ chữ của mẫu | luật 20–21; máy chấm: cỡ chữ ngoài thang, màu ngoài token | 0 | đã lên staging, chờ máy chấm | `storage/ui-workflow/rl-wave0/` |
| 10 | 12-05 | Học bảng nhưng giữ chức năng hiện có (cấu hình cột…) | danh mục giữ nguyên 10b; máy chấm: nút cấu hình, tay nắm kéo cột | 1a | đã lên staging, đang kiểm | |
| 11 | 12-05 | Ưng thiết kế bảng lúc nhập liệu | luật 23 | rà bảng dòng, 2 | một phần đang làm | |
| 12 | 12-05 | Có thật xem ảnh mẫu không; con lăn kẹt ở khung dòng | máy chấm: cuộn con lăn trên khung chi tiết dòng | khung hai cột | có mã (`83a0050b`), chưa kiểm trên staging | |
| 13 | 12-06 | Vi phạm nguyên tắc bảng, mũi tên ở cuối xấu | luật 6, 22; máy chấm: cột tên ≥ 13rem, vượt ô | rà bảng dòng | đang làm | |
| 14 | 12-06 | Bảng nhập liệu thiếu kéo cột và cấu hình cột | 10b; máy chấm: nút cấu hình, tay nắm kéo cột | rà bảng dòng | đang làm | |
| 15 | 12-06 | Bản phác danh sách bỏ nút cấu hình, cắt cột cuối | 10b; máy chấm: cột cuối nằm trọn | 1a | bản phác đã sửa (`a98f4b6c`) | |
| 16 | 12-06 | Điều phối và lập kế hoạch cho tốt | mục 10b, 10c | mọi đợt | đang áp | |
| 17 | 12-06 | Tab Bút toán dính mép, có thanh cuộn thừa, gọi hoá đơn là "phiếu" | máy chấm: thanh cuộn ngang khi không tràn | khung hai cột | đang làm | |
| 18 | 12-06 | Thẻ gập xấu; tệp và bình luận mỗi module một kiểu; phiên con phải đọc luật | luật 24–25; máy chấm: thẻ gập, trường bắt buộc bị gập, khối tệp và bình luận; bản đọc lại | 2 | luật xong, mã chưa làm | |
| 19 | 12-06 | Biểu tượng cấu hình cột vẽ mới, không đồng bộ | luật 26; máy chấm: biểu tượng không phải lucide | 2–7 | bản phác đã sửa (`b7014dcd`) | |
| 20 | 12-06 | Có triệt để không, phải bảo đảm | mục 10c: máy chấm, trang so sánh, bản đọc lại, ảnh chuẩn, bảng này | mọi đợt | kế hoạch đã ghi | |
