# Luật về hồi tố khi đổi cách tính giá xuất kho (đối chiếu VAS 29)

Ngày 18/12/2026. Chỉ là tài liệu, chưa đụng code. Trả lời câu 3 của `k7-chat-luong-chot-ky-tai-san.md` và kiểm lại quyết định Q12 của `k1-phuong-phap.md` mục 8.

Nhãn dùng như các đặc tả K: **Luật** (nguyên văn, kèm vị trí), **Suy ra** (rút từ chữ của luật, luật không viết thẳng), **LUẬT KHÔNG NÓI**.

## 0. Kết luận

**(a) Đổi phương pháp tính giá** (nhập trước xuất trước sang bình quân, và ngược lại): luật gọi tên đây là thay đổi chính sách kế toán. Nếu doanh nghiệp tự nguyện đổi thì **bắt buộc hồi tố**: tính lại ảnh hưởng của từng năm trước, chỉnh số dư đầu năm (tồn kho, thuế TNDN phải nộp, TK 4211) và trình bày lại số liệu so sánh. Thông tư 20/2006 còn có ví dụ số đúng cho trường hợp này. Q12 "không hồi tố" **sai** cho đổi tự nguyện. Q12 đúng ở ba chỗ: (1) thời điểm "từ đầu niên độ" (không trái chữ nào, ví dụ của Thông tư 20 cũng đổi vào đầu năm); (2) đổi do luật mới bắt buộc mà văn bản đó không đòi hồi tố; (3) phần nào không xác định được ảnh hưởng thì được miễn hồi tố cho phần đó (VAS 29 đoạn 12 đến 14), nhưng vẫn phải hồi tố từ kỳ sớm nhất mà tính được.

**(b) Đổi kỳ tính bình quân** (tháng sang quý): luật **không nói riêng**. VAS 29 đoạn 18 có hai câu kéo về hai phía: "Thay đổi cách thức xác định thông tin là thay đổi về chính sách kế toán và không phải là thay đổi ước tính kế toán" và "Khi khó xác định một thay đổi là thay đổi chính sách kế toán hay thay đổi ước tính kế toán thì thay đổi này được coi là thay đổi ước tính kế toán". Đề xuất: **coi là đổi chính sách, hồi tố** như (a), vì chữ của câu đầu khớp (giá xuất tính bằng công thức khác trên cùng dữ kiện) và vì chọn hồi tố là hướng an toàn trước kiểm toán. Câu thứ hai là lối thoát hợp pháp để coi là ước tính (khi đó phi hồi tố, ghi vào kỳ hiện tại), nhưng chọn lối đó là một xét đoán của kế toán trưởng, app không nên tự quyết. Dù theo hướng nào, **bắt buộc thuyết minh**.

Việc cần chủ dự án quyết: ở (a) sửa phần đổi phương pháp đã làm theo Q12 (điều phối đã ghi: "nếu luật bắt buộc hồi tố thì sửa cả phần đổi phương pháp đã làm"); ở (b) chọn hướng (đề xuất: chính sách, hồi tố) hay khoá "chỉ đổi từ đầu niên độ, kỳ cũ giữ nguyên" kèm lời nhắc kế toán.

## 1. Nguồn đã lưu

Đã lưu vào `storage/legal-sources/vas29/` (README cùng thư mục cha đã cập nhật):

- `caselaw-228010.txt` (và `.html`): Quyết định 12/2005/QĐ-BTC ngày 15/02/2005, chuẩn mực kế toán số 29 ở dòng 775 đến 897. Viết tắt **VAS29**, trích theo số đoạn và dòng.
- `caselaw-271184.txt` (và `.html`): Thông tư 20/2006/TT-BTC ngày 20/03/2006, mục V (dòng 1666 đến 2069) hướng dẫn chuẩn mực 29. Viết tắt **TT20**. Cả hai đều ghi "Đang có hiệu lực" trên caselaw.vn.

Giới hạn: mỗi văn bản chỉ có một bản (caselaw.vn); chưa có bản của Bộ Tài chính hay Công báo (bản PDF thử trên hkd.misa.vn thực ra là trang HTML nên đã bỏ; thuvienphapluat.vn đòi đăng nhập). Câu then chốt về đổi tự nguyện đã có đối chiếu độc lập: TT99 Điều 30 khoản 1 điểm c nhắc lại đúng chữ của đính chính trong TT20 (xem 3.1).

Các văn bản đã có sẵn: TT99 trong `storage/legal-sources/tt99/congbao/` (viết tắt **TT99**), TT133 trong `storage/legal-sources/tt133/` (**TT133**), chuẩn mực 02 trong `storage/legal-sources/vas02/caselaw-236203.txt` (**VAS02**), Luật Kế toán trong `storage/legal-sources/luat-ke-toan-2015/caselaw-115612.txt` (**LKT**).

## 2. Thế nào là thay đổi chính sách kế toán

**Luật** (VAS29 đoạn 04, `caselaw-228010.txt` dòng 782): "Chính sách kế toán: Là các nguyên tắc, cơ sở và phương pháp kế toán cụ thể được doanh nghiệp áp dụng trong việc lập và trình bày báo cáo tài chính."

**Luật** (TT20 mục V.1.1.1 điểm (1), `caselaw-271184.txt` dòng 1672): "Thay đổi chính sách kế toán là việc thay đổi các nguyên tắc, cơ sở và phương pháp kế toán cụ thể mà doanh nghiệp đã áp dụng trong việc lập và trình bày báo cáo tài chính, như: Thay đổi phương pháp tính giá hàng tồn kho; thay đổi phương pháp hạch toán chênh lệch tỷ giá hối đoái; thay đổi phương pháp kế toán chi phí đi vay,..."

