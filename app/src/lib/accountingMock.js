/* ============================================================
   محرك المحاسبة — نسخة الديمو
   نفس قواعد ملف sql/70_accounting_core.sql بالظبط، بس في الذاكرة:
     - مدين = دائن قبل الترحيل
     - المرحّل مبيتعدلش ومبيتحذفش (بيتعكس)
     - فترة مقفولة مبيتسجلش فيها قيد
     - ترقيم تلقائي لكل يومية في السنة
   في النسخة الحقيقية الشاشات بتنده نفس الأسماء على دوال القاعدة (rpc).
   ============================================================ */

export const CHART = [
  ['1', 'الأصول', 'asset', 'debit', null, false],
  ['11', 'الأصول الثابتة', 'asset', 'debit', '1', false],
  ['1101', 'معدات وآلات (حفارات، لوادر، مولدات)', 'asset', 'debit', '11', true],
  ['1102', 'سيارات ووسائل نقل', 'asset', 'debit', '11', true],
  ['1103', 'أثاث وأجهزة مكتبية', 'asset', 'debit', '11', true],
  ['1105', 'مجمع إهلاك المعدات', 'asset', 'credit', '11', true],
  ['1106', 'مجمع إهلاك السيارات والأثاث', 'asset', 'credit', '11', true],
  ['12', 'المخزون', 'asset', 'debit', '1', false],
  ['1201', 'مخزون السولار', 'asset', 'debit', '12', true],
  ['1202', 'مخزون قطع غيار', 'asset', 'debit', '12', true],
  ['1203', 'مخزون مواد وتوريدات', 'asset', 'debit', '12', true],
  ['13', 'المدينون والعملاء', 'asset', 'debit', '1', false],
  ['1301', 'عملاء — مقاولات', 'asset', 'debit', '13', true],
  ['1302', 'عملاء — توريدات', 'asset', 'debit', '13', true],
  ['1303', 'شيكات تحت التحصيل', 'asset', 'debit', '13', true],
  ['1304', 'دفعات مقدمة للموردين', 'asset', 'debit', '13', true],
  ['1305', 'سلف وعهد العاملين', 'asset', 'debit', '13', true],
  ['14', 'النقدية والبنوك', 'asset', 'debit', '1', false],
  ['1401', 'الخزنة الرئيسية', 'asset', 'debit', '14', true],
  ['1402', 'خزنة الموقع', 'asset', 'debit', '14', true],
  ['1403', 'بنك مصر — حساب جاري', 'asset', 'debit', '14', true],
  ['2', 'الخصوم', 'liability', 'credit', null, false],
  ['21', 'الدائنون والموردون', 'liability', 'credit', '2', false],
  ['2101', 'موردون — معدات وتشغيل', 'liability', 'credit', '21', true],
  ['2102', 'موردون — توريدات ومواد', 'liability', 'credit', '21', true],
  ['2103', 'أوراق دفع (شيكات صادرة)', 'liability', 'credit', '21', true],
  ['2104', 'دفعات مقدمة من العملاء', 'liability', 'credit', '21', true],
  ['22', 'الضرائب والتأمينات', 'liability', 'credit', '2', false],
  ['2201', 'ضريبة خصم وإضافة مستحقة', 'liability', 'credit', '22', true],
  ['2202', 'ضريبة قيمة مضافة — مبيعات', 'liability', 'credit', '22', true],
  ['2203', 'التأمينات الاجتماعية', 'liability', 'credit', '22', true],
  ['2204', 'ضريبة كسب عمل (رواتب)', 'liability', 'credit', '22', true],
  ['23', 'مصروفات مستحقة', 'liability', 'credit', '2', false],
  ['2301', 'رواتب مستحقة', 'liability', 'credit', '23', true],
  ['2302', 'إيجارات مستحقة', 'liability', 'credit', '23', true],
  ['2401', 'قروض وتسهيلات بنكية', 'liability', 'credit', '2', true],
  ['3', 'حقوق الملكية', 'equity', 'credit', null, false],
  ['3101', 'رأس المال', 'equity', 'credit', '3', true],
  ['3102', 'مسحوبات المالك', 'equity', 'debit', '3', true],
  ['3201', 'أرباح محتجزة (سنوات سابقة)', 'equity', 'credit', '3', true],
  ['3202', 'نتيجة أعمال السنة الحالية', 'equity', 'credit', '3', true],
  ['4', 'الإيرادات', 'revenue', 'credit', null, false],
  ['41', 'إيرادات التشغيل', 'revenue', 'credit', '4', false],
  ['4101', 'إيراد تشغيل معدات (ساعات / نقلات)', 'revenue', 'credit', '41', true],
  ['4102', 'إيراد نقل ولوادر', 'revenue', 'credit', '41', true],
  ['4103', 'إيراد عربيات مياه', 'revenue', 'credit', '41', true],
  ['4104', 'إيراد توريدات', 'revenue', 'credit', '41', true],
  ['4201', 'أرباح بيع أصول', 'revenue', 'credit', '4', true],
  ['4202', 'إيرادات متنوعة', 'revenue', 'credit', '4', true],
  ['5', 'المصروفات', 'expense', 'debit', null, false],
  ['51', 'تكاليف التشغيل المباشرة', 'expense', 'debit', '5', false],
  ['5101', 'تكلفة تشغيل معدات — موردين', 'expense', 'debit', '51', true],
  ['5102', 'تكلفة سولار ووقود', 'expense', 'debit', '51', true],
  ['5103', 'صيانة وقطع غيار', 'expense', 'debit', '51', true],
  ['5104', 'عمالة مباشرة (يوميات ومشال)', 'expense', 'debit', '51', true],
  ['5105', 'نقل خارجي ومعدات مستأجرة', 'expense', 'debit', '51', true],
  ['52', 'مصروفات إدارية وعمومية', 'expense', 'debit', '5', false],
  ['5201', 'رواتب وأجور إدارية', 'expense', 'debit', '52', true],
  ['5202', 'إيجارات', 'expense', 'debit', '52', true],
  ['5203', 'كهرباء ومياه واتصالات', 'expense', 'debit', '52', true],
  ['5204', 'مصروفات مكتبية ونقل وانتقالات', 'expense', 'debit', '52', true],
  ['5205', 'أتعاب مهنية (محاسب / محامي)', 'expense', 'debit', '52', true],
  ['5206', 'تأمينات ورسوم حكومية', 'expense', 'debit', '52', true],
  ['53', 'مصروفات غير مباشرة', 'expense', 'debit', '5', false],
  ['5301', 'إهلاك أصول ثابتة', 'expense', 'debit', '53', true],
  ['5302', 'فوائد وعمولات بنكية', 'expense', 'debit', '53', true],
  ['5303', 'فروق جرد وتسويات', 'expense', 'debit', '53', true],
  ['5304', 'مصروفات متنوعة', 'expense', 'debit', '53', true],
  ['54', 'ضريبة الدخل', 'expense', 'debit', '5', false],
  ['5401', 'ضريبة دخل الشركة', 'expense', 'debit', '54', true],
  ['6', 'حسابات نظامية', 'system', 'debit', null, false],
  ['6101', 'حساب وسيط — ترحيل المستندات', 'system', 'debit', '6', true],
  ['6201', 'قيد افتتاحي (حساب مقابل)', 'system', 'debit', '6', true],
]

