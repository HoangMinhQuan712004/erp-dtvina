# Soát lỗi "nham nhở" ở các module cài đặt (chủ phàn nàn 2026-12-12)

> Hướng sửa nay là [lam-lai-5-module.md](lam-lai-5-module.md); chỗ nào khác nhau thì theo tài liệu đó. Danh sách dưới đây chỉ để đối chiếu.

Chủ khoanh Quy trình duyệt, Đánh số chứng từ, In ấn, AI, Tình trạng hệ thống và nói các màn, nhất là màn chi tiết, làm "nham nhở, thiếu trách nhiệm". Ví dụ chủ đưa: ngăn kéo "Thêm bước duyệt".

Nguyên nhân gốc: mỗi phiên tự dựng khung ngăn kéo, thẻ lựa chọn, báo lỗi theo kiểu riêng; tôi duyệt bằng máy (gập, tràn, lỗi 5xx) mà không tự nhìn từng màn. Ảnh soát: `storage/ui-workflow/soat-nham-nho/` (staging, 1440 và 390).

Mọi mục dưới đây phải sửa và có ảnh trước/sau ở 1440, 1024, 768, 390. AI và Tình trạng hệ thống đang làm lại theo [lam-lai-ai-2.md](lam-lai-ai-2.md) và [tinh-trang-2.md](tinh-trang-2.md), cũng phải theo phần A.

## Nguyên tắc chủ chốt (chủ, 2026-12-12): thông minh, tiện, dễ hiểu, ÍT CHỮ

"Cái tôi cần là ui/ux thông minh hơn, tiện dụng hơn, dễ hiểu và dễ dùng, chứ không phải nhồi nhét một đống chữ vào." Mọi mục dưới đây sửa theo hướng bớt chữ:

- Không đoạn giải thích, không dòng chữ phụ dưới ô. Nếu một ô cần giải thích mới hiểu thì đổi chính ô đó (nhãn rõ hơn, lựa chọn có sẵn, ví dụ ngay trong ô) chứ không thêm chữ.
- Máy làm thay người: điền sẵn giá trị hay dùng nhất, ẩn cái hiếm dùng sau một công tắc, chọn từ danh sách thay vì gõ, xem trước kết quả thay vì mô tả.
- Câu đọc lại chỉ một dòng ngắn, và chỉ ở nơi người dùng dựng điều kiện (bước duyệt, luồng).
- Nhãn ngắn, động từ rõ; trạng thái bằng màu và một chữ, không câu.

## A. Phần dùng chung (sửa một lần, mọi màn dùng lại)

