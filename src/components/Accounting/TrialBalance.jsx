import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { localDate } from '../../utils/dates'
import { Card, CardHead, KPI, Pill, money, inputCls, KIND_LABEL } from './accUi'

const firstOfMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01` }

export default function TrialBalance() {
  const [from, setFrom] = useState(firstOfMonth())
  const [to, setTo] = useState(localDate())
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')

  useEffect(() => {
    let alive = true
    setLoading(true)
    ;(async () => {
      const { data, error } = await supabase.rpc('acc_trial_balance', { p_from: from, p_to: to })
      if (!alive) return
      if (error) setErr(error.message); else { setRows(data || []); setErr('') }
      setLoading(false)
    })()
    return () => { alive = false }
  }, [from, to])

  const totals = useMemo(() => rows.reduce((t, r) => ({
    od: t.od + Number(r.opening_debit || 0), oc: t.oc + Number(r.opening_credit || 0),
    d: t.d + Number(r.debit || 0), c: t.c + Number(r.credit || 0),
    cd: t.cd + Number(r.closing_debit || 0), cc: t.cc + Number(r.closing_credit || 0),
  }), { od: 0, oc: 0, d: 0, c: 0, cd: 0, cc: 0 }), [rows])

  const balanced = Math.abs(totals.d - totals.c) < 0.005 && Math.abs(totals.cd - totals.cc) < 0.005
  const active = rows.filter((r) => Number(r.debit) || Number(r.credit) || Number(r.opening_debit) || Number(r.opening_credit) || Number(r.closing_debit) || Number(r.closing_credit))

  return (
    <div className="space-y-4">
      <Card>
        <div className="px-4 py-3 flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="block text-[11.5px] text-[var(--muted)] font-semibold mb-1.5">من تاريخ</span>
            <input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="block">
            <span className="block text-[11.5px] text-[var(--muted)] font-semibold mb-1.5">إلى تاريخ</span>
            <input type="date" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <div className="ms-auto text-xs text-[var(--muted)]">{active.length} حساب عليه حركة</div>
        </div>
      </Card>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <KPI label="إجمالي المدين" value={money(totals.cd)} />
        <KPI label="إجمالي الدائن" value={money(totals.cc)} />
        <KPI label="الفرق" value={money(Math.round((totals.cd - totals.cc) * 100) / 100 + 0)} tone={balanced ? 'green' : 'red'} />
        <KPI label="حالة الميزان" value={balanced ? 'متوازن' : 'غير متوازن'} tone={balanced ? 'green' : 'red'} />
      </div>

      <Card>
        <CardHead title="ميزان المراجعة" sub="أرصدة افتتاحية + حركة الفترة = أرصدة الإقفال. الحسابات التي لا حركة لها لا تظهر." right={balanced ? <Pill tone="green">متوازن</Pill> : <Pill tone="red">يوجد فرق</Pill>} />
        {err ? <div className="p-5 text-sm text-red-600">{err}</div> : null}
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-[var(--muted)] text-xs">
                <th className="text-center px-3 py-3 border-b border-[var(--border)]" style={{ width: 80 }}>الكود</th>
                <th className="text-right px-3 py-3 border-b border-[var(--border)]">اسم الحساب</th>
                <th className="text-center px-3 py-3 border-b border-[var(--border)]" style={{ width: 110 }}>افتتاحي مدين</th>
                <th className="text-center px-3 py-3 border-b border-[var(--border)]" style={{ width: 110 }}>افتتاحي دائن</th>
                <th className="text-center px-3 py-3 border-b border-[var(--border)]" style={{ width: 110 }}>حركة مدين</th>
                <th className="text-center px-3 py-3 border-b border-[var(--border)]" style={{ width: 110 }}>حركة دائن</th>
                <th className="text-center px-3 py-3 border-b border-[var(--border)]" style={{ width: 110 }}>إقفال مدين</th>
                <th className="text-center px-3 py-3 border-b border-[var(--border)]" style={{ width: 110 }}>إقفال دائن</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} className="text-center py-8 text-[var(--muted)]">جارٍ التحميل...</td></tr>
              ) : active.length === 0 ? (
                <tr><td colSpan={8} className="text-center py-8 text-[var(--muted)]">لا توجد حركة في هذه الفترة</td></tr>
              ) : active.map((r) => (
                <tr key={r.code}>
                  <td className="px-3 py-2.5 text-center num border-b border-[var(--border)]">{r.code}</td>
                  <td className="px-3 py-2.5 border-b border-[var(--border)]">{r.name} <span className="text-[11px] text-[var(--muted)]">({KIND_LABEL[r.kind]})</span></td>
                  <td className="px-3 py-2.5 text-center num border-b border-[var(--border)]">{Number(r.opening_debit) ? money(r.opening_debit) : '—'}</td>
                  <td className="px-3 py-2.5 text-center num border-b border-[var(--border)]">{Number(r.opening_credit) ? money(r.opening_credit) : '—'}</td>
                  <td className="px-3 py-2.5 text-center num border-b border-[var(--border)]">{Number(r.debit) ? money(r.debit) : '—'}</td>
                  <td className="px-3 py-2.5 text-center num border-b border-[var(--border)]">{Number(r.credit) ? money(r.credit) : '—'}</td>
                  <td className="px-3 py-2.5 text-center num border-b border-[var(--border)]">{Number(r.closing_debit) ? money(r.closing_debit) : '—'}</td>
                  <td className="px-3 py-2.5 text-center num border-b border-[var(--border)]">{Number(r.closing_credit) ? money(r.closing_credit) : '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-[var(--bg-light)] font-bold">
                <td colSpan={2} className="px-3 py-3 text-left">الإجمالي</td>
                <td className="px-3 py-3 text-center num">{money(totals.od)}</td>
                <td className="px-3 py-3 text-center num">{money(totals.oc)}</td>
                <td className="px-3 py-3 text-center num">{money(totals.d)}</td>
                <td className="px-3 py-3 text-center num">{money(totals.c)}</td>
                <td className="px-3 py-3 text-center num text-[var(--primary)]">{money(totals.cd)}</td>
                <td className="px-3 py-3 text-center num text-[var(--primary)]">{money(totals.cc)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
    </div>
  )
}
