/* ============================================================
   الترحيل التلقائي في نسخة الديمو: كل تسجيل (عملية، سولار، توريد، حركة خزنة) بيطلّع قيد محاسبي مرحّل.
   القواعد افتراضات للتجربة، والمحاسب بيحكم عليها. الإلغاء بيطلّع قيد عكسي (القيد المرحّل مبيتمسحش).
   ============================================================ */
import { ensureSeed, saveEntry, reverseEntry } from './accountingMock'
import { getMode, getRules } from './demoMode'

const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0)
const r2 = (x) => Math.round(num(x) * 100) / 100
const jid = (table, code) => (table('journals').find((j) => j.code === code) || {}).id

export function cashCode(table, accountId) {
  const a = table('money_accounts').find((x) => String(x.id) === String(accountId))
  if (!a) return '1401'
  return a.account_code || (a.kind === 'bank' ? '1403' : '1401')
}
function siteName(table, id) { return (table('sites').find((s) => String(s.id) === String(id)) || {}).name || null }
function supplierName(table, id) { return (table('suppliers').find((s) => String(s.id) === String(id)) || {}).name || '' }
function clientName(table, id) { return (table('clients').find((s) => String(s.id) === String(id)) || {}).name || '' }
function equipName(table, id) { const e = table('equipment').find((x) => String(x.id) === String(id)); return e ? (e.name || e.type || '') : '' }

function fuelPrice(table, rules, fallback) {
  const mv = table('fuel_stock_movements').filter((m) => m.is_active !== false && (m.kind === 'purchase' || m.kind === 'opening') && num(m.unit_price) > 0)
  if (!mv.length) return fallback || 15
  if (rules.fuelValuation === 'last') {
    const last = mv.slice().sort((a, b) => String(a.movement_date).localeCompare(String(b.movement_date)))[mv.length - 1]
    return num(last.unit_price)
  }
  const liters = mv.reduce((s, m) => s + num(m.liters), 0)
  return liters ? mv.reduce((s, m) => s + num(m.liters) * num(m.unit_price), 0) / liters : (fallback || 15)
}

/* بيرجّع { journal, date, description, lines } أو null لو مفيش قيد لنوع السجل ده */
export function buildEntry(table, name, row, rules = getRules()) {
  const L = (account_code, debit, credit, extra = {}) => ({ account_code, debit: r2(debit), credit: r2(credit), ...extra })
  if (name === 'operations') {
    const t = row.operation_type
    const cc = siteName(table, row.site_id)
    const sup = supplierName(table, row.supplier_id)
    const eq = equipName(table, row.equipment_id)
    if (t === 'تشغيل' || t === 'مياه') {
      const value = num(row.operation_value); if (value <= 0) return null
      const net = num(row.net_amount), tax = num(row.tax_value)
      const lines = [L('5101', value, 0, { cost_center: cc, description: `تشغيل ${eq} — ${sup}` })]
      if (rules.withholding && tax > 0) {
        const rest = r2(value - net - tax)
        lines.push(L('2101', 0, net, { party_type: 'supplier', party_id: row.supplier_id, description: `مستحق ${sup} بعد الخصم` }))
        lines.push(L('2201', 0, tax, { description: 'ضريبة خصم وإضافة' }))
        if (rest > 0.004) lines.push(L('1201', 0, rest, { description: 'سولار محمّل على المورد' }))
        else if (rest < -0.004) lines[1].credit = r2(net - rest)
      } else {
        lines.push(L('2101', 0, value - Math.max(r2(value - net - tax), 0), { party_type: 'supplier', party_id: row.supplier_id, description: `مستحق ${sup}` }))
        const rest = r2(value - net - tax)
        if (rest > 0.004) lines.push(L('1201', 0, rest, { description: 'سولار محمّل على المورد' }))
      }
      if (rules.revenueOnOperation && num(row.client_value) > 0) {
        const cn = clientName(table, row.client_id)
        lines.push(L('1301', row.client_value, 0, { party_type: 'client', party_id: row.client_id, description: `مستحق على ${cn}` }))
        lines.push(L('4101', 0, row.client_value, { cost_center: cc, description: `إيراد تشغيل — ${cn}` }))
      }
      return { journal: 'OPR', date: row.operation_date, description: `${t} ${eq} — ${sup}`.trim(), lines }
    }
    if (t === 'سولار') {
      const v = Math.abs(num(row.net_amount)) || num(row.fuel_value); if (v <= 0) return null
      return { journal: 'OPR', date: row.operation_date, description: `سولار ${num(row.fuel_liters)} لتر — ${eq} — ${sup}`, lines: [
        L('2101', v, 0, { party_type: 'supplier', party_id: row.supplier_id, description: `سولار على حساب ${sup}` }),
        L('1201', 0, v, { description: 'صرف من مخزون السولار' }),
      ] }
    }
    if (t === 'سلفة') {
      const v = num(row.advance_amount); if (v <= 0) return null
      const src = table('operation_money_source').find((x) => String(x.operation_id) === String(row.id))
      const from = src ? cashCode(table, src.account_id) : '1401'
      return { journal: 'TRS', date: row.operation_date, description: `دفعة لـ ${sup}`, lines: [
        L('2101', v, 0, { party_type: 'supplier', party_id: row.supplier_id, description: `دفعة ${sup}` }),
        L(from, 0, v, { description: 'من الخزنة' }),
      ] }
    }
    return null
  }
  if (name === 'supplies') {
    const v = num(row.total_value); if (v <= 0) return null
    const cn = clientName(table, row.client_id)
    return { journal: 'SAL', date: row.supply_date, description: `توريد — ${cn}`, lines: [
      L('1302', v, 0, { party_type: 'client', party_id: row.client_id, description: `مستحق على ${cn}` }),
      L('4104', 0, v, { description: 'إيراد توريدات' }),
    ] }
  }
  if (name === 'fuel_stock_movements') {
    const lit = num(row.liters)
    if (row.kind === 'purchase') {
      const v = lit * (num(row.unit_price) || 15)
      return v > 0 ? { journal: 'PUR', date: row.movement_date, description: `شراء سولار ${lit} لتر`, lines: [L('1201', v, 0), L('2102', 0, v, { description: 'مورد سولار' })] } : null
    }
    if (row.kind === 'issue') {
      const v = lit * fuelPrice(table, rules)
      return v > 0 ? { journal: 'MSC', date: row.movement_date, description: `صرف سولار ${lit} لتر — ${equipName(table, row.equipment_id)}`, lines: [L('5102', v, 0, { cost_center: row.cost_center || null }), L('1201', 0, v)] } : null
    }
    if (row.kind === 'adjustment' && lit !== 0) {
      const v = Math.abs(lit) * fuelPrice(table, rules)
      return lit < 0
        ? { journal: 'MSC', date: row.movement_date, description: `تسوية عجز سولار ${Math.abs(lit)} لتر`, lines: [L('5303', v, 0), L('1201', 0, v)] }
        : { journal: 'MSC', date: row.movement_date, description: `تسوية زيادة سولار ${lit} لتر`, lines: [L('1201', v, 0), L('5303', 0, v)] }
    }
    return null
  }
  if (name === 'money_movements') {
    const v = num(row.amount); if (v <= 0) return null
    const code = cashCode(table, row.account_id)
    return row.direction === 'in'
      ? { journal: 'TRS', date: row.movement_date, description: row.note || row.description || 'إيداع', lines: [L(code, v, 0), L('6101', 0, v, { description: 'حساب وسيط — لسه محتاج تصنيف' })] }
      : { journal: 'TRS', date: row.movement_date, description: row.note || row.description || 'سحب', lines: [L('6101', v, 0, { description: 'حساب وسيط — لسه محتاج تصنيف' }), L(code, 0, v)] }
  }
  return null
}

