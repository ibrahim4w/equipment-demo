import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { Card, CardHead, KPI, Pill, money, inputCls, Field } from './accUi'
import { localDate, monthStart } from '../../utils/dates'

// الأرصدة الافتتاحية: بتقترح الأرصدة من بياناتك الموجودة (رصيد المورد الافتتاحي،
// افتتاحي الخزن، أرصدة العملاء، مخزون السولار)، وتقدر تعدّل أي سطر أو تضيف سطر.
// بعد الحفظ بيتعمل قيد واحد في يومية OPN، والفرق بيتحمل على 6201 «قيد افتتاحي (حساب مقابل)».
const num = (v) => { const n = Number(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0 }


export default function OpeningBalances() {
  const [rows, setRows] = useState([])
  const [status, setStatus] = useState(null)
  const [accounts, setAccounts] = useState([])
  const [date, setDate] = useState(() => localDate())
  const [replace, setReplace] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')

  async function load() {
    setLoading(true); setErr('')
    const [sug, st, acc] = await Promise.all([
      supabase.rpc('acc_opening_suggestions'),
      supabase.rpc('acc_opening_status'),
      supabase.from('accounts').select('code,name').eq('is_postable', true).eq('is_active', true).order('code'),
    ])
    if (sug.error) setErr(sug.error.message)
    else setRows((sug.data || []).map((r) => ({
      account_code: r.account_code || '', account_name: '', label: r.label || '',
      party_type: r.party_type || '', party_id: r.party_id ?? null,
      debit: r.debit ? String(r.debit) : '', credit: r.credit ? String(r.credit) : '',
    })))
    if (!st.error) setStatus(st.data)
    if (!acc.error) setAccounts(acc.data || [])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const nameOf = useMemo(() => {
    const m = {}
    accounts.forEach((a) => { m[a.code] = a.name })
    return m
  }, [accounts])

  const totD = rows.reduce((s, r) => s + num(r.debit), 0)
  const totC = rows.reduce((s, r) => s + num(r.credit), 0)
  const diff = Math.round((totD - totC) * 100) / 100
  const done = status?.done === true

  const set = (i, k, v) => setRows((p) => p.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  const addRow = () => setRows((p) => [...p, { account_code: '', account_name: '', label: '', party_type: '', party_id: null, debit: '', credit: '' }])
  const delRow = (i) => setRows((p) => p.filter((_, j) => j !== i))

  async function save() {
    setErr(''); setOk('')
    const lines = rows
      .filter((r) => r.account_code && (num(r.debit) > 0 || num(r.credit) > 0))
      .map((r) => ({
        account_code: r.account_code, debit: num(r.debit), credit: num(r.credit),
        description: r.label || 'رصيد افتتاحي',
        party_type: r.party_type || null, party_id: r.party_id || null,
      }))
    if (lines.length === 0) { setErr('مفيش سطور فيها مبالغ. اكتب مدين أو دائن في سطر واحد على الأقل.'); return }
    if (done && !replace) { setErr('القيود الافتتاحية اتسجلت قبل كده. لو عايز تستبدلها علّم على «استبدال القيد السابق».'); return }
    setBusy(true)
    const { data, error } = await supabase.rpc('acc_import_opening', { p_lines: lines, p_date: date, p_replace: replace })
    setBusy(false)
    if (error) { setErr(error.message); return }
    setOk(`تم تسجيل القيد الافتتاحي رقم ${data.entry_no} بتاريخ ${data.date} — ${data.lines} سطر، إجمالي مدين ${money(data.total_debit)}، والفرق ${money(data.difference)} اتحمل على حساب 6201.`)
    setReplace(false)
    load()
  }

  const th = 'px-3 py-3 border-b border-[var(--border)] text-xs text-[var(--muted)] text-center'
  const td = 'px-3 py-2 border-b border-[var(--border)] text-center'

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <KPI label="حالة القيد الافتتاحي" value={done ? 'مسجَّل' : 'لسه'} tone={done ? 'green' : 'red'} hint={done ? status.entry_no : 'مفيش قيد افتتاحي'} />
        <KPI label="إجمالي المدين" value={money(totD)} tone="blue" />
        <KPI label="إجمالي الدائن" value={money(totC)} tone="blue" />
        <KPI label="الفرق" value={money(diff)} tone={Math.abs(diff) < 0.005 ? 'green' : 'red'} hint="بيتحمل على 6201" />
      </div>

      <Card>
        <CardHead
          title="الأرصدة الافتتاحية"
          sub="الأرقام دي مقترحة من بياناتك (رصيد المورد الافتتاحي، افتتاحي الخزن، أرصدة العملاء، مخزون السولار). عدّل أي رقم، امسح سطر مش محتاجه، أو ضيف سطر لحساب تاني. الفرق بين المدين والدائن بيتحمل تلقائي على 6201 «قيد افتتاحي (حساب مقابل)» — راجعه مع المحاسب قبل الحفظ."
          right={<>
            <Field label="تاريخ القيد"><input type="date" className={inputCls} style={{ maxWidth: 160 }} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <button onClick={addRow} className="text-xs font-bold px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg-light)]">+ سطر</button>
          </>}
        />
        {err ? <div className="px-5 py-3 text-sm text-red-600">{err}</div> : null}
        {ok ? <div className="px-5 py-3 text-sm text-green-700">{ok}</div> : null}
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead><tr>
              <th className={`${th} !text-right`}>البيان</th>
              <th className={th}>الحساب</th>
              <th className={th}>مدين</th>
              <th className={th}>دائن</th>
              <th className={th}></th>
            </tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={5} className="text-center py-8 text-[var(--muted)]">جارٍ التحميل...</td></tr>
                : rows.length === 0 ? <tr><td colSpan={5} className="text-center py-8 text-[var(--muted)]">مفيش أرصدة مقترحة — ضيف سطر يدوي</td></tr>
                  : rows.map((r, i) => (
                    <tr key={i}>
                      <td className="px-3 py-2 border-b border-[var(--border)] text-right">
                        <input className={inputCls} value={r.label} onChange={(e) => set(i, 'label', e.target.value)} placeholder="البيان" />
                      </td>
                      <td className={td}>
                        <select className={inputCls} style={{ maxWidth: 260, margin: '0 auto' }} value={r.account_code} onChange={(e) => set(i, 'account_code', e.target.value)}>
                          <option value="">— اختر —</option>
                          {accounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
                        </select>
                        {r.account_code && !nameOf[r.account_code] ? <Pill tone="red">حساب غير موجود</Pill> : null}
                      </td>
                      <td className={td}><input type="number" className={`${inputCls} text-center`} style={{ maxWidth: 140, margin: '0 auto' }} value={r.debit} onChange={(e) => set(i, 'debit', e.target.value)} placeholder="0" /></td>
                      <td className={td}><input type="number" className={`${inputCls} text-center`} style={{ maxWidth: 140, margin: '0 auto' }} value={r.credit} onChange={(e) => set(i, 'credit', e.target.value)} placeholder="0" /></td>
                      <td className={td}><button onClick={() => delRow(i)} className="text-xs text-red-600 font-bold">مسح</button></td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-4 border-t border-[var(--border)] flex flex-wrap items-center gap-3 justify-between">
          <div className="flex items-center gap-3">
            {done ? (
              <label className="flex items-center gap-2 text-xs text-[var(--muted)]">
                <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
                استبدال القيد السابق (بيعكس القديم ويعمل جديد)
              </label>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <Pill tone={Math.abs(diff) < 0.005 ? 'green' : 'gold'}>
              {Math.abs(diff) < 0.005 ? 'مدين = دائن' : `الفرق ${money(diff)} هيتحمل على 6201`}
            </Pill>
            <button onClick={save} disabled={busy} className="text-sm font-bold px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--on-accent)] disabled:opacity-60">
              {busy ? 'جارٍ الحفظ...' : 'ترحيل الأرصدة الافتتاحية'}
            </button>
          </div>
        </div>
      </Card>

      {done ? (
        <Card>
          <CardHead title="القيد الافتتاحي المسجَّل" sub="لو عدّلت أي رصيد، علّم على «استبدال» واحفظ تاني — القديم بيتعكس ويتعمل قيد جديد." />
          <div className="px-5 py-4 text-sm flex flex-wrap gap-6">
            <div><span className="text-[var(--muted)] text-xs">رقم القيد: </span><b>{status.entry_no}</b></div>
            <div><span className="text-[var(--muted)] text-xs">التاريخ: </span><b>{status.date}</b></div>
            <div><span className="text-[var(--muted)] text-xs">السطور: </span><b>{status.lines}</b></div>
            <div><span className="text-[var(--muted)] text-xs">المدين: </span><b className="num">{money(status.debit)}</b></div>
            <div><span className="text-[var(--muted)] text-xs">الدائن: </span><b className="num">{money(status.credit)}</b></div>
          </div>
        </Card>
      ) : null}
    </div>
  )
}