export const JOURNALS = [
  ['OPR', 'عمليات التشغيل', 'operations', '5101', '2101'],
  ['PUR', 'المشتريات والتوريدات', 'purchase', '1203', '2102'],
  ['SAL', 'المبيعات والمستخلصات', 'sale', '1301', '4101'],
  ['TRS', 'الخزنة', 'cash', '1401', null],
  ['BNK', 'البنك', 'bank', '1403', null],
  ['MSC', 'قيود متنوعة وتسويات', 'misc', null, null],
  ['OPN', 'قيود الافتتاح', 'opening', null, null],
]

const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0)
const money = (x) => Math.round(num(x) * 100) / 100
const pad4 = (n) => String(n).padStart(4, '0')

/* تاريخ اليوم في الديمو (بعد ما بيتزحزح) */
function todayISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function isoOf(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00')
  d.setDate(d.getDate() + n)
  return isoOf(d)
}

/* ---------- البذرة: دليل + يوميات + سنة + قيود تجريبية ---------- */
import { getMode } from './demoMode'
import { backfill } from './demoPosting'
let seeded = false
export function ensureSeed(table) {
  if (seeded) return
  seeded = true
  ensureSeedInner(table)
  if (getMode() === 'entries') backfill(table)
}
function ensureSeedInner(table) {
  const accounts = table('accounts')
  if (accounts.length === 0) {
    CHART.forEach(([code, name, kind, side, parent, postable]) => {
      accounts.push({ id: accounts.length + 1, code, name, kind, normal_side: side, parent_code: parent, is_postable: postable, is_active: true })
    })
  }
  const journals = table('journals')
  if (journals.length === 0) {
    JOURNALS.forEach(([code, name, kind, dd, dc]) => {
      journals.push({ id: journals.length + 1, code, name, kind, default_debit_code: dd, default_credit_code: dc, is_active: true })
    })
  }
  const years = table('fiscal_years')
  const year = new Date().getFullYear()
  if (years.length === 0) {
    years.push({ id: 1, year, start_date: `${year}-01-01`, end_date: `${year}-12-31`, status: 'open' })
    const periods = table('fiscal_periods')
    for (let m = 1; m <= 12; m += 1) {
      const start = `${year}-${String(m).padStart(2, '0')}-01`
      const end = isoOf(new Date(year, m, 0))
      periods.push({ id: m, fiscal_year_id: 1, seq: m, start_date: start, end_date: end, status: 'open' })
    }
  }
  const entries = table('journal_entries')
  if (entries.length === 0) seedEntries(table, year)
  // صف تجريبي في قائمة «محتاجة مراجعة» عشان الشاشة تبان في الديمو
  const outbox = table('accounting_outbox')
  if (outbox.length === 0) {
    outbox.push({
      id: 1, doc_type: 'operation', doc_id: 12, status: 'needs_review',
      error: 'قواعد الترحيل لنوع operation لم تُضبط بعد', attempts: 2,
      created_at: new Date().toISOString(), processed_at: new Date().toISOString(),
    })
  }
}

