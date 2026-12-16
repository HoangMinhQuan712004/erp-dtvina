# Ngoại tệ (2026-12-16)

Trạng thái: chủ đã đồng ý phạm vi ("oki, mình thấy đúng rồi"). Chưa viết mã. Phần đã chạy: `.agents/rules/accounting.md`, mục B17 và U-B17; nhập khẩu: [nhap-khau.md](nhap-khau.md).

## Năm việc

1. **Công tắc "Có mua bán bằng ngoại tệ"** ở màn thiết lập ([loai-cong-ty.md](loai-cong-ty.md)), là một mục nhỏ trong `server/features/manifest.ts`. Tắt thì ẩn ô tiền tệ, tỷ giá, danh mục
   Tiền tệ, Tỷ giá, nguồn tỷ giá, đánh giá lại; API nhận chứng từ bằng VND như thường và từ chối tiền khác. Đã có chứng từ, tài khoản hay số dư ngoại tệ thì không cho tắt. Công ty đang có
   dữ liệu ngoại tệ thì bật sẵn, còn lại tắt.
2. **Tỷ giá ngân hàng Việt Nam.** Thêm Vietcombank vào nguồn tỷ giá. Tỷ giá = trung bình cộng giá mua chuyển khoản và giá bán. Máy chủ lấy một lần rồi lưu thành tỷ giá theo ngày; không gọi
   lúc người dùng mở phiếu. Chạy đúng khi có nhiều tiến trình. Không lấy được thì dùng tỷ giá gần nhất và nói rõ ngày của nó. Người dùng luôn sửa được. Giữ các nguồn đang có.
3. **Lập được hoá đơn ngoại tệ với tài khoản công nợ VND**, không phải đi tìm cài đặt. Xem "Chỗ khó".
4. **Công nợ theo nguyên tệ**: trang khách hàng, nhà cung cấp và báo cáo công nợ cho thấy số nguyên tệ theo từng loại tiền và số quy ra VND. Thêm sổ S32-DN, S33-DN và mẫu tương ứng của TT133, từng
   cột theo văn bản gốc.
5. **Ngoại tệ trên đơn mua, phiếu nhận** (`mua-hang-fields/dot-1-don-va-nhan.md` 5.4); báo giá và đơn bán làm cùng Bán hàng. Tắt Kế toán vẫn chạy đủ, kể cả lãi lỗ tỷ giá ghi ngầm.

Mục 1, 2, 3, 5 cùng đợt 1 và 2 của Mua hàng; mục 4 ngay sau, cùng phần công nợ.

## Luật

TT99, TK 413 (`storage/legal-sources/tt99/congbao/59643-1-20251571-157299.txt`):

- 1.2.1 (dòng 2719): tỷ giá giao dịch thực tế là "tỷ giá mua bán chuyển khoản trung bình của ngân hàng thương mại nơi doanh nghiệp thường xuyên có giao dịch", hoặc tỷ giá xấp xỉ không lệch quá
  1% so với tỷ giá đó.
- 1.2.2 (dòng 2741): phải theo dõi trên sổ chi tiết cả số nguyên tệ và giá trị quy đổi, riêng từng loại tiền, từng đối tượng công nợ.
- 1.5.1 (dòng 2855): khi lập báo cáo tài chính "phải đánh giá lại số dư tất cả các khoản mục tiền tệ có gốc ngoại tệ". Tiền gửi theo ngân hàng nơi mở tài khoản.

S32-DN, S33-DN: `59652-1-20251577-157899-2025-tt-btc.txt` dòng 512 và 540. TT133: Điều 52, và sổ ở `tt133/tt133full.txt` dòng 14161, 14188.

## Chỗ khó: nợ ngoại tệ trên tài khoản VND

Bật cài đặt `allowMultiCurrencyInvoicesAgainstSinglePartyAccount` thôi là **chưa đủ**. Dòng sổ của hoá đơn khi đó mang tiền tệ của tài khoản (VND), mà "Lấy dòng" của đánh giá lại
(`server/accounting/revaluation.ts:71`) chỉ đọc tài khoản có tiền tệ khác VND. Khoản nợ USD sẽ bị bỏ sót cuối kỳ, trái 1.5.1; số còn nợ cũng chỉ có VND, trái 1.2.2.

Kết quả phải đạt, dù chọn cách nào:

- Người lập hoá đơn chỉ chọn loại tiền, không phải chọn hay tạo tài khoản.
- Mua 1.000 USD ở tỷ giá 25.000, cuối kỳ 25.400, trả ở 26.000: còn nợ luôn đọc được là 1.000 USD; cuối kỳ đánh giá lại 400.000; trả đủ 1.000 USD thì số dư về đúng 0 ở cả hai loại tiền.
- Một nhà cung cấp có cả nợ VND và nợ USD thì tách được.
- Không thêm tài khoản ngoài hệ thống tài khoản của thông tư mà doanh nghiệp không biết; báo cáo tài chính không đổi.

Hai hướng phải so bằng mã thật: (a) máy dùng tài khoản công nợ chi tiết theo loại tiền, như ERPNext khuyên; (b) sổ cái và sổ công nợ giữ nguyên tệ của từng khoản nợ trên tài khoản VND. Điều
phối chốt sau khi có đặc tả `docs/design/ngoai-te-dac-ta.md`.
