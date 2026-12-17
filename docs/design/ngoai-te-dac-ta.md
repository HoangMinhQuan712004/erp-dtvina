# Đặc tả phần ngoại tệ còn thiếu (2026-12-16)

Đi cùng [ngoai-te.md](ngoai-te.md). Mọi nhận xét về mã là **đọc mã, chưa chạy**. Số dòng lấy ngày 2026-12-16, có thể đã đổi vì phiên khác đang sửa; tìm theo tên hàm.

Tệp luật viết tắt:

- **TT99** = `storage/legal-sources/tt99/congbao/59643-1-20251571-157299.txt`
- **TT99-sổ** = `storage/legal-sources/tt99/congbao/59652-1-20251577-157899-2025-tt-btc.txt`
- **TT133** = `storage/legal-sources/tt133/tt133full.txt`

## 0. Kết luận

1. Chọn **hướng (b)**, ở dạng: dòng công nợ trên 131, 331 mang tiền tệ của **khoản nợ**, không mang tiền tệ của tài khoản. Sổ cái và sổ công nợ đã có đủ cột, không cần thêm cột.
2. Hiện nay bật `allowMultiCurrencyInvoicesAgainstSinglePartyAccount` thì hoá đơn USD trên 331 (VND) **không trả được** bằng phiếu thu chi: `checkReferences` (`server/accounting/payment-rules.ts:252`) so tiền của hoá đơn (USD) với tiền của tài khoản (VND) và từ chối `REFERENCE_CURRENCY`.
3. Khi tắt Kế toán, phiếu chênh lệch tỷ giá **có vẻ không tạo được** (mục 5). Cần chạy thử trước khi dựng.
4. Có ba chỗ mã đang lệch thông tư, độc lập với hướng chọn (mục 1.7).

## 1. Chỗ khó: nợ ngoại tệ trên tài khoản VND

### 1.1 Hiện trạng

- Hoá đơn chỉ nhận ngoại tệ trên tài khoản VND khi bật cài đặt (`checkInvoice`, `invoice-rules.ts:545-558`), mặc định tắt (`settings.ts:59`).
- `partyAccountCurrency` khi đó là VND (`invoice-rules.ts:506, 560`); `inParty` (`invoice-build.ts`, quanh dòng 396) không ghi số nguyên tệ; `normalize` lấy tiền của tài khoản (`posting.ts:2278-2279`); số còn nợ là VND.
- Đánh giá lại chỉ đọc tài khoản khác VND (`revaluationEntries`, `revaluation.ts:71`).
- `validate_currency` buộc dòng sổ đúng tiền của tài khoản (`posting.ts:1918-1925`).
- 131, 331 là tài khoản lá ở cả `charts/vn_tt99_2025.json` và `vn_tt133_2016.json`.

ERPNext (container `erpnext-dev-bench-1`): bật cài đặt thì `validate_party_account_currency` (`accounts/services/party_validation.py:163-188`) cho lập hoá đơn, nhưng khoản nợ là VND. Muốn nợ bằng USD thì dùng tài khoản công nợ riêng tiền USD, và `validate_party_gle_currency` (`accounts/party.py:648-666`) buộc **một đối tượng chỉ có một tiền tệ**. Yêu cầu "một nhà cung cấp vừa nợ VND vừa nợ USD" vì vậy không đạt được bằng cách của ERPNext.

### 1.2 Hướng (a): máy dùng tài khoản công nợ chi tiết theo loại tiền

Chỗ phải đổi:

| Chỗ                                                                                       | Việc                                                                                             |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `party.ts:199-228` (`checkAccounts`)                                                      | Đang cấm tài khoản khác VND trong bảng tài khoản của đối tượng (`:214`) và chỉ cho một dòng      |
| `invoice-rules.ts:472-481`                                                                | Chọn tài khoản theo loại tiền của hoá đơn                                                        |
| `payment-rules.ts:762` (`const own =`)                                                    | Chọn tài khoản theo loại tiền của phiếu                                                          |
| `journal-rules.ts`, màn đối trừ (`reconciliation.ts`), đề nghị thanh toán, công nợ đầu kỳ | Người dùng phải chọn đúng tài khoản con                                                          |
| Mới                                                                                       | Tự tạo tài khoản khi gặp loại tiền lần đầu; chạy đúng khi nhiều tiến trình                       |
| `rules.ts:218-232`                                                                        | Tài khoản đã có bút toán không đổi thành tài khoản mẹ được, nên 331 đang dùng không tạo con được |
| Sơ đồ, `tt99-categories.ts`, `tt133-categories.ts`                                        | Tài khoản mới phải vào đúng nhóm của báo cáo tài chính                                           |

Muốn tạo con của 331 đã có bút toán thì phải chuyển bút toán (gộp sổ) hoặc tạo tài khoản ngang cấp mang số hiệu khác. Báo cáo tài chính không đổi nếu gán đúng nhóm, nhưng bảng cân đối số phát sinh, S31, S32 hiện thêm tài khoản doanh nghiệp không tự mở, trái yêu cầu trong `ngoai-te.md`. Sửa được ít ở lõi: đánh giá lại và đối trừ đã chạy đúng với tài khoản ngoại tệ.

