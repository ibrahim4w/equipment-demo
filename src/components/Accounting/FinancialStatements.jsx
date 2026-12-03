import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { localDate } from '../../utils/dates'
import { Card, CardHead, KPI, Pill, money, inputCls } from './accUi'

// قائمة الدخل والمركز المالي — قراءة فقط من القيود المرحّلة (sql/72). مفيش تسجيل ولا تعديل هنا.
const firstOfYear = () => `${new Date().getFullYear()}-01-01`
const tabCls = (on) => `px-4 py-2 rounded-md text-sm font-bold border ${on ? 'bg-[var(--accent)] text-[var(--on-accent)] border-transparent' : 'border-[var(--border)] text-[var(--text-dark)] hover:bg-[var(--bg-light)]'}`
const th = 'px-3 py-3 border-b border-[var(--border)] text-xs text-[var(--muted)]'
const td = 'px-3 py-2.5 border-b border-[var(--border)]'

function Section({ title, rows, total, tone }) {
  return (
    <Card>
      <CardHead title={title} right={<Pill tone={tone}>{money(total)}</Pill>} />
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead><tr><th className={`${th} text-center`} style={{ width: 80 }}>الكود</th><th className={`${th} text-right`}>الحساب</th><th className={`${th} text-center`} style={{ width: 150 }}>المبلغ</th></tr></thead>
          <tbody>
            {rows.length === 0 ? <tr><td colSpan={3} className="text-center py-6 text-[var(--muted)]">لا توجد أرصدة</td></tr> : rows.map((r) => (
              <tr key={r.code + r.name}><td className={`${td} text-center num`}>{r.code}</td><td className={td}>{r.name}</td><td className={`${td} text-center num`}>{money(r.amount)}</td></tr>
            ))}
          </tbody>
          <tfoot><tr className="bg-[var(--bg-light)] font-bold"><td colSpan={2} className="px-3 py-3 text-left">الإجمالي</td><td className="px-3 py-3 text-center num">{money(total)}</td></tr></tfoot>
        </table>
      </div>
    </Card>
  )
}

export default function FinancialStatements() {
  const [tab, setTab] = useState('income')
  const [from, setFrom] = useState(firstOfYear())
  const [to, setTo] = useState(localDate())
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')

  useEffect(() => {
    let alive = true
    setLoading(true)
    ;(async () => {
      const { data, error } = tab === 'income'
        ? await supabase.rpc('acc_income_statement', { p_from: from, p_to: to })
        : await supabase.rpc('acc_balance_sheet', { p_as_of: to })
      if (!alive) return
      if (error) { setErr(error.message); setRows([]) } else { setRows(data || []); setErr('') }
      setLoading(false)
    })()
    return () => { alive = false }
  }, [tab, from, to])

  const by = (sec) => rows.filter((r) => r.section === sec && (tab === 'balance' || Number(r.amount)))
  const sum = (list) => list.reduce((s, r) => s + Number(r.amount || 0), 0)
  const m = useMemo(() => {
    const rev = by('revenue'), exp = by('expense'), a = by('asset'), l = by('liability'), e = by('equity'), res = by('result')
    return { rev, exp, a, l, e, res, tr: sum(rev), te: sum(exp), ta: sum(a), tl: sum(l), tq: sum(e), tres: sum(res) }
  }, [rows, tab]) // eslint-disable-line react-hooks/exhaustive-deps
  const profit = m.tr - m.te
  const bsDiff = m.ta - (m.tl + m.tq + m.tres)

  return (
    <div className="space-y-4">
      <Card>
        <div className="px-4 py-3 flex flex-wrap items-end gap-3">
          <div className="flex gap-2 print:hidden">
            <button type="button" className={tabCls(tab === 'income')} onClick={() => setTab('income')}>قائمة الدخل</button>
            <button type="button" className={tabCls(tab === 'balance')} onClick={() => setTab('balance')}>المركز المالي</button>
          </div>
          {tab === 'income' && (
            <label className="block"><span className="block text-[11.5px] text-[var(--muted)] font-semibold mb-1.5">من تاريخ</span>
              <input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          )}
          <label className="block"><span className="block text-[11.5px] text-[var(--muted)] font-semibold mb-1.5">{tab === 'income' ? 'إلى تاريخ' : 'في تاريخ'}</span>
            <input type="date" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <div className="ms-auto text-xs text-[var(--muted)]">من القيود المرحّلة فقط، والمسودات لا تدخل</div>
        </div>
      </Card>

      {err ? <div className="p-4 text-sm text-red-600">{err}</div> : null}
      {loading ? <p className="text-center text-[var(--muted)] py-8">جارٍ التحميل...</p> : tab === 'income' ? (
        <>
          <div className="grid grid-cols-2 xl:grid-cols-3 gap-4">
            <KPI label="إجمالي الإيرادات" value={money(m.tr)} />
            <KPI label="إجمالي المصروفات" value={money(m.te)} />
            <KPI label={profit >= 0 ? 'صافي الربح' : 'صافي الخسارة'} value={money(Math.abs(profit))} tone={profit >= 0 ? 'green' : 'red'} />
          </div>
          <Section title="الإيرادات" rows={m.rev} total={m.tr} tone="green" />
          <Section title="المصروفات" rows={m.exp} total={m.te} tone="red" />
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            <KPI label="إجمالي الأصول" value={money(m.ta)} />
            <KPI label="إجمالي الخصوم" value={money(m.tl)} />
            <KPI label="حقوق الملكية + النتيجة" value={money(m.tq + m.tres)} />
            <KPI label="الميزانية" value={Math.abs(bsDiff) < 0.005 ? 'متوازنة' : 'غير متوازنة'} tone={Math.abs(bsDiff) < 0.005 ? 'green' : 'red'} />
          </div>
          <Section title="الأصول" rows={m.a} total={m.ta} tone="green" />
          <Section title="الخصوم" rows={m.l} total={m.tl} tone="red" />
          <Section title="حقوق الملكية" rows={[...m.e, ...m.res]} total={m.tq + m.tres} tone="green" />
        </>
      )}
    </div>
  )
}
