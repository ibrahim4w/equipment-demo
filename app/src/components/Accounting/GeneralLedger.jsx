import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { localDate } from '../../utils/dates'
import { Card, CardHead, KPI, money, inputCls } from './accUi'

const firstOfMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01` }
const fmt = (iso) => (iso ? String(iso).split('-').reverse().join('/') : '—')

export default function GeneralLedger() {
  const [accounts, setAccounts] = useState([])
  const [code, setCode] = useState('')
  const [from, setFrom] = useState(firstOfMonth())
  const [to, setTo] = useState(localDate())
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let alive = true
    ;(async () => {
      const { data: acc } = await supabase.from('accounts').select('*').eq('is_postable', true).order('code')
      if (!alive) return
      setAccounts(acc || [])
      if (acc && acc.length) setCode((c) => c || acc[0].code)
    })()
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!code) return
    let alive = true
    setLoading(true)
    ;(async () => {
      const { data: d, error } = await supabase.rpc('acc_ledger', { p_account: code, p_from: from, p_to: to })
      if (!alive) return
      setData(error ? { error: error.message } : d)
      setLoading(false)
    })()
    return () => { alive = false }
  }, [code, from, to])

  const rows = useMemo(() => (data && data.rows) || [], [data])
  const totalD = rows.reduce((s, r) => s + Number(r.debit || 0), 0)
  const totalC = rows.reduce((s, r) => s + Number(r.credit || 0), 0)
  const acc = accounts.find((a) => a.code === code)

  return (
    <div className="space-y-4">
      <Card>
        <div className="px-4 py-3 flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="block text-[11.5px] text-[var(--muted)] font-semibold mb-1.5">الحساب</span>
            <select className={inputCls} style={{ minWidth: 300 }} value={code} onChange={(e) => setCode(e.target.value)}>
              {accounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="block text-[11.5px] text-[var(--muted)] font-semibold mb-1.5">من تاريخ</span>
            <input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="block">
            <span className="block text-[11.5px] text-[var(--muted)] font-semibold mb-1.5">إلى تاريخ</span>
            <input type="date" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
      </Card>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <KPI label="رصيد أول الفترة" value={money(data?.opening || 0)} />
        <KPI label="مدين الفترة" value={money(totalD)} />
        <KPI label="دائن الفترة" value={money(totalC)} />
        <KPI label="رصيد آخر الفترة" value={money(data?.closing || 0)} tone="blue" />
      </div>

      <Card>
        <CardHead title="حركة الحساب" sub={acc ? `${acc.code} — ${acc.name}` : ''} right={<span className="text-xs text-[var(--muted)]">{rows.length} حركة</span>} />
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-[var(--muted)] text-xs">
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 100 }}>التاريخ</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 130 }}>رقم القيد</th>
                <th className="text-right px-4 py-3 border-b border-[var(--border)]">البيان</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 150 }}>مركز التكلفة</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 120 }}>مدين</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 120 }}>دائن</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 130 }}>الرصيد</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="text-center py-8 text-[var(--muted)]">جارٍ التحميل...</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-8 text-[var(--muted)]">لا توجد حركة على الحساب في هذه الفترة</td></tr>
              ) : rows.map((r, i) => (
                <tr key={i}>
                  <td className="px-4 py-2.5 text-center num border-b border-[var(--border)]">{fmt(r.entry_date)}</td>
                  <td className="px-4 py-2.5 text-center num border-b border-[var(--border)]">{r.entry_no}</td>
                  <td className="px-4 py-2.5 border-b border-[var(--border)]">{r.description || '—'}</td>
                  <td className="px-4 py-2.5 text-center text-xs text-[var(--muted)] border-b border-[var(--border)]">{r.cost_center || '—'}</td>
                  <td className="px-4 py-2.5 text-center num border-b border-[var(--border)]">{Number(r.debit) ? money(r.debit) : '—'}</td>
                  <td className="px-4 py-2.5 text-center num border-b border-[var(--border)]">{Number(r.credit) ? money(r.credit) : '—'}</td>
                  <td className="px-4 py-2.5 text-center num font-semibold border-b border-[var(--border)]">{money(r.balance)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-[var(--bg-light)] font-bold">
                <td colSpan={4} className="px-4 py-3 text-left">إجمالي الفترة ورصيد الإقفال</td>
                <td className="px-4 py-3 text-center num">{money(totalD)}</td>
                <td className="px-4 py-3 text-center num">{money(totalC)}</td>
                <td className="px-4 py-3 text-center num text-[var(--primary)]">{money(data?.closing || 0)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
    </div>
  )
}