### 1.3 Hướng (b): giữ nguyên tệ của từng khoản nợ trên 131, 331

Có hai cách làm:

- **b1**: giữ `account_currency = VND`, chứa nguyên tệ ở cột khác. Sổ cái có `transaction_currency` (`ledger-sql.ts:139-142`) nhưng sổ công nợ không có, nên cần migration và phải sửa mọi chỗ đọc. Không nên.
- **b2 (đề xuất)**: với tài khoản Phải thu, Phải trả tiền VND, dòng có đối tượng được mang `accountCurrency` = tiền của khoản nợ. `amount_in_account_currency` là nguyên tệ, `amount` là VND. Không cần migration.

Chỗ phải đổi cho b2:

| #   | Chỗ (tên hàm)                                                                                                   | Việc                                                                                                                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `checkInvoice`, `invoice-rules.ts:545-560`                                                                      | Tài khoản VND, hoá đơn ngoại tệ: đặt `partyAccountCurrency = currency`; bỏ điều kiện cài đặt, ẩn cài đặt                                                                                           |
| 2   | `posting.ts:1918-1925`, `normalize` `:2278-2279`                                                                | Dòng công nợ: nhận `accountCurrency` của dòng                                                                                                                                                      |
| 3   | `invoice-build.ts`: `partyLine`, khối trả ngay (~`:706`), xoá nợ (~`:738`)                                      | Ghi `accountCurrency` lên mọi dòng tài khoản công nợ                                                                                                                                               |
| 4   | `checkPayment`, `payment-rules.ts:829, 910`; `payment-entry.ts` (dựng dòng)                                     | Tiền bên đối tượng = tiền của khoản nợ: lấy theo chứng từ tham chiếu; phiếu trả trước thì người dùng chọn "Loại tiền". Form phiếu (`client/pages/accounting/payments/`) đang lấy tiền từ tài khoản |
| 5   | `advanceEntries`, `payments.ts:119`; kiểm trong `checkInvoice` (~`:955`)                                        | **Lọc theo loại tiền.** Không lọc thì tiền trả trước VND cấn vào hoá đơn USD trên cùng 331                                                                                                         |
| 6   | `reconciliation.ts`: `amountPrecision` `:637`, hai danh sách, `readInvoice` `:660`, lập phiếu bù trừ (~`:1262`) | Lọc và ghép theo loại tiền; chuyển `accountCurrency` sang phiếu kế toán                                                                                                                            |
| 7   | `checkJournal`, `journal-rules.ts:385`; form phiếu kế toán; `openJournalLines` `journal-advances.ts:48`         | Dòng 131, 331 chọn được loại tiền; lọc theo loại tiền                                                                                                                                              |
| 8   | `bookForPayment`, `exchange-gain-loss.ts:157`                                                                   | Dòng đối tượng lấy tiền của khoản nợ                                                                                                                                                               |
| 9   | `revaluation.ts`: `:71`, `:92`, `lastRate` `:168`, `:268`                                                       | Chọn dòng sổ có `account_currency` khác VND, nhóm thêm theo loại tiền                                                                                                                              |
| 10  | `payment-request.ts:532, 928`                                                                                   | Đang gán cứng `partyAccountCurrency` = tiền công ty                                                                                                                                                |
| 11  | `agingSummary`, `reports/aging.ts:1095`                                                                         | Cộng riêng theo đối tượng **và** loại tiền khi xem theo nguyên tệ                                                                                                                                  |
| 12  | `home-amounts.ts:37`                                                                                            | Đúng sẵn khi mục 1 đặt `partyAccountCurrency` = USD                                                                                                                                                |

Phải rà thêm khi dựng: cột "theo tiền tài khoản" của sổ cái tổng hợp không được cộng lẫn USD với VND. `period-closing.ts` (~`:979`) đã nhóm theo `account_currency`.

Báo cáo tài chính TT99, TT133: không đổi, vì tài khoản và số VND như cũ.

Rủi ro: lệch ERPNext về nghĩa của `account_currency`; bỏ sót một chỗ lọc (mục 5, 6, 7) thì cộng lẫn hai loại tiền mà không báo lỗi. Cần test: một đối tượng có nợ VND và USD trên cùng 331, đi qua mọi màn chọn chứng từ.

Dữ liệu cũ: chỉ có hoá đơn ngoại tệ trên tài khoản VND nếu từng bật cài đặt. Kiểm bằng `party_account_currency <> currency`. Dev là dữ liệu thử, xoá được.

### 1.4 Ví dụ số: mua 1.000 USD ở 25.000, cuối kỳ 25.400, trả ở 26.000

**Hiện nay (bật cài đặt, không sửa gì):** Có 331 25.000.000 VND, còn nợ 25.000.000 VND, không đọc được 1.000 USD; đánh giá lại bỏ qua; trả bằng phiếu chi bị từ chối (mục 0.2).

**b1:** số tiền giống cột b2 nhưng nguyên tệ nằm ở cột mới.

**(a) và b2 cho cùng số**, khác tên tài khoản (331-USD so với 331):

