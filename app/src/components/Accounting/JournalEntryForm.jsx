import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { localDate } from '../../utils/dates'
import { Card, CardHead, Pill, money, ltr, inputCls } from './accUi'

const emptyLine = () => ({ account_code: '', description: '', debit: '', credit: '', cost_center: '' })

export default function JournalEntryForm({ payload, onNavigate }) {
  const [journals, setJournals] = useState([])
  const [accounts, setAccounts] = useState([])
  const [periods, setPeriods] = useState([])
  const [entry, setEntry] = useState(null)
  const [journalId, setJournalId] = useState('')
  const [date, setDate] = useState(localDate())
  const [description, setDescription] = useState('')
  const [costCenter, setCostCenter] = useState('')
  const [lines, setLines] = useState([emptyLine(), emptyLine()])
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [reversedBy, setReversedBy] = useState(null)

  const entryId = payload && payload.entryId

  useEffect(() => {
    let alive = true
    ;(async () => {
      const [j, a, p] = await Promise.all([
        supabase.from('journals').select('*').order('id'),
        supabase.from('accounts').select('*').eq('is_postable', true).order('code'),
        supabase.from('fiscal_periods').select('*').order('start_date'),
      ])
      if (!alive) return
      setJournals(j.data || [])
      setAccounts(a.data || [])
      setPeriods(p.data || [])
      if (entryId) {
        const rv = await supabase.from('journal_entries').select('entry_no').eq('reversal_of', entryId)
        setReversedBy((rv.data && rv.data[0] && rv.data[0].entry_no) || null)
        const { data } = await supabase.rpc('acc_entry_detail', { p_entry: entryId })
        if (data) {
          setEntry(data)
          setJournalId(String(data.journal_id))
          setDate(data.entry_date)
          setDescription(data.description || '')
          setLines((data.lines || []).map((l) => ({
            account_code: l.account_code, description: l.description || '',
            debit: Number(l.debit) ? String(l.debit) : '', credit: Number(l.credit) ? String(l.credit) : '',
            cost_center: l.cost_center || '',
          })))
        }
      }
    })()
    return () => { alive = false }
  }, [entryId])

  const totals = useMemo(() => {
    const d = lines.reduce((s, l) => s + Number(l.debit || 0), 0)
    const c = lines.reduce((s, l) => s + Number(l.credit || 0), 0)
    return { debit: Math.round(d * 100) / 100, credit: Math.round(c * 100) / 100, diff: Math.round((d - c) * 100) / 100 }
  }, [lines])

  const period = periods.find((p) => date >= p.start_date && date <= p.end_date)
  const balanced = totals.debit > 0 && totals.debit === totals.credit
  const readOnly = entry && entry.status !== 'draft'

  const setLine = (i, patch) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)))
  const addLine = () => setLines((ls) => [...ls, emptyLine()])
  const removeLine = (i) => setLines((ls) => (ls.length <= 2 ? ls : ls.filter((_, k) => k !== i)))

  const save = async (post) => {
    setBusy(true); setMsg(null)
    const payloadLines = lines.filter((l) => l.account_code && (Number(l.debit) || Number(l.credit)))
      .map((l) => ({ ...l, cost_center: l.cost_center || costCenter || null, debit: Number(l.debit || 0), credit: Number(l.credit || 0) }))
    const { data, error } = await supabase.rpc('acc_save_entry', {
      p_journal_id: Number(journalId), p_entry_date: date, p_description: description, p_lines: payloadLines, p_post: post,
    })
    setBusy(false)
    if (error || (data && data.__error)) { setMsg({ tone: 'red', text: (error && error.message) || data.__error }); return }
    setMsg({ tone: 'green', text: post ? `تم ترحيل القيد ${data.entry_no || ''}` : 'تم حفظ المسودة' })
    if (post) onNavigate && onNavigate('journals')
  }

  const postExisting = async () => {
    setBusy(true); setMsg(null)
    const { data, error } = await supabase.rpc('acc_post_entry', { p_entry: entry.id })
    setBusy(false)
    if (error || (data && data.__error)) { setMsg({ tone: 'red', text: (error && error.message) || data.__error }); return }
    setMsg({ tone: 'green', text: 'تم ترحيل القيد' })
    onNavigate && onNavigate('journals')
  }

  const reverse = async () => {
    setBusy(true); setMsg(null)
    const { data, error } = await supabase.rpc('acc_reverse_entry', { p_entry: entry.id, p_date: localDate(), p_reason: 'تصحيح' })
    setBusy(false)
    if (error || (data && data.__error)) { setMsg({ tone: 'red', text: (error && error.message) || data.__error }); return }
    setMsg({ tone: 'green', text: `تم إنشاء قيد عكسي ${data.entry_no}` })
  }

  return (
    <div className="space-y-4">
      <Card>
        <div className="px-5 py-4 flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="block text-[11.5px] text-[var(--muted)] font-semibold mb-1.5">اليومية</span>
            <select className={inputCls} value={journalId} onChange={(e) => setJournalId(e.target.value)} disabled={!!entry}>
              <option value="">اختر اليومية</option>
              {journals.map((j) => <option key={j.id} value={j.id}>{j.code} — {j.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="block text-[11.5px] text-[var(--muted)] font-semibold mb-1.5">رقم القيد</span>
            <div className={`${inputCls} num`} style={{ minWidth: 150 }}>{entry?.entry_no || 'تلقائي عند الترحيل'}</div>
          </label>
          <label className="block">
            <span className="block text-[11.5px] text-[var(--muted)] font-semibold mb-1.5">التاريخ</span>
            <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} disabled={readOnly} />
          </label>
          <label className="block">
            <span className="block text-[11.5px] text-[var(--muted)] font-semibold mb-1.5">الفترة</span>
            <div className={`${inputCls} ${period && period.status === 'closed' ? 'text-red-600' : ''}`} style={{ minWidth: 170 }}>
              {period ? <>{period.status === 'closed' ? 'مقفولة' : 'مفتوحة'} <span dir="ltr">{String(period.start_date).slice(0, 7)}</span></> : 'لا توجد فترة مالية'}
            </div>
          </label>
          <label className="block">
            <span className="block text-[11.5px] text-[var(--muted)] font-semibold mb-1.5">مركز التكلفة</span>
            <input className={inputCls} value={costCenter} onChange={(e) => setCostCenter(e.target.value)} placeholder="موقع العين السخنة" />
          </label>
          <div className="ms-auto flex items-center gap-2">
            {entry && entry.status === 'draft' && (
              <button type="button" disabled={busy} className="px-4 py-2 rounded-lg bg-[var(--primary)] text-white text-sm font-bold disabled:opacity-50" onClick={postExisting}>ترحيل القيد</button>
            )}
            {entry && entry.status === 'posted' && !reversedBy && (
              <button type="button" disabled={busy} className="px-4 py-2 rounded-lg border border-[var(--border)] text-sm font-bold" onClick={reverse}>قيد عكسي</button>
            )}
            {entry && entry.status === 'posted' && reversedBy && (
              <span className="text-xs font-bold text-[var(--muted)]">اتعمل له قيد عكسي {reversedBy}</span>
            )}
            {!readOnly && (
              <>
                <button type="button" disabled={busy} className="px-4 py-2 rounded-lg border border-[var(--border)] text-sm font-bold disabled:opacity-50" onClick={() => save(false)}>حفظ كمسودة</button>
                <button type="button" disabled={busy || !balanced} className="px-4 py-2 rounded-lg bg-[var(--primary)] text-white text-sm font-bold disabled:opacity-40" onClick={() => save(true)}>ترحيل</button>
              </>
            )}
            <button type="button" className="px-3 py-2 rounded-lg text-sm font-bold text-[var(--muted)]" onClick={() => onNavigate && onNavigate('journals')}>رجوع</button>
          </div>
        </div>
        <div className="px-5 pb-4">
          <input className={inputCls} placeholder="بيان القيد" value={description} onChange={(e) => setDescription(e.target.value)} disabled={readOnly} />
        </div>
        {msg ? (
          <div className={`mx-5 mb-4 text-sm rounded-lg px-3 py-2 ${msg.tone === 'red' ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>{msg.text}</div>
        ) : null}
      </Card>

      <Card>
        <CardHead
          title="سطور القيد"
          sub="كل سطر: حساب + مدين أو دائن. لا يُرحَّل القيد إلا إذا تساوى المدين مع الدائن."
          right={(
            <>
              {balanced ? <Pill tone="green">متوازن</Pill> : <Pill tone="gold">الفرق {money(totals.diff)}</Pill>}
              {!readOnly && <button type="button" className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs font-bold" onClick={addLine}>+ سطر</button>}
            </>
          )}
        />
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-[var(--muted)] text-xs">
                <th className="px-2 py-3 border-b border-[var(--border)]" style={{ width: 40 }}>#</th>
                <th className="text-right px-3 py-3 border-b border-[var(--border)]" style={{ width: 260 }}>الحساب</th>
                <th className="text-right px-3 py-3 border-b border-[var(--border)]">البيان</th>
                <th className="text-center px-3 py-3 border-b border-[var(--border)]" style={{ width: 140 }}>مركز التكلفة</th>
                <th className="text-center px-3 py-3 border-b border-[var(--border)]" style={{ width: 120 }}>مدين</th>
                <th className="text-center px-3 py-3 border-b border-[var(--border)]" style={{ width: 120 }}>دائن</th>
                <th style={{ width: 40 }}></th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i}>
                  <td className="px-2 py-2 text-center text-[var(--muted)] border-b border-[var(--border)] num">{i + 1}</td>
                  <td className="px-3 py-2 border-b border-[var(--border)]">
                    <select className={inputCls} value={l.account_code} disabled={readOnly} onChange={(e) => setLine(i, { account_code: e.target.value })}>
                      <option value="">اختر الحساب</option>
                      {accounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
                    </select>
                  </td>
                  <td className="px-3 py-2 border-b border-[var(--border)]">
                    <input className={inputCls} value={l.description} disabled={readOnly} onChange={(e) => setLine(i, { description: e.target.value })} />
                  </td>
                  <td className="px-3 py-2 border-b border-[var(--border)]">
                    <input className={inputCls} value={l.cost_center} disabled={readOnly} onChange={(e) => setLine(i, { cost_center: e.target.value })} />
                  </td>
                  <td className="px-3 py-2 border-b border-[var(--border)]">
                    <input className={`${inputCls} num text-center`} inputMode="decimal" value={l.debit} disabled={readOnly} onChange={(e) => setLine(i, { debit: e.target.value, credit: '' })} />
                  </td>
                  <td className="px-3 py-2 border-b border-[var(--border)]">
                    <input className={`${inputCls} num text-center`} inputMode="decimal" value={l.credit} disabled={readOnly} onChange={(e) => setLine(i, { credit: e.target.value, debit: '' })} />
                  </td>
                  <td className="text-center border-b border-[var(--border)]">
                    {!readOnly && <button type="button" className="text-xs text-[var(--muted)] hover:text-red-600" onClick={() => removeLine(i)}>✕</button>}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-[var(--bg-light)] font-bold">
                <td colSpan={4} className="px-3 py-3 text-left">الإجمالي</td>
                <td className="px-3 py-3 text-center num">{money(totals.debit)}</td>
                <td className="px-3 py-3 text-center num">{money(totals.credit)}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
    </div>
  )
}
