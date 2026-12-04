import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { Card, CardHead, KPI, Pill, money, inputCls, Field } from './accUi'
import { localDate, monthStart } from '../../utils/dates'

// مطابقة الخزنة/البنك مع كشف الحساب.
// بتحسب 3 أرقام لكل خزنة: رصيد الحركات، رصيد الدفتر (الحساب المحاسبي)، والرصيد اللي في الكشف.
// «حفظ المطابقة» بيسجّل النتيجة بتاريخ الفترة — فتقدر ترجع تشوف مطابقة كل شهر بعدين.

export default function BankReconciliation() {
  const [rows, setRows] = useState([])
  const [stmt, setStmt] = useState({})
  const [note, setNote] = useState({})
  const [from, setFrom] = useState(() => monthStart())
  const [to, setTo] = useState(() => localDate())
  const [hist, setHist] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')
  const [busy, setBusy] = useState(null)

  async function loadBalances() {
    const { data, error } = await supabase.rpc('acc_money_account_balances')
    if (error) setErr(error.message); else setRows(data || [])
    setLoading(false)
  }
  async function loadHist() {
    const { data, error } = await supabase.rpc('acc_reconciliation_list', { p_account: null, p_limit: 100 })
    if (!error) setHist(data || [])
  }
  useEffect(() => { loadBalances(); loadHist() }, [])

  const has = (id) => stmt[id] !== undefined && stmt[id] !== ''
  const toneOf = (d) => (Math.abs(d) < 0.005 ? 'green' : 'red')
  const checked = rows.filter((r) => has(r.id))
  const unmatched = checked.filter((r) => Math.abs(Number(r.book_balance) - Number(stmt[r.id])) >= 0.005).length

  async function saveRow(r) {
    setErr(''); setOk(''); setBusy(r.id)
    const { data, error } = await supabase.rpc('acc_reconciliation_save', {
      p_account: r.id, p_from: from, p_to: to,
      p_statement_closing: Number(stmt[r.id]), p_statement_opening: null,
      p_note: note[r.id] || null,
    })
    setBusy(null)
    if (error) { setErr(error.message); return }
    setOk(`اتحفظت مطابقة «${r.name}» للفترة ${from} → ${to}. الفرق ${money(data.diff)}.`)
    loadHist()
  }
  async function setStatus(id, status) {
    const { error } = await supabase.rpc('acc_reconciliation_set_status', { p_id: id, p_status: status })
    if (error) setErr(error.message); else loadHist()
  }
  async function del(id) {
    const { error } = await supabase.rpc('acc_reconciliation_delete', { p_id: id })
    if (error) setErr(error.message); else loadHist()
  }

  const th = 'px-3 py-3 border-b border-[var(--border)] text-xs text-[var(--muted)] text-center'
  const td = 'px-3 py-2.5 border-b border-[var(--border)] text-center num'

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 xl:grid-cols-3 gap-4">
        <KPI label="خزن وبنوك" value={String(rows.length)} />
        <KPI label="اتطابق منها مع الكشف" value={String(checked.length - unmatched)} tone="green" />
        <KPI label="فيها فرق مع الكشف" value={String(unmatched)} tone={unmatched ? 'red' : 'green'} />
      </div>

      <Card>
        <CardHead
          title="مطابقة الكشف"
          sub="اكتب الرصيد اللي في كشف حساب البنك أو جرد الخزنة، وبعدين احفظ المطابقة. الحفظ بيسجّل الرقمين والفرق بتاريخ الفترة اللي تحددها."
          right={
            <div className="flex items-end gap-2">
              <Field label="من"><input type="date" className={inputCls} style={{ maxWidth: 150 }} value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
              <Field label="إلى"><input type="date" className={inputCls} style={{ maxWidth: 150 }} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
            </div>
          }
        />
        {err ? <div className="px-5 py-3 text-sm text-red-600">{err}</div> : null}
        {ok ? <div className="px-5 py-3 text-sm text-green-700">{ok}</div> : null}
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead><tr>
              <th className={`${th} !text-right`}>الخزنة / البنك</th>
              <th className={th}>الحساب</th>
              <th className={th}>رصيد الحركات</th>
              <th className={th}>رصيد الدفتر</th>
              <th className={th}>رصيد الكشف / الجرد</th>
              <th className={th}>الفرق</th>
              <th className={th}>الحالة</th>
              <th className={th}></th>
            </tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={8} className="text-center py-8 text-[var(--muted)]">جارٍ التحميل...</td></tr> : rows.length === 0 ? <tr><td colSpan={8} className="text-center py-8 text-[var(--muted)]">لا توجد خزن أو بنوك</td></tr> : rows.map((r) => {
                const d = has(r.id) ? Number(r.book_balance) - Number(stmt[r.id]) : null
                return (
                  <tr key={r.id}>
                    <td className="px-3 py-2.5 border-b border-[var(--border)] text-right font-semibold">{r.name}</td>
                    <td className={td}>{r.account_code || <Pill tone="gold">غير مربوط</Pill>}</td>
                    <td className={td}>{money(r.book_balance)}</td>
                    <td className={td}>{r.account_code ? money(r.gl_balance) : '—'}</td>
                    <td className={td}><input type="number" className={`${inputCls} text-center`} style={{ maxWidth: 150, margin: '0 auto' }} value={stmt[r.id] ?? ''} onChange={(e) => setStmt((p) => ({ ...p, [r.id]: e.target.value }))} placeholder="اكتب الرصيد" /></td>
                    <td className={td}>{d === null ? '—' : money(d)}</td>
                    <td className={td}>{d === null ? <span className="text-xs text-[var(--muted)]">في انتظار الرصيد</span> : <Pill tone={toneOf(d)}>{Math.abs(d) < 0.005 ? 'مطابق' : 'فرق'}</Pill>}</td>
                    <td className={td}>
                      {has(r.id) ? (
                        <div className="flex items-center gap-1 justify-center">
                          <input className={inputCls} style={{ maxWidth: 130 }} value={note[r.id] ?? ''} onChange={(e) => setNote((p) => ({ ...p, [r.id]: e.target.value }))} placeholder="ملاحظة" />
                          <button onClick={() => saveRow(r)} disabled={busy === r.id} className="text-xs font-bold px-2.5 py-2 rounded-lg bg-[var(--primary)] text-[var(--on-accent)] disabled:opacity-60">
                            {busy === r.id ? '...' : 'حفظ'}
                          </button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHead title="المطابقات المحفوظة" sub="آخر 100 مطابقة. «مُراجَعة» معناها إن المحاسب بصّ عليها." />
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead><tr>
              <th className={`${th} !text-right`}>الخزنة / البنك</th>
              <th className={th}>من</th><th className={th}>إلى</th>
              <th className={th}>رصيد الحركات</th><th className={th}>رصيد الدفتر</th>
              <th className={th}>رصيد الكشف</th><th className={th}>الفرق</th>
              <th className={th}>الحالة</th><th className={th}>ملاحظة</th><th className={th}></th>
            </tr></thead>
            <tbody>
              {hist.length === 0 ? <tr><td colSpan={10} className="text-center py-8 text-[var(--muted)]">مفيش مطابقات محفوظة بعد</td></tr>
                : hist.map((h) => (
                  <tr key={h.id}>
                    <td className="px-3 py-2.5 border-b border-[var(--border)] text-right font-semibold">{h.account_name}</td>
                    <td className={td}>{String(h.period_from).slice(0, 10)}</td>
                    <td className={td}>{String(h.period_to).slice(0, 10)}</td>
                    <td className={td}>{money(h.book_balance)}</td>
                    <td className={td}>{h.gl_balance === null ? '—' : money(h.gl_balance)}</td>
                    <td className={td}>{money(h.statement_closing)}</td>
                    <td className={td}>{money(h.diff)}</td>
                    <td className={td}><Pill tone={h.status === 'reviewed' ? 'green' : Math.abs(Number(h.diff)) < 0.005 ? 'green' : 'red'}>{h.status === 'reviewed' ? 'مُراجَعة' : Math.abs(Number(h.diff)) < 0.005 ? 'مطابق' : 'فرق'}</Pill></td>
                    <td className="px-3 py-2.5 border-b border-[var(--border)] text-right text-xs text-[var(--muted)]">{h.note || '—'}</td>
                    <td className={td}>
                      <div className="flex gap-2 justify-center">
                        {h.status !== 'reviewed' ? <button onClick={() => setStatus(h.id, 'reviewed')} className="text-xs font-bold text-green-700">اعتماد</button> : <button onClick={() => setStatus(h.id, 'saved')} className="text-xs font-bold text-[var(--muted)]">إلغاء الاعتماد</button>}
                        <button onClick={() => del(h.id)} className="text-xs font-bold text-red-600">مسح</button>
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
