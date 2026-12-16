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

## Quyết định của điều phối (16/12/2026)

Căn cứ [ngoai-te-dac-ta.md](ngoai-te-dac-ta.md). Mục này thắng khi hai tài liệu khác nhau.

1. **Hướng b2**: dòng công nợ trên 131, 331 (và tài khoản loại Phải thu, Phải trả khác) mang loại tiền của khoản nợ; tài khoản không đổi, không thêm tài khoản con. Bỏ cài đặt
   `allowMultiCurrencyInvoicesAgainstSinglePartyAccount` khỏi màn. Mọi chỗ chọn, ghép, cấn chứng từ phải lọc theo loại tiền; ghép khác loại tiền thì máy chủ từ chối bằng mã lỗi riêng, không cộng lẫn.
   Bắt buộc có test một nhà cung cấp vừa nợ VND vừa nợ USD đi qua mọi màn chọn chứng từ.
2. **Trả nợ sau khi đánh giá lại: không đảo bút toán.** Chênh lệch tính từ tỷ giá ghi sổ đã đánh giá lại, vì TT99 1.2.2.a (dòng 2746) định nghĩa tỷ giá ghi sổ là "tỷ giá đã được đánh giá lại cuối
   kỳ trước", TT133 1.3 tính theo giá trị ghi sổ chia số nguyên tệ. Tỷ giá ghi sổ của một khoản nợ = số VND còn lại của khoản đó, gồm phần đánh giá lại của nó, chia số nguyên tệ còn lại. Phần đánh
   giá lại của một đối tượng được chia xuống từng chứng từ còn nợ theo số nguyên tệ và lưu lại. Ví dụ trên: cuối kỳ lỗ 400.000, lúc trả lỗ 600.000, 331 về 0 ngay ở cả USD và VND. Nút "Đảo" giữ cho
   trường hợp lập nhầm; phiếu đã đảo coi như chưa có.
3. **TT99 ghi đánh giá lại thẳng vào 515, 635** (1.5.2, dòng 2864), thay quyết định cũ của B17. TK 413 theo TT99 chỉ dành cho doanh nghiệp nhà nước giai đoạn trước hoạt động. **TT133 qua 413 rồi kết
   chuyển ngay** số thuần vào 515 hoặc 635 trong cùng lần lập, vì "Tài khoản 413 không có số dư" (dòng 3802).
4. **Loại khỏi đánh giá lại**: tiền trả trước cho người bán và người mua trả trước (người dùng thêm lại được khi chắc chắn phải hoàn), nợ phải thu đã lập dự phòng (phần đã lập).
5. **Tài khoản ngân hàng ngoại tệ theo cùng cách với mục 1**: loại tiền là của **tài khoản ngân hàng** công ty khai, dòng sổ 112 mang loại tiền đó cùng `bankAccount`. TT99 ghi 112, TT133 ghi 1122. Không tạo tài khoản con. Nhờ vậy trả bằng USD được cả khi tắt Kế toán: người dùng chọn tài khoản ngân hàng, không chọn số hiệu. Làm ngay trong đợt này, vì hàng nhập khẩu thường trả bằng
   USD. Mua USD bằng VND là phiếu chuyển tiền giữa hai tài khoản ngân hàng, dùng tỷ giá ngân hàng bán.
6. **Vietcombank**: hôm nay đọc tệp XML ngân hàng công bố; đường JSON chỉ dùng bù ngày bị lỡ. Giữ số lấy đầu tiên trong ngày từ 08:30, không ghi đè số người dùng nhập.
7. **Phiếu chênh lệch tỷ giá do máy ghi** không phụ thuộc quyền lập phiếu kế toán của người duyệt và chạy khi tắt Kế toán. Viết test tái hiện lỗi trước rồi mới sửa.

Chia việc: lõi (1, 2, 3, 4, 5, 7) làm trước phần hoá đơn và trả tiền của đợt 2 Mua hàng vì cùng sửa các tệp đó; công tắc và tỷ giá ngân hàng làm song song với đợt 1; sổ S32, S33 sau đợt 2.