/* قيود تجريبية متوازنة: افتتاحي + شهر تشغيل + دفعات + مستخلص + تحصيل */
function seedEntries(table, year) {
  const jr = (code) => table('journals').find((j) => j.code === code).id
  const base = `${year}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`
  const rows = [
    // قيد افتتاحي مطابق لشاشة «الأرصدة الافتتاحية» بالظبط (نفس الأرقام اللي الشاشة بتقترحها)
    ['OPN', base, 'الأرصدة الافتتاحية', [
      ['1101', 'أصول ثابتة — معدات', 3180000, 0],
      ['1401', 'الخزنة الرئيسية', 250000, 0],
      ['1403', 'بنك مصر', 820000, 0],
      ['1301', 'عملاء — مقاولات', 57000, 0],
      ['1201', 'مخزون السولار', 300000, 0],
      ['2101', 'موردون — معدات وتشغيل', 0, 41800],
      ['3101', 'رأس المال', 0, 4565200],
    ]],
    ['OPR', addDays(base, 3), 'تشغيل حفار PC200 — 240 ساعة — مؤسسة الأمل', [
      ['5101', 'تشغيل حفار PC200', 97000, 0],
      ['2101', 'مؤسسة الأمل للمعدات', 0, 97000],
    ]],
    ['OPR', addDays(base, 6), 'تشغيل لودر 950 — 160 ساعة — شركة النور', [
      ['5101', 'تشغيل لودر 950', 68000, 0],
      ['2101', 'شركة النور للنقل', 0, 68000],
    ]],
    ['TRS', addDays(base, 8), 'دفعة لمؤسسة الأمل — تحويل بنكي', [
      ['2101', 'مؤسسة الأمل للمعدات', 150000, 0],
      ['1403', 'بنك مصر', 0, 150000],
    ]],
    ['SAL', addDays(base, 10), 'مستخلص توريدات — مجموعة الدلتا للتعمير', [
      ['1301', 'مجموعة الدلتا للتعمير', 264000, 0],
      ['4104', 'إيراد توريدات', 0, 231578.95],
      ['2202', 'ضريبة قيمة مضافة 14%', 0, 32421.05],
    ]],
    ['TRS', addDays(base, 12), 'تحصيل من شركة النيل للإنشاءات — إيصال 4471', [
      ['1401', 'الخزنة الرئيسية', 150000, 0],
      ['1301', 'شركة النيل للإنشاءات', 0, 150000],
    ]],
    ['MSC', addDays(base, 14), 'إهلاك شهر — معدات', [
      ['5301', 'إهلاك أصول ثابتة', 20000, 0],
      ['1105', 'مجمع إهلاك المعدات', 0, 20000],
    ]],
  ]
  const auto = getMode() === 'entries'
  rows.forEach(([jcode, date, desc, lines], idx) => {
    if (auto && ['OPR', 'SAL', 'TRS'].includes(jcode)) return
    const id = table('journal_entries').length + 1
    table('journal_entries').push({
      id, journal_id: jr(jcode), entry_no: `${jcode}-${year}-${pad4(idx + 1)}`, entry_date: date,
      description: desc, status: 'posted', source_type: jcode === 'OPN' ? 'opening' : 'manual', source_id: null,
      amount: money(lines.reduce((t, l) => t + num(l[2]), 0)),
      posted_at: date + 'T10:00:00Z', created_at: date + 'T09:00:00Z',
    })
    lines.forEach((l, i) => {
      table('journal_lines').push({
        id: table('journal_lines').length + 1, entry_id: id, line_no: i + 1,
        account_code: l[0], description: l[1], debit: money(l[2]), credit: money(l[3]),
        cost_center: l[0].startsWith('5') || l[0].startsWith('4') ? 'موقع العين السخنة' : null,
      })
    })
  })
}