| Bước                     | Ghi sổ (VND)                | 331 USD còn | 331 VND dư Có |
| ------------------------ | --------------------------- | ----------- | ------------- |
| Hoá đơn                  | Nợ 156 / Có 331 25.000.000  | 1.000       | 25.000.000    |
| Đánh giá lại 31/12       | Nợ 413 / Có 331 400.000     | 1.000       | 25.400.000    |
| Đảo (bấm "Đảo bút toán") | Nợ 331 / Có 413 400.000     | 1.000       | 25.000.000    |
| Trả đủ ở 26.000          | Nợ 331 / Có tiền 26.000.000 | 0           | −1.000.000    |
| Chênh lệch (tự động)     | Nợ 635 / Có 331 1.000.000   | 0           | 0             |

- **Không đảo trước khi trả:** sau khi trả, 331 còn dư Có 400.000 VND với 0 USD, vì `checkPayment` tính chênh lệch từ tỷ giá hoá đơn. Lần đánh giá lại sau dọn số đó (nhánh `zeroBalance`, `revaluation.ts`). Muốn "về đúng 0" ngay thì phải đảo trước, hoặc sửa để chênh lệch tính từ tỷ giá đã đánh giá lại (TT99 dòng 2746-2752). Xem mục 6.
- **Trả một phần 400 USD ở 26.000 (chưa đánh giá lại):** Nợ 331 10.400.000 / Có tiền; Nợ 635 / Có 331 400.000. Còn 600 USD = 15.000.000.
- **Trả trước 300 USD ở 24.000, nhận đủ ở 25.000** (`advance-rate.ts`): Nợ 156 / Có 331 7.200.000 và 17.500.000. Còn 700 USD = 17.500.000. Phần trả trước không sinh chênh lệch. b2 phải bảo đảm `paidToAccountCurrency` của phiếu chi là USD, vì `rateOfAdvance` so đúng điều đó.
- **Trả bằng tài khoản VND:** ngân hàng 1121 (TT99: 112) chi 26.000.000; người dùng nhập tỷ giá 26.000, bên công nợ nhận 1.000 USD. Bút toán như bảng trên.
- **Trả bằng tài khoản USD:** chi 1.000 USD, tỷ giá ngày 26.000: Nợ 331 / Có tiền gửi 26.000.000, lỗ 1.000.000 như trên. Số VND của tài khoản USD lệch dần, đánh giá lại dọn. TT99 dòng 2823-2826 cho dùng tỷ giá thực tế cả hai bên. Cần tài khoản ngân hàng USD: ở TT99, 112 đang là tài khoản lá nên đã có bút toán thì không tạo con được (xem mục 6).
- **Trả hàng 200 USD khi chưa trả tiền:** Nợ 331 / Có 156 5.000.000. Còn 800 USD = 20.000.000; trả ở 26.000 thì lỗ 800.000.
- **Trả hàng 200 USD sau khi đã trả đủ:** phiếu trả cho dư Nợ 331 200 USD = 5.000.000; nhà cung cấp hoàn ở 25.500: thu 5.100.000, lãi 100.000 (515). Nếu hoá đơn gốc có trả trước thì theo `bookedRateOfReturn` ([nhap-khau.md](nhap-khau.md) 9.1).

### 1.5 So sánh

|                                   | (a) tài khoản chi tiết                        | b2 tiền tệ theo khoản nợ         |
| --------------------------------- | --------------------------------------------- | -------------------------------- |
| Sổ đang có bút toán trên 131, 331 | Phải gộp/chuyển sổ                            | Không đụng                       |
| Hệ thống tài khoản                | Thêm tài khoản                                | Không đổi                        |
| Một đối tượng nợ hai loại tiền    | Được, nếu bỏ luật một dòng tài khoản          | Được                             |
| Sửa lõi ghi sổ                    | Ít                                            | `validate_currency`, `normalize` |
| Sửa lọc chứng từ                  | Chọn tài khoản khắp nơi                       | Lọc loại tiền khắp nơi           |
| Người dùng                        | Vẫn thấy tài khoản con trên sổ, phiếu kế toán | Chỉ chọn loại tiền               |

### 1.6 Đề xuất

Chọn **b2**: đạt cả bốn kết quả mà `ngoai-te.md` đòi, không cần chuyển sổ, không cần migration, và S32-DN lấy thẳng từ sổ theo (tài khoản, đối tượng, `account_currency`).

### 1.7 Lệch thông tư đang có sẵn, hướng nào cũng gặp

1. **TT99: đánh giá lại phải ghi thẳng 515/635.** TT99 dòng 3049-3071: "Nếu phát sinh lỗ tỷ giá hối đoái, ghi: Nợ TK 635 … Có các TK 111, 128, 228, 131, 138, 331, 341". Mã ghi vào 413 rồi để người dùng kết chuyển tay (`revaluation.ts`, đầu tệp, "Coordinator decision 1"). TT133 thì đi qua 413 rồi kết chuyển (TT133 dòng 3747-3749), mã hợp với TT133.
2. **Đánh giá lại cả tiền trả trước.** TT99 dòng 2774-2787 và TT133 dòng 3765-3768: trả trước cho người bán, người mua trả trước **không** phải khoản mục tiền tệ (trừ khi chắc chắn phải hoàn). `revaluationEntries` nhóm theo (tài khoản, đối tượng) nên đánh giá cả khoản trả trước, và bù trừ nó với khoản nợ khác.
3. **Nợ phải thu đã lập dự phòng** không được đánh giá lại (TT99 dòng 2861-2863). Mã không loại.