**Luật** (VAS29 đoạn 06, dòng 805): "Doanh nghiệp chỉ được thay đổi chính sách kế toán khi : (a) Có sự thay đổi theo quy định của pháp luật hoặc của chuẩn mực kế toán và chế độ kế toán; hoặc (b) Sự thay đổi sẽ dẫn đến báo cáo tài chính cung cấp thông tin tin cậy và thích hợp hơn về ảnh hưởng của các giao dịch và sự kiện đối với tình hình tài chính, kết quả hoạt động kinh doanh và lưu chuyển tiền tệ của doanh nghiệp." (TT20 V.1.1.1 điểm (2), dòng 1674 đến 1676, lặp lại.)

**Suy ra**: đổi cách tính giá xuất kho tự nguyện chỉ hợp lệ khi doanh nghiệp chứng minh được mục (b): báo cáo cho thông tin tin cậy và thích hợp hơn. App nên bắt nhập lý do khi đổi (khớp mục 5 dưới).

**Không phải thay đổi chính sách** (VAS29 đoạn 08, dòng 809 đến 811): "(a) Việc áp dụng một chính sách kế toán cho các giao dịch, sự kiện có sự khác biệt về cơ bản so với các giao dịch, sự kiện đó đã xảy ra trước đây; (b) Việc áp dụng các chính sách kế toán mới cho các giao dịch, sự kiện chưa phát sinh trước đó hoặc không trọng yếu." (TT20 dòng 1677 đến 1679 lặp lại và thêm: "Thay đổi phương pháp khấu hao TSCĐ. Thay đổi này được coi là thay đổi ước tính kế toán.")

**Suy ra**: công ty mới lập, chưa có giao dịch kho nào, chọn phương pháp lần đầu thì không phải "thay đổi" (không có kỳ trước nào để hồi tố). Luật không nói riêng trường hợp này; đây là hệ quả của "chưa phát sinh trước đó" ở đoạn 08(b).

**Đổi phương pháp khấu hao TSCĐ** là ước tính (TT20 dòng 1679), không dùng làm tiền lệ cho đổi giá kho: TT20 gọi tên "phương pháp tính giá hàng tồn kho" là chính sách.

## 3. Hồi tố: khi nào bắt buộc, khi nào được miễn

### 3.1 Đổi tự nguyện thì phải hồi tố

**Luật** (VAS29 đoạn 10(b), dòng 814 đến 816, bản gốc): "(b) Khi doanh nghiệp thay đổi chính sách kế toán do áp dụng lần đầu các quy định của pháp luật hoặc chuẩn mực kế toán, chế độ kế toán nhưng không có các hướng dẫn chuyển đổi cụ thể cho sự thay đổi đó, hoặc tự nguyện thay đổi chính sách kế toán thì phải áp dụng hồi tố chính sách kế toán mới."

**Luật** (TT20 mục V, `caselaw-271184.txt` dòng 1667, đính chính đoạn 10b): câu trên "được thay bằng câu 'mà không có quy định về hồi tố thì được áp dụng phi hồi tố chính sách kế toán mới. Trường hợp doanh nghiệp tự nguyện thay đổi chính sách kế toán thì phải áp dụng hồi tố chính sách kế toán mới'".

**Luật** (TT20 V.1.1.2, dòng 1682 đến 1684): "Trường hợp doanh nghiệp phải thực hiện việc thay đổi chính sách kế toán do áp dụng lần đầu các quy định của pháp luật hoặc chuẩn mực kế toán, chế độ kế toán mà không có quy định về hồi tố thì được áp dụng phi hồi tố chính sách kế toán đó." và "Trường hợp doanh nghiệp tự nguyện thay đổi chính sách kế toán thì phải áp dụng hồi tố đối với thay đổi chính sách kế toán đó."

**Luật** (TT99 Điều 30 khoản 1, `tt99/congbao/59631-1-20251563-156499.txt` dòng 1062 đến 1084):
- điểm a: khi doanh nghiệp phải đổi do áp dụng lần đầu luật hoặc chuẩn mực mà "đã có các hướng dẫn chuyển đổi cụ thể (áp dụng phương pháp điều chỉnh hồi tố, hồi tố đơn giản hoặc phi hồi tố) thì phải thực hiện theo hướng dẫn đó";
- điểm b: "mà không có quy định phải điều chỉnh hồi tố, hồi tố đơn giản thì được áp dụng phương pháp điều chỉnh phi hồi tố chính sách kế toán đó";
- điểm c (dòng 1083 đến 1084): "Trường hợp doanh nghiệp tự nguyện thay đổi chính sách kế toán thì phải áp dụng hồi tố đối với thay đổi chính sách kế toán đó."

**Luật** (TT99 Điều 30 khoản 1 điểm a, gạch đầu dòng 3, dòng 1073 đến 1078): "Phương pháp điều chỉnh hồi tố đơn giản là phương pháp không trình bày lại số liệu so sánh từ kỳ đầu tiên bị ảnh hưởng mà tính toán ảnh hưởng lũy kế tại ngày đầu tiên của kỳ kế toán lần đầu áp dụng chính sách kế toán mới và điều chỉnh các khoản mục về tài sản, công nợ tương ứng vào lợi nhuận sau thuế chưa phân phối hoặc các khoản mục khác trong vốn chủ sở hữu tại ngày đầu tiên của kỳ kế toán áp dụng chính sách kế toán mới."