/* ---------- أدوات ---------- */
function periodOf(table, date) {
  return table('fiscal_periods').find((p) => date >= p.start_date && date <= p.end_date) || null
}
function linesOf(table, entryId) {
  return table('journal_lines').filter((l) => l.entry_id === entryId).sort((a, b) => a.line_no - b.line_no)
}
function totalsOf(table, entryId) {
  const ls = linesOf(table, entryId)
  return { debit: money(ls.reduce((s, l) => s + num(l.debit), 0)), credit: money(ls.reduce((s, l) => s + num(l.credit), 0)), count: ls.length }
}
function nextNo(table, journalId, date) {
  const j = table('journals').find((x) => x.id === Number(journalId))
  const y = String(date).slice(0, 4)
  const same = table('journal_entries').filter((e) => e.journal_id === Number(journalId) && String(e.entry_no || '').startsWith(`${j.code}-${y}-`))
  const max = same.reduce((m, e) => Math.max(m, Number(String(e.entry_no).slice(-4)) || 0), 0)
  return `${j.code}-${y}-${pad4(max + 1)}`
}

/* ---------- العمليات ---------- */
export function saveEntry(table, args) {
  const date = args.p_entry_date
  const p = periodOf(table, date)
  if (!p) return { __error: 'التاريخ مش جوه أي سنة مالية' }
  if (p.status === 'closed') return { __error: `الفترة ${p.start_date.slice(0, 7)} مقفولة — لا يُسمح بقيد جديد بتاريخ ${date}` }
  const lines = (args.p_lines || []).filter((l) => l.account_code && (num(l.debit) > 0 || num(l.credit) > 0))
  if (lines.length < 2) return { __error: 'القيد يحتاج سطرين على الأقل' }
  const bad = lines.find((l) => num(l.debit) > 0 && num(l.credit) > 0)
  if (bad) return { __error: 'السطر الواحد إما مدين أو دائن — لا الاثنان' }
  const d = money(lines.reduce((s, l) => s + num(l.debit), 0))
  const c = money(lines.reduce((s, l) => s + num(l.credit), 0))
  if (d !== c) return { __error: `القيد غير متوازن: مدين ${d} / دائن ${c}` }
  const entry = {
    id: table('journal_entries').length + 1,
    journal_id: Number(args.p_journal_id), entry_no: null, entry_date: date,
    description: args.p_description || '', status: 'draft', source_type: args.p_source_type || 'manual',
    source_id: args.p_source_id || null, created_at: new Date().toISOString(),
    amount: money(lines.reduce((t, l) => t + num(l.debit), 0)),
  }
  table('journal_entries').push(entry)
  lines.forEach((l, i) => {
    table('journal_lines').push({
      id: table('journal_lines').length + 1, entry_id: entry.id, line_no: i + 1,
      account_code: l.account_code, description: l.description || entry.description,
      debit: money(l.debit), credit: money(l.credit), cost_center: l.cost_center || null,
      party_type: l.party_type || null, party_id: l.party_id || null,
    })
  })
  if (args.p_post) return postEntry(table, { p_entry: entry.id })
  return entry
}

export function postEntry(table, args) {
  const e = table('journal_entries').find((x) => x.id === Number(args.p_entry))
  if (!e) return { __error: 'القيد غير موجود' }
  if (e.status !== 'draft') return { __error: 'القيد ليس مسودة' }
  const p = periodOf(table, e.entry_date)
  if (!p || p.status === 'closed') return { __error: 'الفترة مقفولة أو غير موجودة' }
  const t = totalsOf(table, e.id)
  if (!t.count) return { __error: 'القيد بلا سطور' }
  if (t.debit !== t.credit) return { __error: `القيد غير متوازن: مدين ${t.debit} / دائن ${t.credit}` }
  if (t.debit === 0) return { __error: 'قيد بقيمة صفر' }
  e.status = 'posted'
  e.entry_no = e.entry_no || nextNo(table, e.journal_id, e.entry_date)
  e.posted_at = new Date().toISOString()
  return e
}

