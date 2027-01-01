// Shared by the vi-VN scans: words that may stay English in the Vietnamese UI (owner decision, see .agents/rules/i18n-vi.md).
export const KEEP = new Set(
  `pro thg xls gtgt ncc kh stt tk dm ck dn dnn dnklt dnnklt dnsn cp mh hd th kg vn vi us congty dd mm yyyy hh ss memory redis macro powerpoint options subjects records brand code script scripts host log push delete escape backspace insert home pgup pgdn office online internet safari ios ipados vpn utc mib kb mb gb webp mt libreoffice google microsoft workspace cursor codex claude github copilot postgresql sqlite oidc imap smtp css vapid pgvector config yml yaml vector embedding embeddings backend worker onlineagent gateway frankfurter exchangerate resend mailbox org dev opencode gemini qwen kimi codebuddy qoder goose auggie droid kilo cline factory cli ssh git npm pnpm node redis queue agent coding prompt runner skill skills plugin plugins collection collections migration migrations seed seeds schema schemas endpoint endpoints route routes token tokens webhook webhooks queue queues provider providers lifecycle lifecycles workflow workflows realtime model models api key keys web push user-agent ip nocobase gmail excel pdf word vnd usd eur jpy cny gbp enter ctrl shift alt esc tab csv json xml html url uri id ids sku sql http https oauth oidc smtp imap tls ssl otp qr uuid iso ocr ai llm cpu ram sms email emails sso ldap vat tin mst ok app apps cdn dns redis bullmq postgres postgresql mysql sqlite docx xlsx pptx png jpg jpeg svg gif zip utf pin gl ar ap xlsm www bom ean upc iban swift bic atm pos erp crm tt99 tt200 tt133 tt iv guid json xliff pdf mime api's apis cc bcc re fw fwd ie eg vs etc px hdbh pnk kcs ketoan rerank feishu dingtalk vietcombank btc cn`.split(
    /\s+/,
  ),
);
// Common English function/content words used to detect English sentences or labels.
export const EN = new Set(
  `the a an and or of to in on for with from by at as is are was were be been being this that these those it its you your we our they their he she his her not no yes all any each every some none more most less least new old open close closed save saved cancel cancelled canceled submit submitted draft amend amended delete deleted edit create created update updated add added remove removed select selected search filter filters sort name type status date time amount total balance account accounts payment payments invoice invoices journal entry entries cost center centre company customer customers supplier suppliers item items quantity price rate tax taxes discount currency exchange period fiscal year month day week quarter report reports settings setting default value values field fields table tables list view details detail show hide print export import download upload file files attachment attachments comment comments note notes description title label help error errors warning success failed failure loading please try again retry back next previous page pages first last of rows row column columns today yesterday tomorrow from to between before after during due overdue paid unpaid partly partial pending approved rejected approve reject approval review reviewed assigned assign owner user users role roles permission permissions access group groups unit units head deputy member members email phone address city country state code number series prefix suffix reference remarks remark terms condition conditions letter letters dunning reminder reminders level levels interest rate fee fees charge charges outstanding overdue receivable payable receivables payables ledger general trial profit loss income expense expenses asset assets liability liabilities equity capital revenue sales purchase purchases stock warehouse inventory material materials order orders quotation quotations delivery receipt receipts return returns credit debit note notes voucher vouchers bank cash cheque check reconciliation reconcile transaction transactions transfer transfers allocation allocate unallocated advance advances write off writeoff round rounding difference gain unrealized realized revaluation depreciation schedule schedules book books value opening closing starting ending start end begin finish complete completed done active inactive enabled disabled enable disable yes no true false none other others custom standard automatic manual auto manually mandatory required optional only within without using used use based against per via into onto upon over under above below between among about hours minutes seconds ago just now recently recent older newer latest oldest greater less than equal equals contains starts ends empty blank unknown undefined invalid valid must should cannot can't won't don't doesn't isn't aren't wasn't weren't hasn't haven't couldn't wouldn't shouldn't who what when where why how which whose whom will would could may might shall has have had do does did get got set sets put make made take taken give given see seen look found find missing exist exists existing already still also even just only both either neither whether if then else unless until while since because although though however therefore thus hence so such very much many few several other another same different similar like unlike than too enough`.split(
    /\s+/,
  ),
);

// A pure-ASCII word is Vietnamese-shaped when it fits Vietnamese syllable structure; anything else (f j w z, final d l r s k b f g x...) is English.
const VN =
  /^(ngh|ng|gh|nh|ph|th|tr|ch|kh|gi|qu|[bcdghklmnpqrstvx])?[aeiouy]+(c|ch|m|n|ng|nh|p|t)?$/;
export function isEnglish(w) {
  // eslint-disable-next-line no-control-regex -- the range is the ASCII block
  if (w.length < 2 || /[^\x00-\x7f]/.test(w) || KEEP.has(w)) return false;
  if (!VN.test(w)) return true;
  return false;
}

// Product, format and file names that are English by nature; removed before the words are checked.
const NAMES = [
  'DT Vina ERP',
  'DT Vina',
  // The scan of the components drops words in capitals first, so "DT Vina ERP" reaches it as "Vina".
  'Vina',
  // Barcode standards are names, and '02/TNDN', '06-VT' are the circulars' own form numbers.
  'GS1',
  'GTIN',
  'ISBN',
  'ISSN',
  'JAN',
  'PZN',
  '02/TNDN',
  '06-VT',
  'Superbase',
  'Superb ERP',
  'NocoBase Core',
  'NocoBase Pro',
  'mail.providers',
  'Office Open XML',
  'Office Online',
  'User-Agent',
  'Claude Code',
  'exchangerate.host',
  'frankfurter.dev',
  'English',
  'Cr/Dr',
  'Deposit/Withdrawal',
  'Open Graph',
  // A key, like Enter and Esc.
  'Caps Lock',
  // What Google's console calls them: the person looks for these words there.
  'Google Cloud Console',
  'OAuth client ID',
  'Client ID',
  'Client secret',
  // The tags of the company a Word print template takes, typed as they are.
  'company.name, taxId, address, phone, email, website',
];
/** The English words of a piece of text, for the scans: placeholders, product names and kept terms removed. */
export function englishWordsOf(text) {
  let t = String(text).replace(/\{\{[^}]*\}\}|\{[^}\s]*\}|<[^>]+>/g, ' ');
  for (const n of NAMES) t = t.split(n).join(' ');
  const words = (t.match(/\p{L}+/gu) ?? []).map((w) => w.toLowerCase());
  return [
    ...new Set(
      words.filter(
        (w) => !KEEP.has(w) && (isEnglish(w) || (w.length >= 4 && EN.has(w))),
      ),
    ),
  ];
}