**Suy ra**: "hồi tố đơn giản" chỉ được nhắc ở điểm a (đã có hướng dẫn chuyển đổi cụ thể của luật). Điểm c nói "hồi tố" trơn, mà VAS29 định nghĩa "Áp dụng hồi tố" ở dòng 789. Nên đổi tự nguyện phải hồi tố đủ (trình bày lại số liệu so sánh), không dùng hồi tố đơn giản. Luật không viết thẳng cấm hồi tố đơn giản cho đổi tự nguyện; đây là cách đọc chữ của điều 30.

**Luật** (VAS29 đoạn 04, định nghĩa, dòng 789): "Áp dụng hồi tố: Là việc áp dụng một chính sách kế toán mới đối với các giao dịch, sự kiện phát sinh trước ngày phải thực hiện các chính sách kế toán đó."

**Lưu ý lịch sử**: TT20 dòng 1668 có câu "Trong vòng 3 năm (từ 2006- 2008) các trường hợp doanh nghiệp tự nguyện thay đổi chính sách kế toán thì chỉ giới hạn hồi tố cho 5 năm gần nhất. Từ năm 2009 sẽ phải áp dụng hồi tố ...". Theo chính chữ của câu, mức "5 năm gần nhất" chỉ cho 2006 đến 2008; **không còn áp dụng**.

### 3.2 Miễn hồi tố: không thể xác định được ảnh hưởng

**Luật** (VAS29 đoạn 12, dòng 820): "Theo quy định tại đoạn 10(a) và 10(b), những thay đổi chính sách kế toán phải được áp dụng hồi tố, trừ khi không thể xác định được ảnh hưởng cụ thể của từng kỳ hoặc ảnh hưởng lũy kế của sự thay đổi."

**Luật** (đoạn 13, dòng 821): "Nếu tại thời điểm đầu kỳ hiện tại không thể xác định được ảnh hưởng lũy kế của việc áp dụng chính sách kế toán mới cho tất cả các kỳ trước đó, doanh nghiệp phải điều chỉnh hồi tố các thông tin so sánh theo chính sách kế toán mới cho kỳ sớm nhất mà doanh nghiệp có thể thực hiện được."

**Luật** (đoạn 14, dòng 822): "Khi không thể áp dụng hồi tố một chính sách kế toán mới do không thể xác định được ảnh hưởng lũy kế của việc áp dụng chính sách kế toán đó cho tất cả các kỳ trước đó, thì theo quy định tại đoạn 13, doanh nghiệp phải áp dụng hồi tố chính sách mới kể từ kỳ sớm nhất mà doanh nghiệp có thể thực hiện áp dụng hồi tố. Việc thay đổi chính sách kế toán vẫn được thực hiện ngay cả khi không thể áp dụng hồi tố cho các kỳ trước. Những hướng dẫn khi không thể áp dụng chính sách kế toán mới đối với một hoặc nhiều kỳ trước được quy định từ đoạn 30 đến 33."

**Luật** (đoạn 04, "Tính không hiện thực", dòng 791 đến 796): "Một yêu cầu được coi là không hiện thực khi doanh nghiệp không thể áp dụng được yêu cầu đó sau rất nhiều nỗ lực, cố gắng. Việc áp dụng hồi tố đối với các thay đổi trong chính sách kế toán ... là không hiện thực nếu: (a) Ảnh hưởng của việc áp dụng hồi tố và điều chỉnh hồi tố là không thể xác định được; (b) Việc áp dụng hồi tố và điều chỉnh hồi tố đòi hỏi phải đặt giả thiết về ý định của Ban Giám đốc trong thời kỳ đó; (c) Việc áp dụng hồi tố và điều chỉnh hồi tố đòi hỏi một ước tính đáng kể và không phân biệt được các thông tin sau đây với các thông tin khác: - Cung cấp bằng chứng của hoàn cảnh tại ngày mà các khoản mục này được ghi nhận, được xác định giá trị và được trình bày; và - Sẵn có tại thời điểm báo cáo tài chính của kỳ trước được phép công bố."

**Luật** (đoạn 30, dòng 851): "Trong một số trường hợp, không thể điều chỉnh thông tin cho một hay nhiều kỳ trong quá khứ để có số liệu so sánh với kỳ hiện tại. Ví dụ không thể thu thập dữ liệu của các kỳ trong quá khứ để có thể áp dụng hồi tố ... hoặc không thể tạo dựng lại được các thông tin này." (đoạn 32 và 33, dòng 853 đến 860, thêm: không dùng nhận thức có được ở các kỳ sau.)

Như vậy, khi miễn: **không** phải là "đổi từ đầu niên độ, bỏ qua quá khứ". Luật bắt hồi tố **từ kỳ sớm nhất mà tính được**, đổi chính sách vẫn có hiệu lực, và phải thuyết minh lý do và từ khi nào áp dụng (VAS29 đoạn 34(h) và 35(e), mục 4 dưới).