export function reverseEntry(table, args) {
  const e = table('journal_entries').find((x) => x.id === Number(args.p_entry))
  if (!e || e.status !== 'posted') return { __error: 'القيد العكسي لقيد مرحَّل فقط' }
  if (table('journal_entries').some((x) => x.reversal_of === e.id)) return { __error: `القيد ${e.entry_no} اتعمله عكس قبل كده` }
  const date = args.p_date || todayISO()
  const p = periodOf(table, date)
  if (!p || p.status === 'closed') return { __error: 'تاريخ القيد العكسي داخل فترة مقفولة' }
  const id = table('journal_entries').length + 1
  const rev = {
    id, journal_id: e.journal_id, entry_no: null, entry_date: date,
    description: `عكس القيد ${e.entry_no}${args.p_reason ? ' — ' + args.p_reason : ''}`,
    status: 'draft', source_type: e.source_type, source_id: e.source_id, reversal_of: e.id,
    created_at: new Date().toISOString(),
  }
  table('journal_entries').push(rev)
  linesOf(table, e.id).forEach((l, i) => {
    table('journal_lines').push({
      id: table('journal_lines').length + 1, entry_id: rev.id, line_no: i + 1,
      account_code: l.account_code, description: l.description, debit: num(l.credit), credit: num(l.debit),
      cost_center: l.cost_center, party_type: l.party_type, party_id: l.party_id,
    })
  })
  const posted = postEntry(table, { p_entry: rev.id })
  if (posted.__error) return posted
  // القيد الأصلي بيفضل مرحّل، والعكسي بيتسجل جنبه — الاتنين في الدفتر فبيتلاغوا (زي أي دفتر أستاذ)
  return posted
}

export function closePeriod(table, args) {
  const p = table('fiscal_periods').find((x) => x.id === Number(args.p_period))
  if (!p) return { __error: 'الفترة غير موجودة' }
  const drafts = table('journal_entries').filter((e) => e.status === 'draft' && e.entry_date >= p.start_date && e.entry_date <= p.end_date)
  if (drafts.length) return { __error: `يوجد ${drafts.length} قيد مسودة في الفترة — رحّلها أو احذفها أولًا` }
  p.status = 'closed'
  p.closed_at = new Date().toISOString()
  return p
}

export function reopenPeriod(table, args) {
  const p = table('fiscal_periods').find((x) => x.id === Number(args.p_period))
  if (!p) return { __error: 'الفترة غير موجودة' }
  p.status = 'open'
  p.closed_at = null
  return p
}

/* ---------- التقارير ---------- */
export function chartWithBalances(table) {
  const accounts = table('accounts').slice().sort((a, b) => a.code.localeCompare(b.code))
  const posted = table('journal_entries').filter((e) => e.status === 'posted').map((e) => e.id)
  const lines = table('journal_lines').filter((l) => posted.includes(l.entry_id))
  return accounts.map((a) => {
    const mine = lines.filter((l) => l.account_code === a.code)
    const d = mine.reduce((s, l) => s + num(l.debit), 0)
    const c = mine.reduce((s, l) => s + num(l.credit), 0)
    const own = money(d - c)
    const kids = accounts.filter((k) => k.parent_code === a.code)
    let bal = own
    if (!a.is_postable) {
      const stack = [...kids]
      let sum = 0
      while (stack.length) {
        const k = stack.pop()
        const kl = lines.filter((l) => l.account_code === k.code)
        sum += kl.reduce((s, l) => s + num(l.debit) - num(l.credit), 0)
        accounts.filter((z) => z.parent_code === k.code).forEach((z) => stack.push(z))
      }
      bal = money(sum)
    }
    return { ...a, debit: money(d), credit: money(c), balance: bal }
  })
}

export function trialBalance(table, from, to) {
  const rows = chartWithBalances(table)
  const posted = table('journal_entries').filter((e) => e.status === 'posted')
  const inRange = new Set(posted.filter((e) => e.entry_date >= from && e.entry_date <= to).map((e) => e.id))
  const before = new Set(posted.filter((e) => e.entry_date < from).map((e) => e.id))
  return rows.filter((r) => r.is_postable).map((r) => {
    const ls = table('journal_lines').filter((l) => l.account_code === r.code)
    const sum = (ids, side) => money(ls.filter((l) => ids.has(l.entry_id)).reduce((s, l) => s + num(l[side]), 0))
    const od = sum(before, 'debit'), oc = sum(before, 'credit')
    const d = sum(inRange, 'debit'), c = sum(inRange, 'credit')
    return {
      code: r.code, name: r.name, kind: r.kind,
      opening_debit: money(Math.max(od - oc, 0)), opening_credit: money(Math.max(oc - od, 0)),
      debit: d, credit: c,
      closing_debit: money(Math.max(od - oc + d - c, 0)), closing_credit: money(Math.max(oc - od + c - d, 0)),
    }
  })
}

