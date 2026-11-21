# Thiết kế đánh số chứng từ và mã danh mục

Trạng thái: phần server và trang quản trị đã làm (2026-11-21, giai đoạn 7, xem [build-decisions.md](build-decisions.md),
mục "Giai đoạn 7: giao diện Đánh số"; thiết kế trang ở `storage/ui-workflow/numbering-ui/design.md`). Các quyết định chốt ngày 2026-11-20.

Module riêng nằm ở **Cài đặt hệ thống → Đánh số chứng từ**, tương tự Naming Series của ERPNext. Mọi loại chứng từ và danh mục
có số hay mã tự động đều dùng module này.

## Mẫu số

```text
Đánh số chứng từ › Chứng từ A
Mẫu                Áp dụng khi          Đặt lại về 1   Số tiếp theo    Đang dùng
A-{YYYY}-{####}    (mặc định)           Theo năm       A-2026-0042     ✓
AX-{YY}{MM}-{###}  Trường K = X         Theo tháng     AX-2611-007     ✓
```

### Mã thay thế

| Mã               | Ý nghĩa                                                          |
| ---------------- | ---------------------------------------------------------------- |
| `{YYYY}`, `{YY}` | năm của ngày chứng từ, 4 hoặc 2 chữ số                           |
| `{MM}`, `{DD}`   | tháng, ngày của ngày chứng từ                                    |
| `{###…}`         | số chạy; số dấu `#` là số chữ số, thiếu thì thêm số 0 ở đầu      |
| `{DV}`           | mã đơn vị ghi trên chứng từ ([organization.md](organization.md)) |
| chữ cố định      | tuỳ ý, ví dụ `A-`                                                |

- Danh sách mã thay thế là danh sách đăng ký mở. Sau này có chi nhánh thì thêm `{CN}` mà không phải sửa module.
- Mỗi mẫu phải có đúng một số chạy.

### Cấu hình mỗi mẫu

- **Áp dụng khi:** điều kiện trên trường của chứng từ. Một loại chứng từ có thể có nhiều mẫu. Hệ thống xét từ trên
  xuống, lấy mẫu đầu tiên thoả điều kiện; quản trị kéo để đổi thứ tự. Luôn có một mẫu mặc định không điều kiện, nằm
  cuối. Cách chọn giống cách chọn luồng duyệt trong [approval.md](approval.md#chọn-luồng-theo-điều-kiện).
- **Đặt lại về 1:** không bao giờ, theo năm, theo tháng hoặc theo ngày.
- **Đang dùng / ngừng dùng.** Mẫu đã cấp số rồi thì không xoá được, chỉ ngừng dùng.
- **Xem trước:** khi sửa mẫu, số tiếp theo hiện ngay.

### Bộ đếm

- Mỗi mẫu có bộ đếm riêng cho từng kỳ: năm, tháng hoặc ngày, tuỳ cách đặt lại.
- Mẫu có `{DV}` thì mỗi đơn vị có bộ đếm riêng.
- Hai mẫu khác nhau không được sinh ra cùng một số. Khi lưu mẫu, hệ thống kiểm tra phần chữ cố định để tránh trùng.

## Cấp số

- Số được cấp **ngay lúc lưu chứng từ lần đầu**, kể cả khi còn Nháp.
  - Xoá một bản nháp thì để lại khoảng trống trong dãy số. Với chứng từ nội bộ, điều này chấp nhận được.
  - Hoá đơn GTGT bắt buộc số liên tục và do nhà cung cấp hoá đơn điện tử cấp số, nên không dùng module này.
- **Không bao giờ trùng số:** bộ đếm tăng trong cùng giao dịch với việc lưu chứng từ, và số chứng từ có ràng buộc
  không trùng trong database.
- Tạo tay, nhập Excel ([permissions.md](permissions.md#6-nhập-excel)) và nhân bản đều cấp số theo cùng một đường.
- **Số đã cấp không đổi**, kể cả khi sau đó quản trị sửa mẫu hoặc sửa ngày chứng từ.
- **Danh mục:** mã tự động, ví dụ `X{#####}` cho ra `X00001`, được cấp khi tạo mà người dùng để trống ô mã.

## Quản trị chỉnh bộ đếm

- Quản trị đặt được **số tiếp theo** cho một mẫu trong một kỳ, ví dụ bắt đầu từ 1000 khi chuyển từ hệ thống cũ sang.
- Không cho đặt thấp hơn hoặc bằng số lớn nhất đã dùng trong kỳ đó, để không sinh trùng.
- Mọi thay đổi về mẫu và bộ đếm được ghi vào kho nhật ký chung ([audit.md](audit.md)): ai đổi, lúc nào, giá trị cũ →
  mới. Lịch sử đánh số là cách xem lọc theo module này.

## Nhập số tay

- Mặc định tắt. Quản trị bật được riêng cho từng loại chứng từ hoặc danh mục, ví dụ khi đưa chứng từ cũ từ hệ thống khác
  vào.
- Khi bật: số nhập tay phải không trùng; để trống thì hệ thống tự cấp.
- Số nhập tay không làm thay đổi bộ đếm.
- Khi hệ thống tự cấp mà gặp số đã có (do nhập tay trước đó), nó bỏ qua số đó và cấp số kế tiếp.

## Quyền

- Hai quyền quản trị "Đánh số chứng từ: xem" và "Đánh số chứng từ: sửa", tích trong trang Vai trò
  ([permissions.md](permissions.md#3-quyền-quản-trị)).
- Đặt số tiếp theo và bật nhập số tay thuộc quyền sửa.

## Dữ liệu (phác thảo)

- `numberingSeries`: loại chứng từ hoặc danh mục, mẫu, điều kiện, thứ tự, cách đặt lại, đang dùng.
- `numberingCounters`: mẫu, khoá kỳ (ví dụ `2026`, `2026-11`), mã đơn vị nếu có, số cuối cùng đã cấp. Không trùng bộ
  (mẫu, khoá kỳ, mã đơn vị).
- Trên mỗi chứng từ: số chứng từ (không trùng trong loại) và mẫu đã dùng.