**Suy ra cho app**: app giữ sổ kho (`stockLedgerEntries`) từ lúc nhập tồn đầu kỳ. Với dữ liệu đã nằm trong sổ, ảnh hưởng tính được (chạy lại giá xuất theo phương pháp mới trên dòng cũ). Phần dữ liệu nhập từ hệ thống cũ chỉ có số dư đầu kỳ, không có lô, không có thứ tự nhập thì không dựng lại được theo nhập trước xuất trước hay đích danh: đó là chỗ miễn theo đoạn 12 đến 14, kỳ sớm nhất tính được là ngày có đủ dòng sổ. Luật không có con số ngưỡng nào ("rất nhiều nỗ lực" không đo được).

### 3.3 Trường hợp luật ép đổi (không phải tự nguyện)

**Luật** (TT99 Điều 30 khoản 1 a và b, ở 3.1): theo hướng dẫn chuyển đổi cụ thể của văn bản đó; không có hướng dẫn thì được phi hồi tố. Trong TT99 và TT133, danh sách phương pháp giá xuất không gồm nhập sau xuất trước (LIFO) (ghi ở k1); công ty đang dùng LIFO phải đổi, thuộc điểm a hoặc b. **LUẬT KHÔNG NÓI** TT99 hay TT133 có hướng dẫn chuyển đổi riêng cho LIFO không; phần chuyển tiếp TT99 khoản 2 đến 4 chỉ nêu trái phiếu, chênh lệch tỷ giá và sửa chữa lớn. Khi đó áp điểm b: được phi hồi tố.

TT99 Điều 30 khoản 3 (dòng 1130 đến 1137): doanh nghiệp vừa và nhỏ chuyển từ chế độ này sang TT99 "phải trình bày lại số liệu, thông tin so sánh tương tự như khi thay đổi chính sách kế toán đồng thời giải trình lý do và ảnh hưởng của sự thay đổi đó trong phần thuyết minh Báo cáo tài chính". **Luật** (khoản 3 cũng nói): "các đơn vị phải thực hiện nhất quán tối thiểu trong một kỳ kế toán năm".

## 4. Có cần thuyết minh không: có

**Luật** (VAS29 đoạn 35, dòng 877 đến 884, đổi tự nguyện): phải trình bày "(a) Bản chất của sự thay đổi chính sách kế toán; (b) Lý do của việc áp dụng chính sách kế toán mới đem lại thông tin đáng tin cậy và phù hợp hơn; (c) Các khoản được điều chỉnh vào kỳ hiện tại và mỗi kỳ trước như: - Từng khoản mục trên báo cáo tài chính bị ảnh hưởng ...; (d) Khoản điều chỉnh liên quan đến các kỳ sớm nhất; (e) Nếu việc áp dụng hồi tố ... là không thể thực hiện được đối với một kỳ nào đó trong qúa khứ, hoặc kỳ trước kỳ trình bày, thì phải trình bày lí do và mô tả chính sách kế toán đó được áp dụng như thế nào và bắt đầu từ khi nào. Báo cáo tài chính của các kỳ tiếp theo không phải trình bày lại các thông tin này."

**Luật** (TT20 V.1.3, dòng 1730 đến 1744): liệt kê tương tự trong "Bản thuyết minh báo cáo tài chính" và cuối "Báo cáo tài chính của các năm tiếp theo không phải trình bày lại các thông tin này."

**Luật** (LKT Điều 6 khoản 2, `luat-ke-toan-2015/caselaw-115612.txt` dòng 293): "Các quy định và phương pháp kế toán đã chọn phải được áp dụng nhất quán trong kỳ kế toán năm; trường hợp thay đổi các quy định và phương pháp kế toán đã chọn thì đơn vị kế toán phải giải trình trong báo cáo tài chính".

**Luật** (VAS02 đoạn 27(a), `vas02/caselaw-236203.txt` dòng 194): báo cáo tài chính phải trình bày "Các chính sách kế toán áp dụng trong việc đánh giá hàng tồn kho, gồm cả phương pháp tính giá trị hàng tồn kho". TT133 mẫu thuyết minh (`tt133/15581.txt` dòng 2224 đến 2227, Điều 81 mục 2.5.4.4 (5)): "Phương pháp tính giá trị hàng tồn kho: Nêu rõ áp dụng phương pháp nào". TT99 có mục tương ứng (`tt99/congbao/59658-1-20251581-158299-2025-tt-btc.txt` dòng 1306).

**Luật** (TT99 thuyết minh, `59658-...txt` dòng 1537 đến 1541, mục 4.6; TT133 `15581.txt` dòng 2301 đến 2306, Điều 81 mục 2.5.5): nếu có hồi tố do đổi chính sách "thì phải điều chỉnh số liệu so sánh (số liệu ở cột 'Đầu năm' [TT133: 'Số đầu năm']) để đảm bảo nguyên tắc có thể so sánh được và phải giải trình rõ điều này trong thuyết minh báo cáo tài chính."

Ngoài ra TT20 V.1.2.1 điểm (3), dòng 1691: trên sổ tổng hợp và sổ chi tiết "ngoài việc diễn giải nội dung của nghiệp vụ kinh tế doanh nghiệp còn phải ghi rõ lý do của việc điều chỉnh là do áp dụng hồi tố do thay đổi chính sách kế toán".

## 5. VAS 02, TT99, TT133 về nhất quán phương pháp