export function ledger(table, account, from, to) {
  const posted = new Set(table('journal_entries').filter((e) => e.status === 'posted').map((e) => e.id))
  const all = table('journal_lines').filter((l) => l.account_code === account && posted.has(l.entry_id))
  const withEntry = all.map((l) => ({ ...l, entry: table('journal_entries').find((e) => e.id === l.entry_id) }))
    .sort((a, b) => (a.entry.entry_date === b.entry.entry_date ? a.entry.id - b.entry.id || a.line_no - b.line_no : a.entry.entry_date < b.entry.entry_date ? -1 : 1))
  const opening = money(withEntry.filter((x) => x.entry.entry_date < from).reduce((s, l) => s + num(l.debit) - num(l.credit), 0))
  let run = opening
  const rows = withEntry.filter((x) => x.entry.entry_date >= from && x.entry.entry_date <= to).map((l) => {
    run = money(run + num(l.debit) - num(l.credit))
    return {
      entry_id: l.entry.id, entry_no: l.entry.entry_no, entry_date: l.entry.entry_date,
      description: l.description || l.entry.description, debit: num(l.debit), credit: num(l.credit),
      balance: run, cost_center: l.cost_center, party_type: l.party_type, party_id: l.party_id,
    }
  })
  return { opening, rows, closing: run }
}


/* مطابقة الخزائن مع دفتر اليومية — نفس acc_money_account_balances() في sql/70 */
export function moneyAccountBalances(table) {
  const mv = {}
  table('money_movements').filter((m) => m.is_active !== false).forEach((m) => {
    const k = String(m.account_id)
    mv[k] = num(mv[k]) + (m.direction === 'in' ? num(m.amount) : -num(m.amount))
  })
  // الدفعات اللي خرجت من الخزنة/البنك (عمليات «سلفة» مربوطة بحساب) بتتخصم زي treasury_summary
  const pay = {}
  table('operations').filter((o) => o.is_active !== false && o.operation_type === 'سلفة').forEach((o) => {
    const src = table('operation_money_source').find((s) => String(s.operation_id) === String(o.id))
    const k = src ? String(src.account_id) : (String((table('money_accounts')[0] || {}).id) || 'none')
    pay[k] = num(pay[k]) + num(o.advance_amount)
  })
  const posted = new Set(table('journal_entries').filter((e) => e.status === 'posted').map((e) => e.id))
  const gl = {}
  table('journal_lines').filter((l) => posted.has(l.entry_id)).forEach((l) => {
    gl[l.account_code] = num(gl[l.account_code]) + num(l.debit) - num(l.credit)
  })
  return table('money_accounts').map((a) => {
    const book = money(num(a.opening_balance) + num(mv[String(a.id)]) - num(pay[String(a.id)]))
    const bookGl = a.account_code ? money(gl[a.account_code]) : 0
    return {
      id: a.id, name: a.name, kind: a.kind, account_code: a.account_code || null,
      book_balance: book, gl_balance: bookGl, diff: money(book - bookGl),
    }
  })
}


export function incomeStatement(table, from, to) {
  const posted = new Set(table('journal_entries').filter((e) => e.status === 'posted' && e.entry_date >= from && e.entry_date <= to).map((e) => e.id))
  const lines = table('journal_lines').filter((l) => posted.has(l.entry_id))
  return table('accounts').filter((a) => a.is_postable && (a.kind === 'revenue' || a.kind === 'expense')).sort((a, b) => a.code.localeCompare(b.code)).map((a) => {
    const mine = lines.filter((l) => l.account_code === a.code)
    const d = mine.reduce((t, l) => t + num(l.debit), 0), c = mine.reduce((t, l) => t + num(l.credit), 0)
    return { section: a.kind, code: a.code, name: a.name, amount: money(a.kind === 'revenue' ? c - d : d - c) }
  })
}