## 2. Công tắc "Có mua bán bằng ngoại tệ"

Khai một mục `kind: 'item'` trong `FEATURES` (`server/features/manifest.ts`), ví dụ `foreignCurrency`, không `parent` (dùng cho cả Kế toán và Mua hàng; nếu màn cài đặt bắt có `parent` thì đặt `accounting`).

### 2.1 Phải ẩn khi tắt

**Loại và danh mục:** `currency`, `currencyExchange`, `exchangeRateRevaluation`. Hai loại đầu đang ở `SHARED_TYPES`; `closedBy` (`closed.ts:68-78`) cộng `types` của mục đang tắt trước, nên khai ở `types` của mục mới là đóng. Ô chọn tiền còn lại trên form phải ẩn theo (bảng dưới).

**API:** `accounting/exchangeRate`, `accounting/exchangeRateSource`, `accounting/exchangeRateRevaluation` (`routes/accounting-fx.ts:127-255`), `purchasing/exchangeRate` (`routes/purchasing.ts:465`), và đường đọc sổ S32, S33 mới.

**Màn:** tab Tỷ giá `/accounting/exchange-rates` (`client/pages/settings/accounting/routes.ts:80`, `fx-source.tsx`), mục `exchangeRates` trong `client/lib/module-map.ts:289`, tab trong `client/lib/page-tabs.ts:31-40`, `client/pages/accounting/revaluation/`, danh mục Tiền tệ (`client/pages/catalogs/config.ts`, `modules.ts:151`).

**Ô:**

| Loại                                             | Ô                                                                                                                                                                              |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hoá đơn mua, bán                                 | `currency`, `conversionRate`, `partyAccountCurrency`, `priceListCurrency`, `plcConversionRate`, `customsExchangeRate`, `accountCurrency` của dòng thuế                         |
| Đơn mua, phiếu nhận (đợt 1)                      | `currency`, `conversionRate`                                                                                                                                                   |
| Phiếu thu chi                                    | `sourceExchangeRate`, `targetExchangeRate`, `paidFromAccountCurrency`, `paidToAccountCurrency`, ô "Loại tiền" mới, khối chênh lệch tỷ giá (`payments/gain-loss-block.tsx`)     |
| Phiếu kế toán                                    | `multiCurrency`, `accountCurrency`, `exchangeRate` của dòng. `debit/creditInAccountCurrency` là ô nhập tiền: giữ, chỉ bỏ chữ nguyên tệ                                         |
| Đề nghị thanh toán, nhắc nợ, giao dịch ngân hàng | `currency`, `conversionRate`, `partyAccountCurrency`                                                                                                                           |
| Khách hàng, nhà cung cấp, bảng giá               | `defaultCurrency`, `currency`                                                                                                                                                  |
| Tài khoản                                        | `accountCurrency`                                                                                                                                                              |
| Công ty                                          | `exchangeGainAccount`, `exchangeLossAccount`, `exchangeGainLossAccount`, `unrealizedExchangeGainLossAccount`, `autoExchangeRateRevaluation`, `autoErrFrequency`, `submitErrJv` |
| Thiết lập kế toán                                | `allowStale`, `staleDays`, `exchangeGainLossPostingDate`, `allowMultiCurrency…` (`client/pages/settings/accounting/fields.ts:259-270`)                                         |
| Báo cáo                                          | lọc "theo tiền đối tượng" (`inPartyCurrency`, `aging-filters.tsx`), "Tiền tệ" của ba báo cáo tài chính (`presentationCurrency`), sổ S32, S33                                   |

Ô công ty và thiết lập kế toán đi qua `/accounting/company`, `/accounting/settings`, không phải `/api/settings/:group`, nên `hiddenSettings` không che được: phải lọc riêng ở hai route. Excel xuất, nhập và mẫu in theo mô tả loại đã lọc; cần kiểm lại cột tiền tệ viết tay.

**Máy chủ từ chối tiền khác:** ẩn trường thì gửi `currency: "VND"` cũng bị `FIELD_NOT_ALLOWED`. Đề bài muốn VND nhận như thường, nên thêm luật trong `checkInvoice`, `checkPayment`, `checkJournal`: tiền khác VND thì từ chối bằng mã lỗi riêng, không đưa các ô này vào danh sách chặn ghi.

**Quyền:** không có mục quyền riêng cần đóng. `accounting.settings` không được khai (màn Công ty còn dùng, `.agents/rules/features.md`). Quyền trên ba loại ở trên tự đóng qua `guardAuthorization`.

**Việc nền:** `revaluation` (`providers/foreign-currency.ts:140`, đã bọc `unlessOff`) và việc lấy tỷ giá mới (mục 3). `jobs` của mục phải ghi cả hai.

### 2.2 Điều kiện không cho tắt

Thêm vào `FeaturesService.blockers` (`server/features/service.ts:408`). Chặn khi có bất kỳ:

- tài khoản có `account_currency` khác VND;
- dòng sổ cái hoặc sổ công nợ có `account_currency` khác VND (kể cả đã đảo, vì người dùng còn xem được);
- chứng từ chưa huỷ (cả nháp) có loại tiền khác VND: hoá đơn, đơn, phiếu nhận, phiếu thu chi, phiếu kế toán, đề nghị thanh toán, nhắc nợ.

Khách hàng, nhà cung cấp, bảng giá chỉ đặt tiền mặc định USD mà chưa có chứng từ thì không chặn; khi tắt thì ô bị ẩn và máy chủ coi như VND. Số dư ngoại tệ đã nằm trong điều kiện dòng sổ.

### 2.3 Dữ liệu cũ

Migration đặt giá trị ban đầu: có một trong ba điều kiện trên thì bật, không thì tắt. Danh mục Tiền tệ và Tỷ giá giữ nguyên dữ liệu khi tắt.

## 3. Nguồn Vietcombank

### 3.1 Tệp tỷ giá (đã tải thử ngày 2026-12-16)

**XML:** `https://portal.vietcombank.com.vn/Usercontrols/TVPortal.TyGia/pXML.aspx?b=10`

```xml
<!--For reference only. Only one request every 5 minutes!-->
<ExrateList>
  <DateTime>12/16/2026 11:40:18 PM</DateTime>
  <Exrate CurrencyCode="USD" CurrencyName="US DOLLAR           " Buy="25,850.00" Transfer="25,880.00" Sell="26,260.00" />
  <Exrate CurrencyCode="DKK" CurrencyName="DANISH KRONE        " Buy="-" Transfer="3,678.17" Sell="3,818.87" />
  <Source>Joint Stock Commercial Bank for Foreign Trade of Vietnam - Vietcombank</Source>
</ExrateList>
```

20 loại tiền; số có dấu phẩy hàng nghìn; giá trống là `-` (thấy ở `Buy`, tức mua tiền mặt). Thêm tham số `date=` thì XML vẫn trả hôm nay: **XML không có ngày cũ**.

**JSON theo ngày:** `https://www.vietcombank.com.vn/api/exchangerates?date=YYYY-MM-DD`

```json
{
  "Count": 20,
  "Date": "2026-12-10T00:00:00",
  "UpdatedDate": "2026-12-10T23:00:00+07:00",
  "Data": [
    {
      "currencyCode": "USD",
      "cash": "25770.00",
      "transfer": "25800.00",
      "sell": "26180.00"
    }
  ]
}
```

**Có ngày cũ:** thử được 2026-02-17, 2026-03-15, 2026-12-10, 2026-12-13 (ngày chủ nhật vẫn có số). Giá trống là `"0.00"`. Ngày tương lai và 2018-01-02 trả `Count: 0`, `Date: 0001-01-01`. Chưa biết lùi được tới đâu. Chưa chắc: đây là đường trang web ngân hàng dùng, không thấy tài liệu công bố, có thể đổi không báo trước.

### 3.2 Đề xuất

- Dùng JSON (một đường cho cả hôm nay và ngày cũ). XML làm dự phòng cho riêng hôm nay.
- **Tỷ giá** = (`transfer` + `sell`) / 2. TT99 dòng 2719-2736 ("tỷ giá mua bán chuyển khoản trung bình"; ví dụ "trung bình cộng giữa tỷ giá mua chuyển khoản và tỷ giá bán chuyển khoản"). `transfer` hoặc `sell` bằng 0 hay `-` thì bỏ loại tiền đó, không lấy giá tiền mặt thay.
- **Lúc lấy:** việc nền qua `jobExecutorServiceToken` như `erp2.accounting-fiscal-year`, chạy mỗi giờ, múi giờ công ty, từ 08:30; ngày đã có bản ghi thì thôi. Mỗi lần cũng bù các ngày thiếu trong 7 ngày gần nhất. Chờ giữa hai lần gọi (tệp ghi giới hạn 5 phút một lần cho XML). Chỉ lấy loại tiền đang bật.
- Lưu chỉ khi `Date` trả về đúng ngày hỏi và `Count > 0`.
- **Bản ghi:** `currencyExchange`, `date`, `fromCurrency`, `toCurrency = VND`, `exchangeRate`, `forBuying` và `forSelling` đều bật; tên `<ngày>-USD-VND-Selling-Buying` (`exchangeName`, `fx-rules.ts:14`).
- **Nhiều tiến trình:** tên là duy nhất; chèn với bỏ qua khi trùng. Bản ghi đã có (kể cả nhập tay) không ghi đè.
- **Khi lỗi:** ghi log, lần sau thử lại. Phiếu dùng tỷ giá gần nhất (`storedExchangeRate`, `fx.ts:190`). `getExchangeRate` hiện chỉ trả số, phải trả thêm **ngày của tỷ giá** để form nói "tỷ giá ngày …". `allowStale` mặc định bật (`settings.ts:57`), tắt thì quá `staleDays` không dùng.
- **Không gọi lúc mở phiếu:** nhà cung cấp "Vietcombank" không đi vào `fetchExternalRate` trong `getExchangeRate` (hiện gọi mạng ngay trong lúc lưu, nhớ tạm 6 giờ trong từng tiến trình). Thêm vào `SOURCE_PROVIDERS` (`fx.ts:23`); các nguồn cũ giữ nguyên.
- Người dùng vẫn sửa được tỷ giá trên phiếu: `checkInvoice`, `checkPayment` giữ số đã gõ.

