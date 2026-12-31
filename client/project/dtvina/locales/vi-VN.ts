import { mergeLocale } from '../../../locales/manufacturing/merge.js';
import { activityVi } from '../activity/locales/vi-VN.js';
import { cashVi } from '../cash/locales/vi-VN.js';
import { contractVi } from '../contract/locales/vi-VN.js';
import { costingVi } from '../costing/locales/vi-VN.js';
import { customerVi } from '../customer/locales/vi-VN.js';
import { filesVi } from '../files-words.js';
import { itemSpecsVi } from '../item-specs/locales/vi-VN.js';
import { orderVi } from '../order/locales/vi-VN.js';
import { outputVi } from '../output/locales/vi-VN.js';
import { machinesVi } from '../machines/locales/vi-VN.js';
import { overviewVi } from '../overview/locales/vi-VN.js';
import { planVi } from '../plan/locales/vi-VN.js';
import { stockVi } from '../stock/locales/vi-VN.js';
import { qualityVi } from '../quality/locales/vi-VN.js';

/** The words no part of the CRM has to itself. */
const own = {
  appearance: { themes: { dtvina: 'DT Vina' } },
  // The menu (`client/project/dtvina/shell/menu.ts`).
  dtvMenu: {
    waiting: '{{name}}, {{total}} đang chờ',
    groups: {
      overview: 'Tổng quan',
      crm: 'CRM',
      production: 'Sản xuất',
      machines: 'Máy móc',
      quality: 'Chất lượng',
      stock: 'Kho',
      buying: 'Mua hàng',
      finance: 'Tài chính',
      system: 'Hệ thống',
    },
    rows: {
      home: 'Trang đầu',
      work: 'Việc cần làm',
      inbox: 'Hộp thư',
      businessOverview: 'Tổng quan kinh doanh',
      sales: 'Bảng việc bán hàng',
      customers: 'Khách hàng',
      activities: 'Lịch làm việc',
      products: 'Sản phẩm',
      costings: 'Tính giá thành',
      quotations: 'Báo giá',
      contracts: 'Hợp đồng',
      orders: 'Đơn hàng',
      customerGroups: 'Nhóm khách hàng',
      manufacturing: 'Bảng việc sản xuất',
      plan: 'Kế hoạch sản xuất',
      workOrders: 'Lệnh sản xuất',
      shopPapers: 'Phiếu xưởng',
      methods: 'Định mức, quy trình',
      productionReports: 'Báo cáo sản xuất',
      machines: 'Danh sách máy',
      upkeep: 'Bảo trì, sửa chữa',
      inspections: 'Phiếu KCS',
      defects: 'Lỗi sản xuất',
      defectReport: 'Báo cáo lỗi',
      stock: 'Bảng việc kho',
      onHand: 'Tồn kho',
      slips: 'Phiếu nhập, xuất kho',
      materials: 'Nguyên vật liệu',
      counts: 'Kiểm kê',
      warehouses: 'Danh sách kho',
      itemGroups: 'Nhóm hàng',
      itemAttributes: 'Thuộc tính mặt hàng',
      uoms: 'Đơn vị tính',
      stockReports: 'Báo cáo kho',
      purchasing: 'Bảng việc mua hàng',
      requests: 'Đề xuất mua hàng',
      purchaseOrders: 'PO mua hàng',
      suppliers: 'Nhà cung cấp',
      receivables: 'Công nợ phải thu',
      payables: 'Công nợ phải trả',
      moneyIn: 'Phiếu thu',
      moneyOut: 'Phiếu chi',
      cashBook: 'Sổ quỹ',
      settings: 'Cài đặt hệ thống',
      users: 'Người dùng',
      roles: 'Vai trò',
      numbering: 'Đánh số',
      printTemplates: 'Mẫu in',
      auditLog: 'Nhật ký',
      sellingSettings: 'Thiết lập bán hàng',
      buyingSettings: 'Thiết lập mua hàng',
      stockSettings: 'Thiết lập kho',
      manufacturingSettings: 'Thiết lập sản xuất',
    },
    // The pages under one row, as tabs over each (`shell/tabs.ts`).
    tabs: {
      repairs: 'Sửa chữa',
      maintenances: 'Lịch bảo trì',
      maintenanceLogs: 'Nhật ký bảo trì',
      receipts: 'Phiếu nhập',
      issues: 'Phiếu xuất',
      otherEntries: 'Chuyển kho, khác',
      transfers: 'Xuất nguyên liệu',
      entries: 'Nhập thành phẩm',
      boms: 'Định mức BOM',
      routings: 'Quy trình',
      operations: 'Công đoạn',
      workstations: 'Trạm máy',
    },
  },
  // The first page (`client/project/dtvina/home/`).
  dtvHome: {
    shortcuts: 'Việc hay làm',
    work: 'Việc cần làm',
    all: 'Xem tất cả',
    actions: {
      salesOrder: 'Tạo đơn hàng',
      purchaseOrder: 'Tạo đơn mua',
      receipt: 'Nhập kho',
      issue: 'Xuất kho',
      workOrders: 'Lệnh sản xuất',
    },
  },
  dtvGoods: {
    // In place of a closed paper no slip stands for (`client/project/dtvina/slip-forward.tsx`).
    forward: {
      title: 'Không có phiếu để mở',
      text: 'Đây là số nợ đầu kỳ, hoặc bạn chưa được xem phiếu này.',
    },
    receipt: {
      make: 'Nhập kho',
      newTitle: 'Phiếu nhập kho mới',
      new: 'Lập phiếu nhập',
      done: 'Đã nhập kho',
      empty: 'Chưa có phiếu nhập kho nào',
      emptyHint:
        'Mở đơn mua rồi bấm Nhập kho, hoặc lập phiếu cho hàng không theo đơn.',
    },
    issue: {
      make: 'Xuất kho',
      newTitle: 'Phiếu xuất kho mới',
      new: 'Lập phiếu xuất',
      done: 'Đã xuất kho',
      empty: 'Chưa có phiếu xuất kho nào',
      emptyHint:
        'Mở đơn bán rồi bấm Xuất kho, hoặc lập phiếu cho hàng không theo đơn.',
    },
    list: { search: 'Số phiếu, ghi chú' },
    form: {
      saveDraft: 'Lưu nháp',
      saved: 'Đã lưu {{number}}',
      saveFailed: 'Chưa lưu được phiếu. Thử lại.',
      saveFirstFailed: 'Chưa lưu được nháp nên chưa xác nhận.',
      orderFailed: 'Chưa lấy được hàng của đơn này.',
      takenAlready:
        'Hàng này vừa được phiếu khác xuất hết. Mở lại đơn hàng để xem còn gì chờ giao.',
      nothingLeft:
        'Đơn này không còn hàng chờ: các phiếu đã xác nhận đủ số đặt.',
      pickItem: 'Chọn hàng',
      pickWarehouse: 'Chọn kho',
      pickCustomer: 'Chọn khách hàng',
      noSupplier: 'Không có nhà cung cấp',
      openOrder: 'Mở đơn',
      followHead: 'Theo kho của phiếu',
      addLine: 'Thêm dòng',
      rowLabel: 'Dòng {{number}}',
      lineError: 'Dòng {{row}}, {{field}}: {{message}}',
      overOrder: 'Vượt số còn lại của đơn.',
      mayIssue: 'Dòng này được xuất tối đa {{left}}.',
      mayReceive: 'Dòng này được nhập tối đa {{left}}.',
      goods: 'Tiền hàng',
      vat: 'Thuế GTGT',
      estimate: 'Tạm tính, chưa trừ chiết khấu của đơn',
      total: 'Tổng tiền',
      empty: {
        address: 'Theo địa chỉ của khách',
        remarks: 'Thêm ghi chú',
      },
      columns: {
        item: 'Hàng',
        left: 'Còn chờ',
        qty: 'Số lượng',
        uom: 'ĐVT',
        stock: 'Tồn kho',
        rate: 'Đơn giá',
        vatPercent: 'Thuế %',
        amount: 'Thành tiền',
        warehouse: 'Kho riêng',
      },
    },
    noPage: {
      title: 'Màn này chưa dùng ở đây',
      text: 'Phần mềm tự ghi phần này, hoặc sẽ có màn riêng ở đợt sau.',
    },
    opening: {
      title: 'Nợ đầu kỳ, không có phiếu',
      text: 'Khoản này nhập từ trước khi dùng phần mềm. Số nợ và hạn trả xem ở bảng nợ đầu kỳ.',
    },
    dtvGoodsReceipt: {
      title: 'Phiếu nhập kho',
      lines: { items: 'Hàng nhập' },
      fields: {
        postingDate: 'Ngày nhập',
        supplierId: 'Nhà cung cấp',
        purchaseOrderId: 'Đơn mua',
        warehouseId: 'Kho nhập',
        remarks: 'Ghi chú',
        totalAmount: 'Tổng tiền',
        itemId: 'Hàng',
        qty: 'Số lượng',
        rate: 'Đơn giá',
        vatPercent: 'Thuế GTGT (%)',
        purchaseOrderItemId: 'Dòng đơn mua',
      },
    },
    dtvGoodsIssue: {
      title: 'Phiếu xuất kho',
      lines: { items: 'Hàng xuất' },
      fields: {
        postingDate: 'Ngày xuất',
        customerId: 'Khách hàng',
        salesOrderId: 'Đơn hàng',
        warehouseId: 'Kho xuất',
        address: 'Địa chỉ giao',
        remarks: 'Ghi chú',
        totalAmount: 'Tổng tiền',
        itemId: 'Hàng',
        qty: 'Số lượng',
        rate: 'Đơn giá',
        vatPercent: 'Thuế GTGT (%)',
        salesOrderItemId: 'Dòng đơn hàng',
      },
    },
  },
  docs: {
    errors: {
      ACCOUNTING_DTV_HIDDEN_VOUCHER:
        'Phiếu {{number}} đã tạo chứng từ này. Hãy hủy phiếu {{number}}, chứng từ này sẽ hủy theo.',
      ACCOUNTING_DTV_NOT_ROUNDING:
        'Nhập hoặc xuất phiếu này thì nợ lệch {{difference}} đồng so với tổng đơn, không phải do làm tròn. Đơn đã đổi thuế hoặc tổng tiền sau lần trước: hủy và lập lại các phiếu trước của đơn này.',
      ACCOUNTING_DTV_NO_VAT_TEMPLATE:
        'Vật tư ở dòng này có mẫu thuế riêng, và chưa có mẫu thuế nào ghi {{rate}}%. Chọn mức thuế đã có, hoặc nhờ quản trị thêm mẫu thuế {{rate}}%.',
      ACCOUNTING_DTV_HIDDEN_COPY:
        'Phiếu này thuộc phiếu nhập kho {{number}} nên không sao chép hay sửa đổi được. Hãy lập phiếu nhập kho mới.',
      ACCOUNTING_DTV_REFERENCE_RESERVED:
        'Số tham chiếu này dành riêng cho phần mềm. Hãy ghi số khác.',
      ACCOUNTING_DTV_SLIP_PAID:
        'Phiếu này đã được trừ tiền trả trước hoặc đã thanh toán, nên chưa hủy được. Nhờ quản trị bật thiết lập "Gỡ liên kết thanh toán khi huỷ hoá đơn", rồi hủy lại phiếu.',
      ACCOUNTING_DTV_ROUND_OFF_ACCOUNT:
        'Công ty chưa khai "Tài khoản làm tròn" nên chưa duyệt được phiếu cuối của đơn. Vào trang Công ty khai tài khoản đó (thường là 811).',
    },
  },
};

/**
 * The words of DT Vina's own papers (`.agents/rules/project.md`), merged into the language's resource at the paths they name. Each
 * part of the CRM keeps its own in its folder.
 */
export const dtvinaVi = [
  itemSpecsVi,
  costingVi,
  customerVi,
  activityVi,
  contractVi,
  overviewVi,
  orderVi,
  outputVi,
  machinesVi,
  qualityVi,
  planVi,
  stockVi,
  filesVi,
  cashVi,
].reduce<Record<string, unknown>>((all, words) => mergeLocale(all, words), own);