export function balanceSheet(table, asOf) {
  const posted = new Set(table('journal_entries').filter((e) => e.status === 'posted' && e.entry_date <= asOf).map((e) => e.id))
  const lines = table('journal_lines').filter((l) => posted.has(l.entry_id))
  const out = []
  let resultNet = 0
  table('accounts').filter((a) => a.is_postable).sort((a, b) => a.code.localeCompare(b.code)).forEach((a) => {
    const net = lines.filter((l) => l.account_code === a.code).reduce((t, l) => t + num(l.debit) - num(l.credit), 0)
    if (a.kind === 'revenue' || a.kind === 'expense') { resultNet += net; return }
    if (net !== 0) out.push({ section: a.kind, code: a.code, name: a.name, amount: money(a.kind === 'asset' ? net : -net) })
  })
  out.push({ section: 'result', code: '—', name: 'نتيجة الأعمال لحد التاريخ (قبل قفل السنة)', amount: money(-resultNet) })
  return out
}


/* ---------- الأرصدة الافتتاحية (نفس acc_opening_suggestions / acc_import_opening) ---------- */
export function openingSuggestions(table) {
  const out = []
  table('suppliers').forEach((s) => {
    if (num(s.opening_balance)) out.push({ sort_key: 1, account_code: '2101', label: 'رصيد افتتاحي — ' + s.name, party_type: 'supplier', party_id: s.id, debit: 0, credit: money(s.opening_balance) })
  })
  table('money_accounts').forEach((a) => {
    if (num(a.opening_balance) && a.is_active !== false) out.push({ sort_key: 2, account_code: a.account_code || (a.kind === 'bank' ? '1403' : '1401'), label: 'رصيد افتتاحي — ' + a.name, party_type: null, party_id: a.id, debit: Math.max(money(a.opening_balance), 0), credit: Math.max(-money(a.opening_balance), 0) })
  })
  table('client_opening_money').forEach((m) => {
    const c = table('clients').find((x) => x.id === m.client_id)
    if (num(m.amount) && c) out.push({ sort_key: 3, account_code: m.kind === 'supply' ? '1302' : '1301', label: 'رصيد افتتاحي — ' + c.name + ' (' + (m.kind === 'supply' ? 'توريدات' : 'معدات') + ')', party_type: 'client', party_id: c.id, debit: Math.max(money(m.amount), 0), credit: Math.max(-money(m.amount), 0) })
  })
  const fuel = table('fuel_stock_movements').filter((f) => f.kind === 'opening' && f.is_active !== false).reduce((s, f) => s + num(f.liters) * num(f.unit_price), 0)
  if (fuel) out.push({ sort_key: 4, account_code: '1201', label: 'رصيد افتتاحي — مخزون السولار', party_type: null, party_id: null, debit: money(fuel), credit: 0 })
  // الديمو بس: أصل ثابت + رأس المال، عشان الجدول يطابق القيد الافتتاحي الموجود في العرض
  const debit = out.reduce((s, r) => s + num(r.debit), 0)
  const credit = out.reduce((s, r) => s + num(r.credit), 0)
  out.push({ sort_key: 0, account_code: '1101', label: 'رصيد افتتاحي — أصول ثابتة (معدات)', party_type: null, party_id: null, debit: 3180000, credit: 0 })
  out.push({ sort_key: 5, account_code: '3101', label: 'رصيد افتتاحي — رأس المال', party_type: null, party_id: null, debit: 0, credit: money(debit + 3180000 - credit) })
  return out.sort((a, b) => a.sort_key - b.sort_key || String(a.label).localeCompare(String(b.label)))
}

export function openingStatus(table) {
  const e = table('journal_entries').filter((x) => x.source_type === 'opening' && x.status === 'posted').pop()
  if (!e) return { done: false }
  const t = totalsOf(table, e.id)
  return { done: true, entry_id: e.id, entry_no: e.entry_no, date: e.entry_date, lines: t.count, debit: t.debit, credit: t.credit }
}

export function importOpening(table, args) {
  const lines = (args.p_lines || []).filter((l) => l.account_code && (num(l.debit) > 0 || num(l.credit) > 0))
  if (!lines.length) return { __error: 'مفيش سطور فيها مبالغ' }
  const old = table('journal_entries').filter((e) => e.source_type === 'opening' && e.status === 'posted').pop()
  if (old) {
    if (!args.p_replace) return { __error: 'القيود الافتتاحية اتسجلت قبل كده (قيد ' + old.entry_no + '). علّم على «استبدال».' }
    reverseEntry(table, { p_entry: old.id })
  }
  const td = money(lines.reduce((s, l) => s + num(l.debit), 0))
  const tc = money(lines.reduce((s, l) => s + num(l.credit), 0))
  const diff = money(td - tc)
  const all = lines.map((l) => ({ account_code: l.account_code, debit: num(l.debit), credit: num(l.credit), description: l.description || 'رصيد افتتاحي', party_type: l.party_type, party_id: l.party_id }))
  if (diff > 0.004) all.push({ account_code: '6201', credit: diff, description: 'قيد افتتاحي (حساب مقابل)' })
  else if (diff < -0.004) all.push({ account_code: '6201', debit: -diff, description: 'قيد افتتاحي (حساب مقابل)' })
  const j = table('journals').find((x) => x.code === 'OPN')
  const e = saveEntry(table, { p_journal_id: j.id, p_entry_date: args.p_date, p_description: 'الأرصدة الافتتاحية', p_lines: all, p_source_type: 'opening', p_post: true })
  if (e.__error) return e
  return { entry_id: e.id, entry_no: e.entry_no, date: e.entry_date, lines: lines.length, total_debit: td, total_credit: tc, difference: diff }
}

