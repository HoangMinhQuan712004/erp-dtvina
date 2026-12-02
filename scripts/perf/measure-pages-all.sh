#!/bin/sh
# Đo tải trang chính trên dev (13100) và bản build (13200), cache trống và ấm. Chạy dưới `flock /tmp/erp2-heavy.lock`.
# CPU=4 để làm chậm CPU. Kết quả ghi vào thư mục $1 (mặc định /tmp/erp2-perf-client).
out=${1:-/tmp/erp2-perf-client}
paths=/,/inbox,/accounting,/accounting/journal-entries,/accounting/payment-entries,/accounting/reports/trial-balance,/accounting/reports/general-ledger,/accounting/reports/aging-receivable,/accounting/accounts,/sales/items,/settings,/settings/accounting/settings
for target in build:13200 dev:13100; do
  name=${target%%:*}
  port=${target##*:}
  BASE=http://127.0.0.1:$port/main PATHS=$paths node scripts/perf/measure-load.mjs > "$out/load-$name-cpu${CPU:-1}.txt" 2>&1
done