TT99 dòng 2855-2861: tiền gửi đánh giá lại theo ngân hàng **nơi mở tài khoản**. Một nguồn Vietcombank chỉ đủ khi tiền gửi ở Vietcombank; ngân hàng khác thì sửa tay trên bảng đánh giá lại.

## 4. Công nợ theo nguyên tệ

Trang khách hàng, nhà cung cấp và báo cáo công nợ đọc sổ công nợ, nhóm theo (đối tượng, `account_currency`): nguyên tệ là tổng `amount_in_account_currency`, quy VND là tổng `amount` (đã gồm đánh giá lại). Không cộng các loại tiền với nhau; chỉ có một dòng tổng VND.

Sổ đọc **sổ cái**, một quyển cho mỗi (tài khoản, đối tượng, loại tiền), có số dư đầu kỳ, phát sinh, cộng, số dư cuối kỳ.

### 4.1 S32-DN (TT99) và S13-DNN (TT133)

Dùng cho 131, 331. Câu trích giống nhau ở TT99-sổ dòng 522-537 và TT133 dòng 14163-14182. Bố cục cột của bốn mẫu đối chiếu ở mục 4.3.

| Cột   | Câu trích                                                      | Dòng TT99-sổ | Lấy từ                                                                                                                                                  |
| ----- | -------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A     | "Ghi ngày, tháng kế toán ghi sổ"                               | 522          | `posting_date`                                                                                                                                          |
| B, C  | "Ghi số hiệu và ngày, tháng của chứng từ dùng để ghi sổ"       | 523          | số và ngày chứng từ                                                                                                                                     |
| D     | "Ghi nội dung nghiệp vụ kinh tế phát sinh"                     | 524          | `remarks`                                                                                                                                               |
| E     | "Ghi số hiệu tài khoản đối ứng"                                | 525          | số hiệu tài khoản của các dòng bên kia cùng chứng từ. Cột `against` hiện giữ đối tượng hoặc id tài khoản (`setAgainst`, `posting.ts`), không dùng thẳng |
| 1     | "Ghi tỷ giá ngoại tệ quy đổi ra đồng Việt Nam"                 | 526          | VND của dòng ÷ nguyên tệ của dòng                                                                                                                       |
| 2     | "Ghi thời hạn được chiết khấu thanh toán trên hóa đơn"         | 527-528      | `discountDate` trong lịch thanh toán của hoá đơn                                                                                                        |
| 3     | "số tiền ngoại tệ (nguyên tệ) phát sinh bên Nợ"                | 529          | `debit_in_account_currency`                                                                                                                             |
| 4     | "bên Nợ được quy đổi ra đồng Việt Nam (Cột 4 = Cột 1 x Cột 3)" | 530-531      | `debit`                                                                                                                                                 |
| 5     | "số tiền ngoại tệ phát sinh bên Có"                            | 532          | `credit_in_account_currency`                                                                                                                            |
| 6     | "bên Có … quy đổi ra đồng Việt Nam (Cột 6 = Cột 1 x Cột 5)"    | 533-534      | `credit`                                                                                                                                                |
| 7, 9  | "số dư Nợ (hoặc dư Có) bằng ngoại tệ sau từng nghiệp vụ"       | 535          | cộng dồn nguyên tệ; 7 Nợ, 9 Có                                                                                                                          |
| 8, 10 | "số dư … đã được quy đổi ra đồng Việt Nam"                     | 536-537      | cộng dồn VND; 8 Nợ, 10 Có                                                                                                                               |

Dòng đánh giá lại và chênh lệch tỷ giá không có nguyên tệ: để trống cột 1, 3, 5, chỉ ghi VND. Phần trả trước đã tách dòng theo từng tỷ giá nên "Cột 4 = Cột 1 x Cột 3" giữ được, lệch tối đa do làm tròn đồng.

### 4.2 S33-DN (TT99) và S14-DNN (TT133)

Cho tài khoản thanh toán ngoài 131, 331 (TT99-sổ 541-546; mẫu TT133 ghi "136, 138, 141, 334, 336, 338", dòng 13127-13160). b2 chỉ đổi 131, 331 và tài khoản loại Phải thu, Phải trả; các tài khoản còn lại chỉ có nguyên tệ khi là tài khoản ngoại tệ.

| Cột           | Câu trích                                       | Dòng TT99-sổ | Lấy từ                       |
| ------------- | ----------------------------------------------- | ------------ | ---------------------------- |
| A, B, C, D, E | như S32                                         | 549-552      | như S32                      |
| 1             | "tỷ giá ngoại tệ quy đổi ra đồng Việt Nam"      | 553          | VND ÷ nguyên tệ              |
| 2             | "số tiền ngoại tệ (Nguyên tệ) phát sinh bên Nợ" | 554          | `debit_in_account_currency`  |
| 3             | "số tiền ngoại tệ quy đổi ra đồng Việt Nam"     | 555          | `debit`                      |
| 4             | "phát sinh bên Có: Số tiền bằng ngoại tệ"       | 556          | `credit_in_account_currency` |
| 5             | "bên Có: … đã quy đổi ra đồng Việt Nam"         | 557          | `credit`                     |
| 6, 8          | "số dư Nợ (hoặc dư Có) bằng ngoại tệ"           | 558          | cộng dồn; 6 Nợ, 8 Có         |
| 7, 9          | "số dư … đã được quy đổi ra đồng Việt Nam"      | 559-560      | cộng dồn; 7 Nợ, 9 Có         |

