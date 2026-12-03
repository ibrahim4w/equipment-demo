import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { Card, CardHead, KPI, Pill, ltr } from './accUi'

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
const fmt = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—')

export default function FiscalPeriods() {
  const [year, setYear] = useState(null)
  const [periods, setPeriods] = useState([])
  const [counts, setCounts] = useState({})
  const [drafts, setDrafts] = useState({})
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    const [y, p, e] = await Promise.all([
      supabase.from('fiscal_years').select('*').order('year', { ascending: false }).limit(1),
      supabase.from('fiscal_periods').select('*').order('seq'),
      supabase.from('journal_entries').select('*'),
    ])
    setYear((y.data || [])[0] || null)
    setPeriods(p.data || [])
    const entries = e.data || []
    const c = {}; const d = {}
    entries.forEach((x) => {
      const m = String(x.entry_date).slice(0, 7)
      c[m] = (c[m] || 0) + 1
      if (x.status === 'draft') d[m] = (d[m] || 0) + 1
    })
    setCounts(c); setDrafts(d)
  }

  useEffect(() => { load() }, [])

  const act = async (p, close) => {
    setBusy(true); setMsg(null)
    const { data, error } = await supabase.rpc(close ? 'acc_close_period' : 'acc_reopen_period', { p_period: p.id })
    setBusy(false)
    if (error || (data && data.__error)) { setMsg({ tone: 'red', text: (error && error.message) || data.__error }); return }
    setMsg({ tone: 'green', text: close ? `تم إقفال فترة ${MONTHS[p.seq - 1]}` : `تم فتح فترة ${MONTHS[p.seq - 1]}` })
    load()
  }

  const open = periods.filter((p) => p.status === 'open').length
  const closed = periods.filter((p) => p.status === 'closed').length

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <KPI label="السنة المالية" value={year ? year.year : '—'} hint={year ? ltr(`${fmt(year.start_date)} — ${fmt(year.end_date)}`) : ''} />
        <KPI label="فترات مفتوحة" value={open} tone="green" />
        <KPI label="فترات مقفولة" value={closed} />
        <KPI label="قيود مسودة" value={Object.values(drafts).reduce((s, n) => s + n, 0)} tone={Object.values(drafts).some((n) => n > 0) ? 'red' : 'green'} />
      </div>

      {msg ? <div className={`text-sm rounded-lg px-3 py-2 ${msg.tone === 'red' ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>{msg.text}</div> : null}

      <Card>
        <CardHead title="الفترات المالية" sub="لا يُسجَّل في الفترة المقفولة قيد جديد ولا تعديل. الإقفال يتم بعد ترحيل القيود المسودة." right={<Pill tone="navy">{year ? year.year : '—'}</Pill>} />
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-[var(--muted)] text-xs">
                <th className="text-right px-4 py-3 border-b border-[var(--border)]">الفترة</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 110 }}>من</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 110 }}>إلى</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 110 }}>عدد القيود</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 110 }}>مسودات</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 120 }}>الحالة</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 120 }}>إجراء</th>
              </tr>
            </thead>
            <tbody>
              {periods.map((p) => {
                const m = String(p.start_date).slice(0, 7)
                const isClosed = p.status === 'closed'
                return (
                  <tr key={p.id} className={isClosed ? '' : 'bg-[var(--surface)]'}>
                    <td className="px-4 py-2.5 border-b border-[var(--border)] font-semibold">{MONTHS[p.seq - 1]} {String(p.start_date).slice(0, 4)}</td>
                    <td className="px-4 py-2.5 text-center num border-b border-[var(--border)]">{fmt(p.start_date).slice(0, 5)}</td>
                    <td className="px-4 py-2.5 text-center num border-b border-[var(--border)]">{fmt(p.end_date).slice(0, 5)}</td>
                    <td className="px-4 py-2.5 text-center num border-b border-[var(--border)]">{counts[m] || 0}</td>
                    <td className="px-4 py-2.5 text-center num border-b border-[var(--border)]">{drafts[m] ? <span className="text-red-600 font-bold">{drafts[m]}</span> : '—'}</td>
                    <td className="px-4 py-2.5 text-center border-b border-[var(--border)]">{isClosed ? <Pill>مقفولة</Pill> : <Pill tone="green">مفتوحة</Pill>}</td>
                    <td className="px-4 py-2.5 text-center border-b border-[var(--border)]">
                      <button
                        type="button"
                        disabled={busy}
                        className="text-xs font-bold px-3 py-1.5 rounded-lg border border-[var(--border)] hover:border-[var(--primary)] disabled:opacity-40"
                        onClick={() => act(p, !isClosed)}
                      >
                        {isClosed ? 'فتح' : 'قفل'}
                      </button>
                    </td>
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
