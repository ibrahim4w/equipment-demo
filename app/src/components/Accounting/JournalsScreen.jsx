import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { Card, CardHead, Pill, KPI, money, inputCls } from './accUi'

const STATUS = {
  draft: { label: 'مسودة', tone: 'gold' },
  posted: { label: 'مرحّل', tone: 'green' },
  reversed: { label: 'معكوس', tone: 'grey' },
}

export default function JournalsScreen({ onNavigate }) {
  const [journals, setJournals] = useState([])
  const [entries, setEntries] = useState([])
  const [review, setReview] = useState([])
  const [amounts, setAmounts] = useState({})
  const [filter, setFilter] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    ;(async () => {
      const [j, e, r] = await Promise.all([
        supabase.from('journals').select('*').order('id'),
        supabase.from('journal_entries').select('*').order('entry_date', { ascending: false }).limit(200),
        supabase.from('accounting_outbox').select('*').eq('status', 'needs_review'),
      ])
      if (!alive) return
      const rows = e.data || []
      setJournals(j.data || [])
      setEntries(rows)
      setReview(r.data || [])
      // سطور القيود المعروضة بس — لو قرينا أول ٥٠٠٠ سطر بس، القيود الجديدة بتطلع بمبلغ صفر
      const ids = rows.map((x) => x.id)
      const l = ids.length ? await supabase.from('journal_lines').select('entry_id,debit').in('entry_id', ids) : { data: [] }
      if (!alive) return
      const am = {}
      ;(l.data || []).forEach((x) => { am[x.entry_id] = (am[x.entry_id] || 0) + Number(x.debit || 0) })
      setAmounts(am)
      setLoading(false)
    })()
    return () => { alive = false }
  }, [])

  const jName = (id) => (journals.find((x) => x.id === id) || {}).code || '—'
  const shown = entries.filter((e) => !filter || (filter === 'reversal' ? !!e.reversal_of : e.status === filter))
  const drafts = entries.filter((e) => e.status === 'draft').length
  const month = new Date().toISOString().slice(0, 7)
  const thisMonth = entries.filter((e) => String(e.entry_date).slice(0, 7) === month).length
  const lastNo = entries.reduce((best, e) => (e.entry_no && (!best || e.id > best.id) ? e : best), null)?.entry_no

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <KPI label="قيود هذا الشهر" value={thisMonth} />
        <KPI label="مسودات لم تُرحّل" value={drafts} tone={drafts ? 'red' : 'dark'} />
        <KPI label="آخر رقم قيد" value={lastNo || '—'} />
        <KPI label="قيود محتاجة مراجعة" value={review.length} tone={review.length ? 'red' : 'green'} hint="من الترحيل التلقائي" />
      </div>

      <Card>
        <CardHead title="اليوميات" sub="كل يومية بتحكم ترقيم قيودها وحساباتها الافتراضية." />
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-[var(--muted)] text-xs">
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 80 }}>الكود</th>
                <th className="text-right px-4 py-3 border-b border-[var(--border)]">اسم اليومية</th>
                <th className="text-right px-4 py-3 border-b border-[var(--border)]">الحساب الافتراضي (مدين)</th>
                <th className="text-right px-4 py-3 border-b border-[var(--border)]">الحساب الافتراضي (دائن)</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 100 }}>عدد القيود</th>
              </tr>
            </thead>
            <tbody>
              {journals.map((j) => {
                const n = entries.filter((e) => e.journal_id === j.id).length
                return (
                  <tr key={j.id}>
                    <td className="px-4 py-2.5 text-center num font-bold border-b border-[var(--border)]">{j.code}</td>
                    <td className="px-4 py-2.5 border-b border-[var(--border)] font-semibold">{j.name}</td>
                    <td className="px-4 py-2.5 border-b border-[var(--border)] text-xs text-[var(--muted)]">{j.default_debit_code || '—'}</td>
                    <td className="px-4 py-2.5 border-b border-[var(--border)] text-xs text-[var(--muted)]">{j.default_credit_code || '—'}</td>
                    <td className="px-4 py-2.5 text-center num border-b border-[var(--border)]">{n}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHead
          title="آخر القيود"
          sub="المسودة قابلة للتعديل. القيد المرحّل ثابت لا يُعدَّل — يُعالج بقيد عكسي."
          right={(
            <>
              <select className={inputCls} style={{ width: 130 }} value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="">الكل</option>
                <option value="draft">مسودات</option>
                <option value="posted">مرحّل</option>
                <option value="reversal">قيود عكسية</option>
              </select>
              <button type="button" className="px-4 py-2 rounded-lg bg-[var(--primary)] text-white text-sm font-bold" onClick={() => onNavigate && onNavigate('journalEntry')}>+ قيد يدوي</button>
            </>
          )}
        />
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-[var(--muted)] text-xs">
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 130 }}>رقم القيد</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 100 }}>التاريخ</th>
                <th className="text-right px-4 py-3 border-b border-[var(--border)]">البيان</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 90 }}>اليومية</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 120 }}>المبلغ</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 100 }}>الحالة</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 90 }}></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="text-center py-8 text-[var(--muted)]">جارٍ التحميل...</td></tr>
              ) : shown.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-8 text-[var(--muted)]">لا توجد قيود مطابقة</td></tr>
              ) : shown.map((e) => {
                const st = STATUS[e.status] || STATUS.draft
                return (
                  <tr key={e.id}>
                    <td className="px-4 py-2.5 text-center num font-bold border-b border-[var(--border)]">{e.entry_no || '—'}</td>
                    <td className="px-4 py-2.5 text-center num border-b border-[var(--border)]">{String(e.entry_date).split('-').reverse().join('/')}</td>
                    <td className="px-4 py-2.5 border-b border-[var(--border)]">
                      {e.reversal_of ? <Pill tone="grey">عكسي</Pill> : null}
                      <span className={e.reversal_of ? 'ms-2' : ''}>{e.description || '—'}</span>
                    </td>
                    <td className="px-4 py-2.5 text-center border-b border-[var(--border)]"><Pill>{jName(e.journal_id)}</Pill></td>
                    <td className="px-4 py-2.5 text-center num border-b border-[var(--border)] font-semibold">{money(amounts[e.id] || 0)}</td>
                    <td className="px-4 py-2.5 text-center border-b border-[var(--border)]"><Pill tone={st.tone}>{st.label}</Pill></td>
                    <td className="px-4 py-2.5 text-center border-b border-[var(--border)]">
                      <button type="button" className="text-xs font-bold text-[var(--primary)] hover:underline" onClick={() => onNavigate && onNavigate('journalEntry', { entryId: e.id })}>فتح</button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {review.length > 0 && (
        <Card>
          <CardHead title="قيود محتاجة مراجعة" sub="مستندات حُفظت، وقيدها لم يُرحَّل. المستند محفوظ، والقيد يحتاج مراجعة." right={<Pill tone="red">{review.length}</Pill>} />
          <div className="p-4 space-y-2">
            {review.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-3 border border-[var(--border)] rounded-lg px-3 py-2">
                <div className="text-xs"><b>{r.doc_type}</b> #{r.doc_id}</div>
                <div className="text-xs text-red-600 flex-1">{r.error || 'خطأ غير معروف'}</div>
                <Pill tone="gold">محاولات {r.attempts || 0}</Pill>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