1. **Khung ngăn kéo** (Sheet bên phải): nút phóng to nằm lệch phía trên tiêu đề; tiêu đề không thẳng lề với nội dung; chân chỉ có nút lưu, không có "Huỷ"; ở 1440 nút lưu bên phải, ở 390 bên trái; chân che mất dòng cuối nội dung ở 390. Sửa: một khung chung, đầu gồm tiêu đề, mô tả, nút phóng to và nút đóng cùng một hàng, thẳng lề với thân; chân luôn có "Huỷ" và nút chính, cùng phía ở mọi bề rộng; thân chừa đủ chỗ cho chân.
2. **Thẻ lựa chọn** (Ai duyệt, Khi nào cần duyệt): trông như ô nhập, không có dấu chọn; hai thẻ cùng hàng cao thấp khác nhau. Sửa: một thành phần chung kiểu radio có vòng tròn chọn, các thẻ cùng hàng bằng nhau, chọn rồi có viền và nền rõ.
3. **Báo lỗi**: "Chưa chọn giá trị." là một hộp đỏ lớn tách khỏi ô bị lỗi, hiện ngay khi vừa chọn "Chỉ khi…". Sửa: lỗi nằm ngay dưới ô, chỉ hiện sau khi người dùng rời ô hoặc bấm lưu.
4. **Câu đọc lại** ("Mọi hoá đơn mua cần trưởng đơn vị cấp 1 duyệt."): nằm trong khung viền giống ô nhập, giữa form. Sửa: một khối tóm tắt nền nhạt, không viền ô, đặt ngay trên chân.
5. **Chữ phụ**: quá nhiều dòng chữ xám 12px dưới mỗi ô, khó đọc. Sửa: bỏ gần hết; thứ còn lại tối thiểu 13px. Xem nguyên tắc chủ chốt.
6. **Nhiễu lặp lại**: cùng một biểu tượng, cùng một dòng phụ, cùng một nhãn trên mọi dòng của danh sách. Sửa: bỏ những gì giống nhau ở mọi dòng.
7. **Khung lồng khung**: viền trong viền trong viền. Sửa: tối đa hai lớp viền (trang có thẻ; trong thẻ không có thẻ viền nữa, dùng vạch ngăn).
8. **Dải lọc dưới dải tab** (Tất cả / Mẫu riêng / Mẫu chuẩn dưới dải In ấn): nhìn như tab lồng tab. Sửa: thành ô lọc trong thanh công cụ của bảng.
8a. **Thứ tự đầu trang khác nhau giữa các module**: Quy trình duyệt là đầu trang rồi dải tab; In ấn là dải tab trên cùng rồi mới tới đầu trang "Mẫu in" có biểu tượng; Đánh số không có dải tab mà có nút "Lịch sử đánh số" đứng lẻ. Sửa: mọi module cùng một kiểu: đầu trang (biểu tượng, tên, mô tả, nút chính), rồi dải tab, rồi nội dung.
8b. **Thanh trên cùng ở điện thoại**: tên trang xuống hai dòng ("Theo loại / chứng từ", "Chứng từ / thanh toán") hoặc cắt giữa chữ ("Cài đặt hệ th…"). Sửa: một dòng, cắt có dấu ba chấm ở cuối.
8c. **Hàng lọc lệch**: ở Lịch sử chạy, ô "Loại chứng từ" có nhãn trên còn ô tìm thì không, hai ô lệch nhau; công tắc nằm hàng riêng. Sửa: các ô lọc cùng một hàng, cùng chiều cao, không nhãn trên (dùng chữ gợi ý).

## B. Quy trình duyệt

9. Cột trái: 25 dòng đều có chữ phụ "Duyệt ngay". Sửa: loại không có bước duyệt thì không có dòng phụ; loại có thì ghi "n luồng, m chứng từ chờ".
10. Khối "Ai duyệt": dòng trống cộng nút "Thêm bước duyệt", rồi vạch, rồi đoạn giải thích dài cộng nút "Thêm luồng theo điều kiện" — hai nút thêm không rõ khác nhau. Sửa: một nút "Thêm bước duyệt"; luồng theo điều kiện là lựa chọn bên trong, không đoạn giải thích.
11. "Quy trình phiên bản 1" dưới tên loại: vô nghĩa với người dùng. Bỏ khỏi đầu; phiên bản xem ở Lịch sử.
12. Sơ đồ: khung lớn, phần lớn trống, đường chéo nhau, nút "Nháp" hình viên thuốc. Sửa: sơ đồ gọn vừa nội dung, không đường chéo, nút cùng kiểu với các nút khác.
13. Ngăn "Thêm bước duyệt": "Lên mấy cấp" là ô chữ hết bề ngang cho một con số, giải thích vụng. Sửa: bỏ ô số; thành một ô chọn "Trưởng đơn vị" với các lựa chọn viết sẵn bằng lời ("của người lập", "trên một cấp", "trên hai cấp"), không chữ giải thích. Khoảng cách giữa các nhóm câu hỏi đều nhau.
14. Nhóm "Nhiều người duyệt cùng bước" ("Cách quyết", "Bỏ qua nhóm"): từ khó hiểu, luôn chiếm chỗ dù hiếm dùng. Sửa: lời thường ("Cần mấy người đồng ý", "Không tìm được người duyệt thì"), đặt sau một lựa chọn "Có nhiều người cùng duyệt bước này" (bật thì hiện, không phải gập).
15. "Thêm luồng theo điều kiện" mở sang trang riêng, breadcrumb khác ("Luồng duyệt › Luồng duyệt mới"), mất dải tab của module; câu "Dùng khi luôn luôn."; "Đã lưu hết" trên form mới chưa lưu; trang trống quá nửa. Sửa: mở bằng cùng khung ngăn kéo như thêm bước; câu đọc lại đúng ngữ pháp; trạng thái lưu chỉ hiện khi đã có gì để lưu.