- **VAS02**: không có đoạn nào bắt áp dụng nhất quán phương pháp tính giá xuất. Đoạn 13 đến 17 (dòng 172 đến 176) chỉ liệt kê phương pháp (trong đó có bình quân "tính theo thời kỳ hoặc vào mỗi khi nhập một lô hàng về, phụ thuộc vào tình hình của doanh nghiệp", đoạn 15). Chữ "nhất quán" trong VAS02 chỉ ở đoạn 09 (phân bổ chi phí chế biến, dòng 158). Đoạn 27(a) đòi thuyết minh chính sách và phương pháp. **Luật không nói** gì thêm trong VAS02 về đổi phương pháp; phải dựa VAS29.
- **TT99**: nhóm tài khoản hàng tồn kho, mục "NGUYÊN TẮC KẾ TOÁN HÀNG TỒN KHO" khoản 9, đoạn cuối (`59634-1-20251565-156699.txt` dòng 3244 đến 3248): "phải được áp dụng nhất quán giữa các kỳ kế toán, trừ khi có sự thay đổi chính sách kế toán"; khoản 13 (dòng 3268 đến 3272) nói tương tự. Cách gọi: chính TT99 gọi việc đổi là "thay đổi chính sách kế toán", rồi Điều 30 khoản 1 c đòi hồi tố.
- **TT133**: Điều 22 khoản 12 (`tt133/tt133full.txt` dòng 905 đến 910): chọn phương pháp "phải được thực hiện nhất quán trong niên độ kế toán". Điều 24 khoản 1 điểm c (dòng 1052 đến 1056): "Doanh nghiệp lựa chọn phương pháp tính giá nào thì phải đảm bảo tính nhất quán trong cả niên độ kế toán." Danh sách phương pháp ở đó (dòng 1052 đến 1054): đích danh; "bình quân gia quyền sau mỗi lần nhập hoặc cuối kỳ"; nhập trước xuất trước. **LUẬT KHÔNG NÓI** trong TT133 (đã tìm "chính sách kế toán" trong file) quy định riêng về hồi tố; chỉ có Điều 92 "Điều khoản hồi tố" (`15581.txt` dòng 2844) nói về bất động sản đầu tư, không liên quan. Quy định hồi tố cho doanh nghiệp theo TT133 vì vậy lấy từ VAS29 và TT20, cộng chỉ dẫn về TK 4211 ở 6 dưới. TT133 Điều 93 khoản 1 (`15581.txt` dòng 2854) nói TT133 "thay thế các nội dung áp dụng đối với doanh nghiệp nhỏ và vừa tại Quyết định số 48/2006/QĐ-BTC", không bãi bỏ TT20, và TT99 Điều 31 khoản 1 chỉ kể TT200, TT75, TT53 và TT195 là bị thay thế, không có TT20. **Suy ra**: VAS29 và TT20 vẫn là văn bản gốc cho cả hai chế độ. Đây là suy ra từ chỗ hai điều "thi hành" không nhắc TT20; chưa tìm văn bản nào nói thẳng TT20 còn hiệu lực; caselaw.vn ghi "Đang có hiệu lực".

## 6. Cách làm số khi phải hồi tố (nguyên văn chỉ dẫn)

### 6.1 Nguyên tắc (TT20 V.1.2.1 (1), dòng 1686 đến 1689)

"... doanh nghiệp phải xác định ảnh hưởng của sự thay đổi này đến báo cáo tài chính của từng năm, kể từ ngày phát sinh giao dịch lần đầu tiên. Sau khi xác định được ảnh hưởng của thay đổi chính sách kế toán cho từng năm, ảnh hưởng luỹ kế của các năm trước cho đến năm hiện tại, căn cứ vào số liệu xác định được doanh nghiệp phải điều chỉnh lại số dư đầu năm của các Tài khoản bị ảnh hưởng thuộc vốn chủ sở hữu và các tài khoản có liên quan thuộc nợ phải trả hoặc tài sản năm hiện tại, điều chỉnh lại số liệu so sánh của báo cáo tài chính của từng năm trước bị ảnh hưởng và trình bày lại số liệu so sánh sau khi đã điều chỉnh của từng năm trước vào Bản thuyết minh báo cáo tài chính của năm hiện tại."

Hai trường hợp (cùng điểm):
- ảnh hưởng đến kết quả kinh doanh các năm trước: "điều chỉnh vào các khoản mục thuộc cột thông tin so sánh (Cột 'Năm trước') của 'Báo cáo kết quả hoạt động kinh doanh' của các năm bị ảnh hưởng; Đồng thời xác định ảnh hưởng lũy kế của sự thay đổi và điều chỉnh vào số dư đầu năm Tài khoản 421 - 'Lợi nhuận chưa phân phối' trên sổ kế toán và Bảng cân đối kế toán của năm hiện tại";
- ảnh hưởng đến tài sản, nợ phải trả: điều chỉnh vào cột "Số đầu năm" của Bảng cân đối kế toán các năm bị ảnh hưởng, "đồng thời ... điều chỉnh vào số dư đầu năm của các Tài khoản tài sản, nợ phải trả hoặc vốn chủ sở hữu tương ứng của năm hiện tại".

**Luật** (điểm (2), dòng 1690): "Doanh nghiệp không được điều chỉnh vào cột 'Năm nay' trên 'Báo cáo kết quả hoạt động kinh doanh' của năm hiện tại khi điều chỉnh ảnh hưởng do thay đổi chính sách kế toán trong các năm trước mà chỉ được thực hiện bằng cách trình bày lại số liệu trên cột thông tin so sánh (Cột 'Năm trước') của 'Báo cáo kết quả hoạt động kinh doanh' của năm hiện tại."

**Suy ra**: không được ghi phần chênh vào giá vốn của năm hiện tại.