S14-DNN: TT133 dòng 14190-14207, cột như S33-DN.

### 4.3 Đối chiếu mẫu in, từng cột từng chữ

Nguồn: S32-DN và S33-DN là trang 532, 533 của `storage/legal-sources/tt99/tt99-ban-ky-so-btc.pdf` (bản quét, đọc bằng hình); S13-DNN là `tt133/tt133full.txt` dòng 13087-13125, S14-DNN dòng 13127-13160.

| Chỗ trên mẫu       | S32-DN (trang 532)                                                                                            | S13-DNN (13087)                                                                                                                                                                       | S33-DN (trang 533)                                         | S14-DNN (13127)                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------ |
| Góc trái           | "Đơn vị:…", "Địa chỉ:…"                                                                                       | như S32                                                                                                                                                                               | như S32                                                    | như S32                                          |
| Góc phải           | "Mẫu số S32-DN", "(Kèm theo Thông tư số 99/2025/TT-BTC ngày 27 tháng 10 năm 2025 của Bộ trưởng Bộ Tài chính)" | "Mẫu số S13-DNN", "(Ban hành theo Thông tư số 133/2016/TT-BTC ngày 26/8/2016 của Bộ Tài chính)"                                                                                       | "Mẫu số S33-DN", dòng dưới như S32                         | "Mẫu số S14-DNN", dòng dưới như S13              |
| Tên sổ             | "SỔ CHI TIẾT THANH TOÁN VỚI NGƯỜI MUA (NGƯỜI BÁN) BẰNG NGOẠI TỆ"                                              | như S32                                                                                                                                                                               | "SỔ THEO DÕI THANH TOÁN BẰNG NGOẠI TỆ"                     | như S33                                          |
| Dùng cho           | "(Dùng cho TK: 131, 331)"                                                                                     | như S32                                                                                                                                                                               | "(Dùng cho các TK 136, 138, 141, 244, 334, 336, 338, 344)" | "(Dùng cho các TK 136, 138, 141, 334, 336, 338)" |
| Ba dòng đầu        | "Tài khoản:", "Đối tượng:", "Loại ngoại tệ:"                                                                  | như nhau ở bốn mẫu                                                                                                                                                                    |                                                            |                                                  |
| Cột A              | "Ngày, tháng ghi sổ"                                                                                          | như nhau ở bốn mẫu                                                                                                                                                                    |                                                            |                                                  |
| Cột B, C           | "Chứng từ": "Số hiệu", "Ngày, tháng"                                                                          | như nhau ở bốn mẫu                                                                                                                                                                    |                                                            |                                                  |
| Cột D, E           | "Diễn giải", "TK đối ứng"                                                                                     | như nhau ở bốn mẫu                                                                                                                                                                    |                                                            |                                                  |
| Cột 1              | "Tỷ giá hối đoái"                                                                                             | như nhau ở bốn mẫu                                                                                                                                                                    |                                                            |                                                  |
| Cột 2              | "Thời hạn được chiết khấu"                                                                                    | như S32                                                                                                                                                                               | không có                                                   | không có                                         |
| Số phát sinh       | "Nợ" (3 "Ngoại tệ", 4 "Quy ra VNĐ"), "Có" (5, 6)                                                              | như S32                                                                                                                                                                               | "Nợ" (2, 3), "Có" (4, 5)                                   | như S33                                          |
| Số dư              | "Nợ" (7, 8), "Có" (9, 10)                                                                                     | như S32                                                                                                                                                                               | "Nợ" (6, 7), "Có" (8, 9)                                   | như S33                                          |
| Dòng               | "- Số dư đầu kỳ", "- Số phát sinh", "- Cộng số phát sinh", "- Số dư cuối kỳ"                                  | như nhau ở bốn mẫu                                                                                                                                                                    |                                                            |                                                  |
| Ô "x" dòng cộng    | E, 1, 2, 7, 8, 9, 10                                                                                          | E, 1, 2, 7, 8, 9, 10                                                                                                                                                                  | E, 1, 6, 7, 8, 9                                           | E, 1, 6, 7, 8, 9                                 |
| Ô "x" dòng dư cuối | E, 1, 2, 3, 4, 5, 6                                                                                           | E, 1, 2, 3, 4, 5, 6                                                                                                                                                                   | E, 1, 2, 3, 4, 5                                           | E, 1, 2, 3, 4, 5                                 |
| Cuối sổ            | "- Sổ này có … trang, đánh số từ trang 01 đến trang …", "- Ngày mở sổ: …", "Ngày … tháng … năm …"             | như nhau ở bốn mẫu                                                                                                                                                                    |                                                            |                                                  |
| Chữ ký             | "Người ghi sổ", "Kế toán trưởng" "(Ký, họ tên)"; "Người đại diện theo pháp luật" "(Ký, họ tên, đóng dấu)"     | "Người lập biểu", hai người còn lại như S32                                                                                                                                           | như S32                                                    | như S13                                          |
| Ghi chú cuối trang | không có                                                                                                      | "Ghi chú: Đối với trường hợp thuê dịch vụ làm kế toán, làm kế toán trưởng thì phải ghi rõ số Giấy chứng nhận đăng ký hành nghề dịch vụ kế toán, tên đơn vị cung cấp dịch vụ kế toán." | không có                                                   | như S13                                          |

