import { useMemo } from 'react'
import { table } from '../../lib/supabaseClient'
import { getMode } from '../../lib/demoMode'
import { buildEntry, cashCode } from '../../lib/demoPosting'
import { computeOperationValues, computeSupplyValues } from '../../lib/demoCompute'
import './demo.css'

const fmt = (v) => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const JOURNALS = { OPR: 'عمليات التشغيل', SAL: 'المبيعات والمستخلصات', PUR: 'المشتريات', TRS: 'الخزنة', MSC: 'قيود متنوعة' }
let chartCache = null
const names = () => {
  if (!chartCache) { try { const c = window.__demo.rpc('acc_chart'); chartCache = Object.fromEntries((c || []).map((a) => [a.code, a.name])) } catch { chartCache = {} } }
  return chartCache
}

// kind: operation | supply | fuel | money | transfer. draft: القيم الحالية في الفورم (بتتحدّث وانت بتكتب).
function build(kind, d) {
  try {
    if (kind === 'operation') return buildEntry(table, 'operations', { ...d, ...computeOperationValues(d) })
    if (kind === 'supply') return buildEntry(table, 'supplies', { ...d, ...computeSupplyValues(d, table('supply_items')) })
    if (kind === 'fuel') return buildEntry(table, 'fuel_stock_movements', d)
    if (kind === 'money') return buildEntry(table, 'money_movements', d)
    if (kind === 'transfer') {
      const v = Number(d.amount); if (!(v > 0) || !d.to || !d.account_id) return null
      return { journal: 'TRS', date: d.movement_date, description: d.note || 'تحويل بين الخزن', lines: [
        { account_code: cashCode(table, d.to), debit: v, credit: 0, description: 'الخزنة المستلمة' },
        { account_code: cashCode(table, d.account_id), debit: 0, credit: v, description: 'الخزنة المحوِّلة' }] }
    }
  } catch { /* مسودة ناقصة */ }
  return null
}

export default function LiveEntry({ kind, draft, user, title }) {
  const entry = useMemo(() => (getMode() === 'entries' ? build(kind, draft) : null), [kind, JSON.stringify(draft)]) // eslint-disable-line react-hooks/exhaustive-deps
  if (getMode() !== 'entries') return null
  if (user && user.role !== 'manager') {
    return <div className="le-card le-note" data-testid="live-entry"><b>القيد المحاسبي</b><p>التسجيل ده بيعمل قيد محاسبي تلقائي بعد الحفظ. تفاصيل القيد والمبالغ بتظهر للمدير بس.</p></div>
  }
  const nm = names()
  const lines = entry ? entry.lines.filter((l) => Number(l.debit) || Number(l.credit)) : []
  const td = lines.reduce((s, l) => s + Number(l.debit || 0), 0)
  const tc = lines.reduce((s, l) => s + Number(l.credit || 0), 0)
  const ok = lines.length > 0 && Math.abs(td - tc) < 0.005
  return <div className="le-card" data-testid="live-entry">
    <div className="le-head"><b>{title || 'القيد المحاسبي'}</b><span className="le-live">بيتحدّث وانت بتكتب</span></div>
    {!entry && <p className="le-empty">كمّل البيانات (المورد، المعدة، الكمية...) وهيظهر القيد هنا قبل ما تحفظ.</p>}
    {entry && <>
      <div className="le-meta"><span>دفتر اليومية: <b>{JOURNALS[entry.journal] || entry.journal}</b></span><span>{entry.description}</span></div>
      <table className="le-tbl"><thead><tr><th>الحساب</th><th>مدين</th><th>دائن</th></tr></thead><tbody>
        {lines.map((l, i) => <tr key={i}><td><span className="de-code">{l.account_code}</span> {nm[l.account_code] || ''}{l.description ? <small>{l.description}</small> : null}</td><td>{Number(l.debit) ? fmt(l.debit) : ''}</td><td>{Number(l.credit) ? fmt(l.credit) : ''}</td></tr>)}
      </tbody><tfoot><tr><td>الإجمالي</td><td>{fmt(td)}</td><td>{fmt(tc)}</td></tr></tfoot></table>
      <div className={'le-bal ' + (ok ? 'ok' : 'bad')}>{ok ? '✓ القيد متوازن، وهيترحّل أول ما تحفظ' : 'القيد غير متوازن'}</div>
    </>}
  </div>
}