### 6.2 Bút toán số dư đầu năm (TT20 V.1.2.2, dòng 1696 đến 1727)

Số dư đầu năm các tài khoản được điều chỉnh "bằng cách ghi một dòng trên Sổ kế toán tổng hợp, Sổ kế toán chi tiết với nội dung: Điều chỉnh số dư do áp dụng hồi tố thay đổi chính sách kế toán '...' từ ... đến ..." (dòng 1698). Với phần ảnh hưởng doanh thu hoặc chi phí (b2, dòng 1718 đến 1727): điều chỉnh vào "số dư đầu năm TK 421 - 'Lợi nhuận chưa phân phối' (TK 4211 - Lợi nhuận chưa phân phối năm trước) của năm hiện tại", gồm:
- khi ảnh hưởng lũy kế làm tăng chi phí hoặc giảm thu nhập: "Giảm số dư Có đầu năm TK 421 ... (TK 4211 ... Nếu TK 4211 có số dư bên Có), hoặc Tăng số dư Nợ đầu năm TK 421 (Nếu TK 4211 có số dư bên Nợ)" kèm "Tăng hoặc giảm số dư Nợ đầu năm TK có liên quan" hoặc "Tăng hoặc giảm số dư Có đầu năm TK có liên quan";
- chiều ngược lại cho ảnh hưởng làm giảm chi phí (chữ trong mục b2 (1)).

Tài khoản **4211** là tài khoản chỉ định cho điều chỉnh này, ở cả hai chế độ:
- **TT99** (`tt99/congbao/59646-1-20251573-157499.txt` dòng 121 đến 128, mục "1. Nguyên tắc kế toán" của Tài khoản 421, điểm d; dòng 168 đến 175, mục 2): "Khi áp dụng hồi tố do thay đổi chính sách kế toán và điều chỉnh hồi tố các sai sót trọng yếu của các năm trước nhưng năm nay mới phát hiện dẫn đến phải điều chỉnh số dư đầu năm phần lợi nhuận sau thuế chưa phân phối thì doanh nghiệp phải điều chỉnh tăng hoặc giảm số dư đầu năm của TK 4211 - Lợi nhuận sau thuế chưa phân phối năm trước trên sổ kế toán và điều chỉnh tăng hoặc giảm chỉ tiêu 'Lợi nhuận sau thuế chưa phân phối' trên Báo cáo tình hình tài chính theo quy định tại Chuẩn mực kế toán Việt Nam số 29 ... và Chuẩn mực kế toán Việt Nam số 17 - Thuế thu nhập doanh nghiệp." Tên tài khoản 4211 ở dòng 178 đến 179: "Lợi nhuận sau thuế chưa phân phối lũy kế đến cuối năm trước".
- **TT133** (`tt133/15579.txt` dòng 2214 đến 2219, Điều 55 khoản 1 điểm d; dòng 2264 đến 2267, khoản 2): cùng nội dung, "TK 4211 'Lợi nhuận sau thuế chưa phân phối năm trước'" và chỉ tiêu "Lợi nhuận sau thuế chưa phân phối" trên Báo cáo tình hình tài chính.

**Luật** (VAS29 đoạn 03, dòng 780): thuế của việc điều chỉnh hồi tố "được kế toán và trình bày phù hợp với Chuẩn mực kế toán số 17". TT20 làm đúng như vậy trong ví dụ dưới.

### 6.3 Ví dụ số của TT20, đúng việc đổi giá kho (dòng 1744 đến 1860)

**Luật** (dòng 1745 đến 1746): "Đầu năm 2004, công ty BASA đã áp dụng phương pháp tính giá xuất của hàng tồn kho (Tài khoản 156- Hàng hóa) cho mặt hàng A theo phương pháp nhập trước, xuất trước. Đầu năm 2005 Công ty A thay đổi chính sách kế toán và áp dụng phương pháp tính giá xuất kho cho mặt hàng A theo phương pháp bình quân gia quyền. Như vậy Công ty BASA phải áp dụng hồi tố đối với hàng hóa A đã xuất kho trong năm 2004 theo phương pháp bình quân gia quyền." Giả sử giá vốn 2004 tăng 14.000.000 đồng, thuế suất 28%, ví dụ điều chỉnh:
- Hàng tồn kho (TK 156) 31/12/2004 giảm 14.000.000, từ 100.000.000 còn 86.000.000; số dư Nợ đầu năm 2005 TK 156 giảm 14.000.000;
- Thuế phải nộp (TK 333) giảm 3.920.000 (14.000.000 x 28%);
- TK 421 giảm 10.080.000 (14.000.000 x 72%), số dư Có đầu năm;
- năm 2004 trên cột so sánh: giá vốn 114.000.000 (thay 100.000.000), lợi nhuận trước thuế 16.000.000 (thay 30.000.000), chi phí thuế 4.480.000, lợi nhuận sau thuế 11.520.000;
- thuyết minh: bảng biến động vốn chủ sở hữu, bảng số liệu trước và sau điều chỉnh, và câu giải thích "Do thay đổi phương pháp tính giá xuất của hàng tồn kho từ phương pháp nhập trước, xuất trước sang phương pháp bình quân gia quyền nên năm 2004 giá vốn hàng bán tăng và hàng tồn kho giảm 14.000.000đ".

Ví dụ này ở **một năm** trước. **LUẬT KHÔNG NÓI** cách làm khi có nhiều năm trước ngoài câu a1 (dòng 1693 đến 1696): ảnh hưởng của năm sớm nhất vào số đầu năm của năm sau nó, ảnh hưởng các năm sau vào số đầu năm các năm liên quan.