export function postFor(table, name, row, { quiet } = {}) {
  ensureSeed(table)
  const b = buildEntry(table, name, row)
  if (!b) return null
  const res = saveEntry(table, {
    p_journal_id: jid(table, b.journal), p_entry_date: b.date, p_description: b.description,
    p_source_type: name, p_source_id: row.id, p_lines: b.lines, p_post: true,
  })
  if (res.__error) { if (!quiet) emit({ error: res.__error }); return null }
  if (!quiet) emit({ entry: res, lines: table('journal_lines').filter((l) => l.entry_id === res.id), source: name })
  return res
}

/* تحويل حركتين تحويل (من/إلى) لقيد واحد: مدين الخزنة المستلمة ودائن المرسلة */
export function postTransfer(table, rows) {
  ensureSeed(table)
  const out = rows.find((r) => r.direction === 'out'), inn = rows.find((r) => r.direction === 'in')
  if (!out || !inn) return null
  const v = num(out.amount)
  const res = saveEntry(table, {
    p_journal_id: jid(table, 'TRS'), p_entry_date: out.movement_date, p_description: out.note || 'تحويل بين الخزن',
    p_source_type: 'money_movements', p_source_id: out.id,
    p_lines: [{ account_code: cashCode(table, inn.account_id), debit: v, credit: 0 }, { account_code: cashCode(table, out.account_id), debit: 0, credit: v }], p_post: true,
  })
  if (res.__error) { emit({ error: res.__error }); return null }
  emit({ entry: res, lines: table('journal_lines').filter((l) => l.entry_id === res.id), source: 'money_movements' })
  return res
}

export function reverseFor(table, name, row) {
  const e = table('journal_entries').find((x) => x.source_type === name && String(x.source_id) === String(row.id) && x.status === 'posted' && !x.reversal_of
    && !table('journal_entries').some((r) => r.reversal_of === x.id))
  if (!e) return null
  const rev = reverseEntry(table, { p_entry: e.id, p_reason: 'إلغاء السجل الأصلي' })
  if (rev.__error) { emit({ error: rev.__error }); return null }
  emit({ entry: rev, lines: table('journal_lines').filter((l) => l.entry_id === rev.id), source: name, reversal: true })
  return rev
}

/* قيود لكل البيانات التجريبية الموجودة، عشان التقارير تبان مليانة أول ما المحاسب يفتح */
export function backfill(table) {
  ;['operations', 'supplies', 'fuel_stock_movements', 'money_movements'].forEach((name) => {
    table(name).filter((r) => r.is_active !== false
      && !(name === 'fuel_stock_movements' && r.kind === 'opening')
      && !(name === 'money_movements' && r.transfer_group)).forEach((r) => postFor(table, name, r, { quiet: true }))
  })
}

function emit(detail) { try { window.dispatchEvent(new CustomEvent('demo-entry', { detail })) } catch { /* ignore */ } }
export { getMode }
