/** Printing by template (`.agents/rules/print.md`): the print screen, the Print templates administration, errors, grants; see `en-US.ts`. */

export const print = {
  button: 'Print',
  // The words the shipped print templates write with `{t(print.sheet.<key>)}` (scripts/print/build-templates.ts); the
  // server reads them out of these files (server/print/sheet-words.ts), so the print follows the language chosen in the print screen.
  sheet: {
    plan: 'Plan',
    yes: 'Yes',
    no: 'No',
    unit: 'Company',
    reportingUnit: 'Reporting company',
    address: 'Address',
    taxId: 'Tax ID',
    number: 'No.',
    status: 'Status',
    stt: 'No.',
    total: 'Total',
    signHint: '(Signature and full name)',
    datePosting: 'Date: {d.postingDate}',
    dateBlank: 'Date: ....../....../............',
    periodAsAt: 'As at {date}',
    periodRange: 'From {from} to {to}',
    datePrinted: 'Prepared on {d.printedAt}',
    internalNote: '(Internal document, not an e-invoice)',
    salesInvoiceTitle: 'SALES INVOICE',
    purchaseInvoiceTitle: 'PURCHASE INVOICE',
    customer: 'Customer',
    supplier: 'Supplier',
    supplierBill: 'Supplier invoice',
    itemName: 'Goods or services',
    uom: 'UOM',
    qty: 'Qty',
    rate: 'Rate',
    amount: 'Amount',
    netTotal: 'Net total',
    taxes: 'Taxes',
    grandTotal: 'Grand total',
    inWords: 'Amount in words',
    terms: 'Terms and conditions',
    buyer: 'Buyer',
    seller: 'Seller',
    preparer: 'Prepared by',
    statementPreparer: 'Prepared by',
    chiefAccountant: 'Chief accountant',
    director: 'Director',
    journalTitle: 'JOURNAL VOUCHER',
    voucherType: 'Voucher type',
    party: 'Party',
    remark: 'Remarks',
    account: 'Account',
    debit: 'Debit',
    credit: 'Credit',
    attached: 'Attached',
    balanceSheetTitle: 'BALANCE SHEET BY ACCOUNT TREE',
    profitAndLossTitle: 'PROFIT AND LOSS STATEMENT BY ACCOUNT TREE',
    cashFlowTitle: 'CASH FLOW STATEMENT BY ACCOUNT TYPE',
    currencyUnit: 'Currency: {d.currencyName}',
    indicator: 'Item',
    postingDate: 'Posting date',
    date: 'Date',
    invoice: 'Invoice',
    dueDate: 'Due date',
    outstanding: 'Outstanding',
    interest: 'Interest',
    overdueDays: 'Days overdue',
    description: 'Description',
    totalOutstanding: 'Total outstanding',
    dunningFee: 'Dunning fee',
    totalInterest: 'Total interest',
    dunningGrandTotal: 'Grand total',
  },
  dialog: {
    titleFor: 'Print {{name}}',
    description:
      'Choose a template, look at the print, then print or download it.',
    template: 'Print template',
    language: 'Print language',
    auto: 'Default template',
    letterhead: 'Print the company header',
    frameTitle: 'Print',
    preparing: 'Preparing the print',
    progress: 'Printed {{done}} of {{total}}',
    drawing: 'Drawing the pages',
    zoom: 'Zoom',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    zoomFit: 'Fit width',
    pageOf: 'Page {{page}} of {{total}}',
    retry: 'Try again',
    print: 'Print',
    downloadPdf: 'Download PDF',
    downloadWord: 'Download Word',
    downloadExcel: 'Download Excel',
    records: '{{count}} documents',
  },
  languages: { 'en-US': 'English', 'vi-VN': 'Tiếng Việt', 'zh-CN': '中文' },
  reports: {
    b01: 'Statement of financial position (B01-DN)',
    b02: 'Income statement (B02-DN)',
    b03: 'Cash flow statement (B03-DN)',
    tt133b01a: 'Statement of financial position (B01a-DNN)',
    tt133b01b: 'Statement of financial position (B01b-DNN)',
    tt133b02: 'Income statement (B02-DNN)',
    tt133b03: 'Cash flow statement (B03-DNN)',
    tt133f01: 'Trial balance (F01-DNN)',
    balanceSheet: 'Balance Sheet',
    profitAndLoss: 'Profit and Loss',
    cashFlow: 'Cash Flow',
  },
  errors: {
    PDF_VIEW_FAILED: 'The print could not be shown: {{reason}}',
    GENERIC:
      'It could not be printed. Try again, and tell an administrator if it keeps failing.',
    NO_TEMPLATE:
      'No print template is turned on for this. An administrator adds one in System settings, Print templates.',
    PRINT_DENIED: 'You may not print.',
    MANAGE_DENIED: 'You may not manage print templates.',
    TEMPLATE_NOT_FOUND: 'That print template was not found.',
    TEMPLATE_INACTIVE: 'That print template is turned off.',
    TEMPLATE_NAME_TAKEN:
      'Another template of this type already has that name. Choose another name.',
    TEMPLATE_IN_USE_AS_DEFAULT:
      'This template is the default. Make another template the default first.',
    TEMPLATE_BUILTIN:
      'A template that ships with the application can be turned off, not deleted.',
    TARGET_UNKNOWN: 'This document type or report has no print templates.',
    TARGET_MISMATCH: 'That condition does not fit this type.',
    FORMAT_MISMATCH:
      'The file is a {{detected}}, but this template is a {{expected}}. A revision keeps the format.',
    FILE_REQUIRED: 'Choose the template file and fill in the name.',
    FILE_TOO_LARGE: 'The file is larger than {{maxMb}} MB.',
    FILE_NOT_OFFICE: 'This is not a Word (.docx) or Excel (.xlsx) file.',
    FILE_CORRUPT: 'The file is damaged or cannot be opened.',
    FILE_UNSAFE:
      'The file holds something unsafe (a macro, an embedded object) or is too large once unpacked.',
    FILE_FORMAT_UNSUPPORTED:
      'Only Word (.docx) and Excel (.xlsx) files are accepted. Save an old .doc or .xls in the new format.',
    TAG_BROKEN:
      'The tag {{tag}} is broken: it is not closed or has a space in it. Write each tag as one piece.',
    TAG_UNKNOWN:
      'The tag {{tag}} is not among the data of this type. The Data tags tab lists the tags you can use.',
    TEMPLATE_RENDER_FAILED:
      'The template could not be filled with data: {{reason}}',
    RECORD_NOT_FOUND: 'The document was not found, or you may not view it.',
    TOO_MANY_RECORDS: 'One print takes at most {{max}} documents.',
    TOO_MANY_LINES:
      'The document has {{count}} lines; one print takes at most {{max}}.',
    NOTHING_TO_PRINT: 'There is nothing to print.',
    CONVERTER_MISSING:
      'The server has no PDF converter (LibreOffice). Tell an administrator.',
    CONVERTER_TIMEOUT:
      'Converting to PDF took too long. Try again in a few minutes.',
    CONVERTER_FAILED: 'It could not be converted to PDF. Check the template.',
    MERGE_MISSING:
      'The server has no tool to join PDFs. Tell an administrator.',
    RUN_NOT_FOUND: 'That print was not found.',
    RUN_NOT_READY: 'The print is not ready yet.',
    REPORT_TOO_LARGE:
      'The report is too large to print at once; it now runs in the background.',
    INVALID_SETTING: 'A value is too long.',
  },
  permissions: {
    section: 'Print templates',
    settings: 'Print templates',
    actions: {
      manage: 'Manage print templates',
      print: 'Print documents and reports',
    },
  },
  admin: {
    title: 'Print templates',
    description:
      'Word and Excel templates for documents and reports, with preview and a default.',
    templatesTab: 'Templates',
    tagsTab: 'Data tags',
    settingsTab: 'Header',
    logTab: 'Log',
    templatesDescription:
      'Each document type or report can have several templates. The default is chosen when printing.',
    tagsDescription:
      'The tags written in a Word or Excel file; the application replaces them with data when printing.',
    settingsDescription:
      'The lines printed under the company name at the top of a print.',
    logDescription:
      "Changes to templates and the header, and every report print. A print of a document is in that document's own log.",
    defaultLanguage: {
      title: 'Default print language',
      none: 'The language of the person printing',
      hint: 'When the document names no language, the print starts in this one. The person can still change it on the print screen.',
    },
    drawer: { title: 'Print template' },
    columns: {
      name: 'Template',
      target: 'Prints',
      format: 'Format',
      state: 'State',
      revision: 'Revision',
      updatedAt: 'Updated',
    },
    formatWord: 'Word',
    formatExcel: 'Excel',
    state: {
      default: 'Default',
      off: 'Off',
      builtin: 'Built in',
      edited: 'Edited',
    },
    revisionNumber: 'Revision {{number}}',
    equals: 'is',
    empty: {
      title: 'No print templates yet',
      description: 'Upload a Word or Excel file with data tags to start.',
    },
    conditionFields: { paymentType: 'Payment type', method: 'Method' },
    conditionValues: {
      receive: 'Receive',
      pay: 'Pay',
      internal: 'Internal transfer',
      indirect: 'Indirect',
      direct: 'Direct',
    },
    upload: {
      open: 'Upload template',
      title: 'Upload a template',
      description:
        'The file is checked and tried on sample data before it is kept.',
      revisionTitle: 'Upload a revision',
      revisionDescription:
        'A new revision of {{name}}. The old one is kept and can be used again.',
      submit: 'Upload',
      revisionSubmit: 'Upload revision',
      target: 'Prints',
      targetPlaceholder: 'Choose a document type or report',
      name: 'Template name',
      descriptionField: 'Description',
      condition: 'Used when',
      conditionHint:
        'The template is chosen by default only for documents that meet this condition.',
      always: 'Every document of this type',
      file: 'Template file',
      fileHint:
        'Word (.docx) or Excel (.xlsx), at most 5 MB. Downloading the original template to edit is the easiest start.',
      choose: 'Choose file',
      note: 'Note on this revision',
      done: 'Template {{name}} added',
      revisionDone: 'A revision of {{name}} was added',
    },
    actions: {
      preview: 'Preview',
      download: 'Download original',
      revise: 'Upload revision',
      makeDefault: 'Make default',
      active: 'Turned on',
      defaultHint:
        'The default cannot be turned off. Make another template the default first.',
      defaultDone: '{{name}} is the default',
      downloadRevision: 'Download',
      delete: 'Delete template',
    },
    revisions: {
      title: 'Revisions',
      current: 'In use',
      use: 'Use this revision',
      useDone: 'Revision {{number}} is in use again',
    },
    delete: {
      title: 'Delete {{name}}?',
      description:
        'Every revision of this template goes with it. Earlier prints are not affected.',
    },
    preview: {
      title: 'Preview',
      description: 'Choose a real document to try {{name}} on.',
      search: 'Search by document number',
      none: 'No documents to try it on yet.',
    },
    tags: {
      tag: 'Tag',
      meaning: 'Meaning',
      example: 'Example',
      copy: 'Copy the tag {{tag}}',
      copied: 'Copied',
      repeats: 'Repeats for each line',
      kinds: {
        text: 'Text',
        number: 'Number',
        date: 'Date',
        boolean: 'Yes or no',
        choice: 'Choice',
      },
    },
    settings: {
      saved: 'Header saved',
      company:
        'The name and tax code come from Accounts Settings: {{name}}, tax code {{taxId}}.',
      noCompany:
        'The company has no details yet. Enter them in Accounts Settings.',
      address: 'Address',
      phone: 'Phone',
      email: 'Email',
      save: 'Save',
    },
    log: {
      empty: 'Nothing has changed yet.',
      time: 'Time',
      actor: 'By',
      action: 'What was done',
      object: 'Object',
      more: 'Show more',
    },
  },
};

/** Audit action names (`audit.actions.print.*`). */
export const auditActions = {
  templateUpload: 'Uploaded a print template',
  templateRevision: "Changed a print template's revision",
  templateUpdate: 'Edited a print template',
  templateDefault: 'Changed the default print template',
  templateActive: 'Turned a print template on or off',
  templateDelete: 'Deleted a print template',
  settingsUpdate: 'Edited the print header',
  render: 'Printed',
};

/** Audit object types (`audit.objectTypes.print.*`) and the module name. */
export const auditObjectTypes = {
  template: 'Print template',
  settings: 'Print header',
  report: 'Report print',
};
export const auditModule = 'Print templates';