### 6.4 Số liệu so sánh trên báo cáo tài chính

- **TT20** (dòng 1693 đến 1696 và 1686 đến 1689): điều chỉnh cột "Số đầu năm" (BCĐKT) và cột "Năm trước" (KQKD) của từng năm bị ảnh hưởng, và trình bày lại trong Bản thuyết minh năm hiện tại.
- **TT99** (`59658-...txt` dòng 1537 đến 1541) và **TT133** (`15581.txt` dòng 2301 đến 2306): chỉ nói "điều chỉnh số liệu so sánh (số liệu ở cột 'Đầu năm' / 'Số đầu năm')" và "giải trình rõ điều này"; **luật không nói** thêm cho cột kỳ trước của báo cáo kết quả hoạt động kinh doanh trong hai thông tư này, cột đó vẫn theo TT20 và VAS29 đoạn 11 (dòng 818): "điều chỉnh số dư đầu kỳ các khoản mục bị ảnh hưởng đã được trình bày trong phần vốn chủ sở hữu của kỳ sớm nhất và các số liệu so sánh cho mỗi kỳ trước cũng phải được trình bày như thể đã được áp dụng chính sách kế toán mới."

## 7. Kết luận riêng

### (a) Đổi phương pháp tính giá

**Luật bắt buộc**:
1. Chỉ đổi khi luật đổi, hoặc báo cáo tài chính cho "thông tin tin cậy và thích hợp hơn" (VAS29 đoạn 06). Phải giải trình lý do.
2. Đổi tự nguyện: hồi tố (VAS29 đoạn 10(b) đã đính chính, TT20 V.1.1.2, TT99 Điều 30 khoản 1 c). Xác định ảnh hưởng từng năm từ giao dịch đầu tiên, trừ phần không xác định được (đoạn 12 đến 14).
3. Đổi do luật ép, văn bản đó không có quy định hồi tố: phi hồi tố được (TT99 Điều 30 khoản 1 b; TT20 V.1.1.2).
4. Thuyết minh theo VAS29 đoạn 35, TT20 V.1.3.

**Q12 đúng hay sai**:
- Sai khi đổi tự nguyện (trường hợp thường gặp trong app: chủ công ty vào cài đặt kho chọn phương pháp khác). Chữ của luật: "phải áp dụng hồi tố".
- Đúng ở: (i) thời điểm đầu niên độ (luật không quy định ngày hiệu lực cụ thể cho TT99; TT133 đòi nhất quán trong niên độ; ví dụ của TT20 đổi vào đầu năm); (ii) đổi do luật bắt buộc mà không có quy định hồi tố; (iii) phần đã mất dữ liệu: miễn đúng phần đó; (iv) lần chọn phương pháp đầu tiên của công ty mới (không có kỳ trước, Suy ra ở mục 2).

**Nếu hồi tố, app cần**:
1. *Tính lại*: chạy lại giá xuất của mọi dòng sổ kho từ ngày đầu tiên có dữ liệu đủ (hoặc từ đầu niên độ sớm nhất mà tính được) theo phương pháp mới, theo từng năm. Ra ba nhóm số theo năm: chênh lệch giá vốn (632 hoặc tài khoản giá vốn tương ứng), chênh lệch giá trị tồn kho cuối năm (156, 152, 155...), chênh lệch thuế TNDN.
2. *Số dư đầu kỳ*: bút toán một dòng "Điều chỉnh số dư do áp dụng hồi tố thay đổi chính sách kế toán '...' từ ... đến ..." ở đầu niên độ hiện tại: tồn kho tăng hoặc giảm đúng lũy kế; thuế TNDN phải nộp (TK 333) điều chỉnh theo thuế suất (VAS29 đoạn 03 và ví dụ TT20); phần còn lại vào **4211**. Cả TT99 và TT133 đều dùng 4211 (tên: TT99 "Lợi nhuận sau thuế chưa phân phối lũy kế đến cuối năm trước", TT133 "Lợi nhuận sau thuế chưa phân phối năm trước"). Không ghi vào giá vốn của năm hiện tại.
3. *Số liệu so sánh*: cột "Đầu năm" của báo cáo tình hình tài chính và cột kỳ trước của báo cáo kết quả hoạt động kinh doanh phải là số đã điều chỉnh, kèm giải trình; thuyết minh có bảng số trước và sau điều chỉnh.
4. *Ghi nhận*: lý do và khoảng thời gian trên mọi dòng điều chỉnh (TT20 V.1.2.1 (3)); lưu bản tính cho kiểm toán.
5. **LUẬT KHÔNG NÓI**: chỉ tiêu cụ thể nào của thuế khi công ty đã nộp thuế các năm trước (có kê khai bổ sung hay không); các văn bản đã tải không hướng dẫn. Việc đó thuộc luật thuế, ngoài phạm vi.

### (b) Đổi kỳ tính bình quân (tháng sang quý)