## C. Đánh số chứng từ

16. "Chứng từ / Danh mục" là hai nút viên thuốc, "25 loại" lơ lửng. Sửa: nút chuyển dạng phân đoạn vuông góc, số loại nằm trong nút.
17. Mọi dòng cột trái cùng một biểu tượng đỏ. Bỏ.
18. Thẻ mẫu số: mã `{YYYY}`, `{#####}` hiện như mã lập trình; "Loại thanh toán bằng Thu tiền" vụng; nhãn "Đang dùng" trên mọi thẻ; mọi thao tác giấu trong "…". Sửa: mẫu hiện bằng ví dụ thật (PT-2026-00001), không kèm cách đọc; điều kiện viết "Khi loại thanh toán là Thu tiền"; nhãn chỉ khi khác thường (Ngừng dùng); thao tác chính (Sửa) hiện ra ngoài.
19. "Nhập số tay: Mặc định (Không cho phép)", "Số tiếp theo vào ngày" có nút xoá: khó hiểu. Sửa: lời thường ("Cho nhập số tay" là công tắc); ô ngày chỉ để xem trước số tiếp theo thì gộp vào ví dụ, bỏ ô.
20. Trang có tiêu đề ngoài, rồi một khung lớn chứa hai cột có viền riêng: khung lồng khung (mục 7). Ở 390 là ba lớp thẻ lồng nhau (trang, loại, mẫu) và nhãn "Chứng từ" hình viên thuốc dưới tên loại.

## D. In ấn

21. Bảng Mẫu in: cột "In cho" bị cắt chữ giữa chừng, lặp lại gần như nguyên tên mẫu ở cột đầu. Sửa: cột đầu là tên mẫu, cột "In cho" chỉ tên loại chứng từ, chữ xuống dòng chứ không cắt.
22. Ngăn chi tiết mẫu: nút phóng to lệch; hai nhãn có chấm; nút "Đặt làm mặc định" mờ cạnh công tắc mờ, giải thích bằng chữ 12px; ba nút viền một hàng; "Tải về" là chữ trơn; nửa dưới trống. Sửa theo khung chung (mục 1), thao tác chính một nút, thao tác phụ gom một hàng thống nhất, trạng thái mặc định là một công tắc có nhãn ngắn, không câu giải thích.
23. Dải lọc Tất cả / Mẫu riêng / Mẫu chuẩn: xem mục 8.
23a. Cả 42 dòng đều có hai nhãn "Mặc định" và "Mẫu chuẩn" có chấm (ở điện thoại cũng vậy, mỗi thẻ hai viên thuốc). Sửa: chỉ ghi nhãn khi khác thường (Mẫu riêng, Không phải mặc định của loại), không chấm.
23b. Hộp "Tải mẫu mới" là hộp thoại giữa màn trong khi xem mẫu là ngăn kéo; mã `{d.letterHeadImage}` hiện cho người dùng. Sửa: dùng cùng khung ngăn kéo (mục 1); bỏ khối giải thích, chỉ giữ link "Xem thẻ dữ liệu".
23c. Ở 390, đầu trang lặp: dải tab "Mẫu in…", rồi tiêu đề "Mẫu in" to, rồi dải Tất cả/Mẫu riêng/Mẫu chuẩn: ba tầng trước khi thấy mẫu đầu tiên.

## E. AI (đang làm lại)

24. Dải tab dính sát khối "Bắt đầu với trợ lý AI", che mất viền trên của khối. Bản làm lại phải có khoảng cách chuẩn dưới dải tab ở mọi trang dùng dải tab chung, không riêng AI.

## Cách kiểm

Mỗi mục có ảnh trước/sau ở bốn bề rộng trong `storage/ui-workflow/soat-nham-nho/sau/`. Tôi tự xem từng ảnh và tự bấm từng luồng trên staging trước khi báo chủ. Mục nào chưa sửa được ghi rõ lý do.