/* ---------- المطابقة المحفوظة (نفس acc_reconciliation_*) ---------- */
export function reconSave(table, args) {
  const bal = moneyAccountBalances(table).find((r) => String(r.id) === String(args.p_account))
  if (!bal) return { __error: 'الخزنة/البنك غير موجود' }
  const diff = money(num(bal.book_balance) - num(args.p_statement_closing))
  const list = table('acc_reconciliations')
  const ex = list.find((r) => String(r.account_id) === String(args.p_account) && r.period_from === args.p_from && r.period_to === args.p_to)
  const row = {
    id: ex ? ex.id : list.length + 1, account_id: args.p_account, account_name: bal.name,
    period_from: args.p_from, period_to: args.p_to, statement_opening: args.p_statement_opening ?? null,
    statement_closing: money(args.p_statement_closing), book_balance: num(bal.book_balance),
    gl_balance: bal.account_code ? num(bal.gl_balance) : null, diff, status: 'saved',
    note: args.p_note || null, created_at: new Date().toISOString(),
  }
  if (ex) Object.assign(ex, row); else list.push(row)
  return { id: row.id, account_id: row.account_id, book_balance: row.book_balance, gl_balance: row.gl_balance, diff, status: 'saved', period_to: row.period_to }
}

export function reconList(table, args) {
  let rows = table('acc_reconciliations').slice()
  if (args.p_account) rows = rows.filter((r) => String(r.account_id) === String(args.p_account))
  return rows.sort((a, b) => (a.period_to === b.period_to ? b.id - a.id : a.period_to < b.period_to ? 1 : -1)).slice(0, args.p_limit || 100)
}

/* ---------- الواجهة اللي الشاشات بتكلمها (نفس أسماء دوال القاعدة) ---------- */
export function accRpc(name, args, table) {
  ensureSeed(table)
  switch (name) {
    case 'acc_chart': return chartWithBalances(table)
    case 'acc_income_statement': return incomeStatement(table, args.p_from, args.p_to)
    case 'acc_balance_sheet': return balanceSheet(table, args.p_as_of)
    case 'acc_money_account_balances': return moneyAccountBalances(table)
    case 'acc_save_entry': return saveEntry(table, args)
    case 'acc_post_entry': return postEntry(table, args)
    case 'acc_reverse_entry': return reverseEntry(table, args)
    case 'acc_close_period': return closePeriod(table, args)
    case 'acc_reopen_period': return reopenPeriod(table, args)
    case 'acc_trial_balance': return trialBalance(table, args.p_from, args.p_to)
    case 'acc_ledger': return ledger(table, args.p_account, args.p_from, args.p_to)
    case 'acc_entry_detail': {
      const e = table('journal_entries').find((x) => x.id === Number(args.p_entry))
      if (!e) return { __error: 'القيد غير موجود' }
      return { ...e, lines: linesOf(table, e.id), totals: totalsOf(table, e.id) }
    }
    case 'acc_next_no': return nextNo(table, args.p_journal, args.p_date)
    case 'acc_opening_suggestions': return openingSuggestions(table)
    case 'acc_opening_status': return openingStatus(table)
    case 'acc_import_opening': return importOpening(table, args)
    case 'acc_reconciliation_save': return reconSave(table, args)
    case 'acc_reconciliation_list': return reconList(table, args)
    case 'acc_reconciliation_set_status': {
      const r = table('acc_reconciliations').find((x) => String(x.id) === String(args.p_id))
      if (r) r.status = args.p_status
      return null
    }
    case 'acc_reconciliation_delete': {
      const i = table('acc_reconciliations').findIndex((x) => String(x.id) === String(args.p_id))
      if (i >= 0) table('acc_reconciliations').splice(i, 1)
      return null
    }
    default: return undefined
  }
}