**Luật bắt buộc**:
1. Luật cho phép tính bình quân "theo thời kỳ" (VAS02 đoạn 15, dòng 174; TT99 mục hàng tồn kho khoản 9b dòng 3218 đến 3222; TT133 Điều 24 khoản 1 c "sau mỗi lần nhập hoặc cuối kỳ"). **LUẬT KHÔNG NÓI** kỳ đó dài bao nhiêu, và **không nói** đổi kỳ có phải đổi chính sách hay không.
2. VAS29 đoạn 18 (dòng 831), nguyên văn: "Thay đổi cách thức xác định thông tin là thay đổi về chính sách kế toán và không phải là thay đổi ước tính kế toán. Khi khó xác định một thay đổi là thay đổi chính sách kế toán hay thay đổi ước tính kế toán thì thay đổi này được coi là thay đổi ước tính kế toán." (TT20 V.2.1 điểm (3), dòng 1883 đến 1884, lặp lại.)
3. Ước tính (đoạn 17, dòng 830) là "xem xét lại nếu các căn cứ thực hiện ước tính có thay đổi hoặc do có thêm thông tin hay kinh nghiệm mới"; đổi tháng sang quý không do thông tin mới nên không giống một ước tính theo đoạn 17.
4. Nếu coi là ước tính, đoạn 19 (dòng 832) và 21: phi hồi tố, ghi vào kết quả của kỳ hiện tại và sau đó; đoạn 36: phải trình bày tính chất và giá trị.

**Q12 đúng hay sai**:
- Nếu coi là đổi chính sách (đề xuất): sai như (a) khi tự nguyện. Phải tính lại các kỳ chốt của niên độ trước theo kỳ mới. Cũng cần lưu ý: cái bị ảnh hưởng không chỉ giá vốn từng tháng mà cả giá trị tồn cuối năm (bình quân theo quý cho giá khác bình quân theo tháng), nên có ảnh hưởng lũy kế.
- Nếu coi là ước tính (đoạn 18 câu 2): Q12 đúng cho phần "không hồi tố" (chỉ từ nay), nhưng "chỉ từ đầu niên độ" là ràng buộc riêng của app (nhất quán trong niên độ ở TT133, K7 B7), luật không cấm đổi giữa năm với TT99, **LUẬT KHÔNG NÓI** cho trường hợp này.
- Cả hai cách: không thể bỏ thuyết minh.

**Vì sao đề xuất coi là chính sách**: câu đầu của đoạn 18 khớp chữ ("cách thức xác định thông tin"); câu sau chỉ dùng "khi khó xác định" mà việc phân loại ở đây không khó (cùng dữ kiện, công thức tính giá xuất khác). Kiểm toán viên thường không chấp nhận gọi một đổi công thức là ước tính. Đây là đánh giá của mình, **luật không nói** thẳng; cần kế toán trưởng hoặc chủ dự án chốt.

**Nếu hồi tố, app cần**: như (a), và riêng phần tính lại: giữ nguyên phương pháp bình quân cuối kỳ nhưng chạy lại chốt giá theo kỳ mới cho các kỳ đã chốt của các niên độ cần hồi tố; phần chênh cộng dồn của các niên độ trước vào 4211 như 6.2; năm hiện tại chạy theo kỳ mới từ đầu năm.

## 8. Việc cần sửa trong đặc tả đã có (chờ chủ dự án duyệt, chưa làm gì)

1. `k1-phuong-phap.md` dòng 327, 358 (Q12) và mục 8 dòng 390 đến 407: ghi lại "chỉ từ đầu niên độ" là đúng, "không hồi tố" chỉ cho các trường hợp 3.2, 3.3; đổi tự nguyện cần luồng hồi tố.
2. `k7-chat-luong-chot-ky-tai-san.md` B7 và câu 3: bỏ ghi chú "VAS 29 chưa có trong kho luật", dẫn tài liệu này.
3. Bảng `inventoryMethodChanges` (k1): đã có ngày hiệu lực, giá trị cũ và mới, người đổi, lý do; cần thêm cờ "hồi tố / phi hồi tố do luật ép / miễn một phần", số liệu ảnh hưởng, kỳ sớm nhất đã tính lại.
4. Báo cáo kho và tài chính: số so sánh năm trước theo phương pháp mới; thuyết minh B09 có mục chính sách tính giá đổi.
5. Lời nhắc lúc đổi trên màn thiết lập kho: đây là thay đổi chính sách kế toán, phải có lý do ("tin cậy và thích hợp hơn") và ảnh hưởng hồi tố.

## 9. Điều phối đã chốt (18/12/2026)

Đã tự đối chiếu nguyên văn: VAS 29 đoạn 10(b) (`caselaw-228010.txt` dòng 816), đoạn 12 đến 14 (dòng 820 đến 822), đoạn 18 (dòng 831);
TT 20/2006 mục V.1.1.1 (`caselaw-271184.txt` dòng 1672) gọi đích danh "Thay đổi phương pháp tính giá hàng tồn kho".

1. (a) Đổi phương pháp tự nguyện: hồi tố. Q12 sai ở chỗ "không hồi tố"; thời điểm đổi từ đầu niên độ giữ nguyên. Làm luồng hồi tố theo
   mục 8, kèm phần miễn khi không xác định được ảnh hưởng (đoạn 12 đến 14) và thuyết minh.
2. (b) Đổi kỳ tính bình quân (tháng, quý, năm): coi là thay đổi chính sách kế toán theo câu đầu đoạn 18 ("Thay đổi cách thức xác định
   thông tin là thay đổi về chính sách kế toán"), hồi tố như (a).
3. Năm việc ở mục 8 làm trong đợt Kho tiếp theo, sau khi Mua hàng đã lưu và chạy thử. Sửa cả chức năng đổi phương pháp đã có (K1b).

> 18/12/2026: chủ dự án quyết không cho đổi, nên không làm luồng hồi tố.