Cách ghi: số dư sau mỗi dòng nằm ở bên Nợ khi dương, bên Có khi âm, xét riêng nguyên tệ và VND. Dòng "- Số dư cuối kỳ" chỉ có số dư. Sổ xem trên màn hình không có ô "x" và phần ký; bản in và Excel giữ đủ.

## 5. Khi tắt Kế toán

**Lãi lỗ tỷ giá.** Đường đi: duyệt phiếu chi, `bookForPayment` tạo và duyệt một `journalEntry` bằng quyền của người duyệt (`exchange-gain-loss.ts`, `documents.create(caller, JOURNAL_TYPE, …)`). `createChecked` đòi quyền tạo trên loại đó (`documents/service.ts`, `roleScope`), và `guardAuthorization` từ chối mọi người trên loại đã đóng. Đường duy nhất mở là `asSystemWrite` (`documents/system-write.ts`), hiện chỉ `routes/purchasing.ts:845, 914` dùng. Suy ra: **tắt Kế toán, trả nợ có chênh lệch tỷ giá thì duyệt phiếu chi bị từ chối**. Cũng suy ra khi bật Kế toán, người duyệt chi không có quyền tạo phiếu kế toán gặp lỗi này. Chưa chạy để xác nhận; test `features-books.test.ts` không có ca ngoại tệ.

Cách sửa đề xuất: bọc việc ghi và huỷ phiếu chênh lệch trong `asSystemWrite(['journalEntry'], …)` ngay trong `ExchangeGainLossService` (cả `bookForPayment`, `cancelFor`), và kiểm các chỗ khác loại đã đóng làm hỏng (`viewScope` trả `false`, `service.ts:872`).

**Người dùng thấy:** số nợ theo nguyên tệ, tỷ giá, số tiền VND đã trả. Không thấy phiếu chênh lệch, số hiệu 515/635, khối `gain-loss-block`, lịch sử "đã tạo phiếu kế toán". Lỗi thiếu tài khoản chênh lệch không được xảy ra: hai tài khoản 515, 635 máy điền sẵn ([dot-0-nen.md](mua-hang-fields/dot-0-nen.md) dòng 197).

**Đánh giá lại:** không chạy. Route, màn, việc nền đã đóng theo Kế toán (`manifest.ts`, `jobs: 'revaluation'`). App không lập báo cáo tài chính khi tắt Kế toán nên TT99 1.5.1 ("Khi lập Báo cáo tài chính") chưa phát sinh trong app. Bật lại thì người dùng bấm đánh giá lại cho kỳ cần lập; sổ đã đủ nguyên tệ nhờ b2. Công nợ quy VND trên màn Mua hàng vì vậy là theo tỷ giá ghi sổ, không theo tỷ giá hôm nay.

**Trả bằng USD khi tắt Kế toán:** `paidFrom`, `paidTo` bị ẩn (`manifest.ts`, `paymentEntry`), máy tự điền tài khoản VND. Trả nợ USD bằng tiền VND chạy được (sau khi sửa lỗi trên). Trả thẳng từ tài khoản USD thì chưa có đường chọn: cần điều phối quyết.

## 6. Chỗ điều phối cần quyết

1. **Hướng:** đề xuất b2.
2. **Trả nợ sau khi đánh giá lại:** (i) giữ như ERPNext, người dùng bấm "Đảo bút toán" đầu kỳ, hoặc (ii) máy tính chênh lệch từ tỷ giá đã đánh giá lại (TT99 dòng 2746-2752). Đề xuất (i), thêm tự đảo vào ngày đầu kỳ sau, để số dư về 0 mà không phụ thuộc người dùng nhớ bấm.
3. **TT99 ghi đánh giá lại vào 515/635** thay cho 413 (mục 1.7.1). Đề xuất sửa theo thông tư; trái quyết định B17 cũ.
4. **Loại tiền trả trước và nợ đã lập dự phòng khỏi đánh giá lại** (mục 1.7.2, 1.7.3). Đề xuất làm cùng đợt.
5. **Tài khoản ngân hàng USD khi 112 đã có bút toán** (TT99), và trả bằng USD khi tắt Kế toán. Đề xuất: đợt này Mua hàng không kế toán chỉ chi bằng VND; phần tạo tài khoản ngân hàng ngoại tệ thiết kế riêng.
6. **Nguồn JSON Vietcombank không có tài liệu công bố.** Đề xuất dùng, có XML dự phòng và nhập tay.
7. **Giờ lấy tỷ giá:** lần lấy sáng có thể khác số cuối ngày. Đề xuất giữ số lấy đầu tiên, không ghi đè.
