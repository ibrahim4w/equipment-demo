import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { Card, CardHead, KPI, Pill, money, inputCls } from './accUi'

// مطابقة الخزنة/البنك مع كشف الحساب — حساب بس على الشاشة، مفيش حاجة بتتحفظ في القاعدة.
// بتقارن: رصيد الخزنة (من حركاتها) + رصيد الدفتر (حسابها المحاسبي) + الرصيد اللي في كشف البنك اللي بتكتبه.
export default function BankReconciliation() {
  const [rows, setRows] = useState([])
  const [stmt, setStmt] = useState({})
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.rpc('acc_money_account_balances')
      if (error) setErr(error.message); else setRows(data || [])
      setLoading(false)
    })()
  }, [])

  const has = (id) => stmt[id] !== undefined && stmt[id] !== ''
  const toneOf = (d) => (Math.abs(d) < 0.005 ? 'green' : 'red')
  const th = 'px-3 py-3 border-b border-[var(--border)] text-xs text-[var(--muted)] text-center'
  const td = 'px-3 py-2.5 border-b border-[var(--border)] text-center num'
  const checked = rows.filter((r) => has(r.id))
  const unmatched = checked.filter((r) => Math.abs(Number(r.book_balance) - Number(stmt[r.id])) >= 0.005).length

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 xl:grid-cols-3 gap-4">
        <KPI label="خزن وبنوك" value={String(rows.length)} />
        <KPI label="اتطابق منها مع الكشف" value={String(checked.length - unmatched)} tone="green" />
        <KPI label="فيها فرق مع الكشف" value={String(unmatched)} tone={unmatched ? 'red' : 'green'} />
      </div>
      <Card>
        <CardHead title="مطابقة الكشف" sub="اكتب الرصيد اللي في كشف حساب البنك أو جرد الخزنة. الأرقام هنا للمراجعة بس ومبتتسجلش." />
        {err ? <div className="p-5 text-sm text-red-600">{err}</div> : null}
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead><tr><th className={`${th} !text-right`}>الخزنة / البنك</th><th className={th}>الحساب</th><th className={th}>رصيد الخزنة (الحركات)</th><th className={th}>رصيد الدفتر</th><th className={th}>رصيد الكشف / الجرد</th><th className={th}>الفرق مع الكشف</th><th className={th}>الحالة</th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={7} className="text-center py-8 text-[var(--muted)]">جارٍ التحميل...</td></tr> : rows.length === 0 ? <tr><td colSpan={7} className="text-center py-8 text-[var(--muted)]">لا توجد خزن أو بنوك</td></tr> : rows.map((r) => {
                const d = has(r.id) ? Number(r.book_balance) - Number(stmt[r.id]) : null
                return (
                  <tr key={r.id}>
                    <td className="px-3 py-2.5 border-b border-[var(--border)] text-right font-semibold">{r.name}</td>
                    <td className={td}>{r.account_code || <Pill tone="gold">غير مربوط</Pill>}</td>
                    <td className={td}>{money(r.book_balance)}</td>
                    <td className={td}>{r.account_code ? money(r.gl_balance) : '—'}</td>
                    <td className={td}><input type="number" className={`${inputCls} text-center`} style={{ maxWidth: 160, margin: '0 auto' }} value={stmt[r.id] ?? ''} onChange={(e) => setStmt((p) => ({ ...p, [r.id]: e.target.value }))} placeholder="اكتب الرصيد" /></td>
                    <td className={td}>{d === null ? '—' : money(d)}</td>
                    <td className={td}>{d === null ? <span className="text-xs text-[var(--muted)]">في انتظار الرصيد</span> : <Pill tone={toneOf(d)}>{Math.abs(d) < 0.005 ? 'مطابق' : 'فرق'}</Pill>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
