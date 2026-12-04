import { Fragment, useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { useToast } from '../common/Toast'
import { fetchAll } from '../../utils/fetchAll'
import { localDate, fmtDate } from '../../utils/dates'
import { num } from '../../utils/format'
import { useHiddenSuppliers, fetchHiddenSuppliers, HiddenSuppliersCard, HideButton } from '../../utils/hiddenSuppliers.jsx'

/**
 * اعتماد ومراجعة الأرصدة (للمدير) — جدول واحد:
 *  - بتختار تاريخ، فيظهر رصيد كل مورد لحد التاريخ ده بس، وبعدين الدفعات اللي اتسجّلت بعده، والرصيد بعد خصمها
 *    (زي شاشة «أرصدة الموردين»).
 *  - عمود «الاعتماد» بيقولك لو المورد اتعتمد قبل كده، ولو رصيده المعتمد اتغيّر بعد الاعتماد، وتفتح التفاصيل تعرف إيه اللي حصل.
 *  - الاعتماد بيثبّت الرصيد لحد التاريخ بعد خصم الدفعات اللي اتسجّلت بعده (sql/53)، وبعد كده غير المدير مبيقدرش يسجّل/يعدّل
 *    عملية بتاريخ جوه الفترة المعتمدة (قفل في القاعدة: sql/52).
 */

const th = 'px-3 py-2 bg-[var(--bg-light)] border border-[var(--border)] text-center text-xs text-[var(--muted)] font-semibold'
const td = 'px-3 py-2 border border-[var(--border)] text-center text-sm'
// نفس تنظيم تفصيل العميل في «ملخص الفترة»: إطار باسم المورد فوق جداوله، وحد أزرق رابط التفصيل بسطره
const thD = 'py-2 px-3 font-semibold text-[var(--muted)] text-xs border-b border-[var(--border)] text-center'
const tdD = 'py-2 px-3 text-center text-sm border-b border-[var(--border)]/50'

function fmtTime(ts) {
  if (!ts) return '—'
  try {
    return new Date(ts).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', hour12: false, dateStyle: 'short', timeStyle: 'short' })
  } catch {
    return String(ts)
  }
}

function Money({ v, signed }) {
  const n = Number(v)
  if (v == null || Number.isNaN(n)) return <span className="text-[var(--muted)]">—</span>
  const cls = signed ? (n > 0 ? 'text-green-700' : n < 0 ? 'text-red-600' : '') : ''
  return <span className={`${cls} font-semibold`} dir="ltr">{signed && n > 0 ? '+' : ''}{n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
}

export default function BalanceCheck() {
  const showToast = useToast()
  const hs = useHiddenSuppliers(showToast)
  const [asOf, setAsOf] = useState(localDate())
  const [preview, setPreview] = useState([])
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [drift, setDrift] = useState([])
  const [driftError, setDriftError] = useState('')
  const [tick, setTick] = useState(0)
  const [onlyChanged, setOnlyChanged] = useState(false)
  const [openId, setOpenId] = useState(null)
  const [details, setDetails] = useState({})
  const [busy, setBusy] = useState(false)

  // رصيد كل مورد لحد التاريخ المختار (+ الدفعات اللي بعده)
  useEffect(() => {
    if (!asOf) return undefined
    let cancelled = false
    setPreviewLoading(true)
    setPreviewError('')
    supabase.rpc('supplier_period_report', { p_from: asOf, p_to: asOf, p_supplier_ids: null }).then(({ data, error: e }) => {
      if (cancelled) return
      if (e) setPreviewError(e.message || 'تعذّر تحميل أرصدة التاريخ ده')
      else setPreview(data || [])
      setPreviewLoading(false)
    })
    return () => { cancelled = true }
  }, [asOf, tick])

  // فحص الأرصدة المعتمدة (آخر اعتماد لكل مورد مقابل رصيده دلوقتي لنفس تاريخ الاعتماد)
  const loadDrift = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('supplier_review_drift')
    if (e) setDriftError(e.message || 'تعذّر تحميل الفحص — اتأكد إنك شغّلت sql/52 على القاعدة')
    else { setDrift(data || []); setDriftError('') }
  }, [])

  useEffect(() => { loadDrift() }, [loadDrift, tick])

  async function toggle(id) {
    if (openId === id) { setOpenId(null); return }
    setOpenId(id)
    if (details[id]) return
    const { data, error: e } = await supabase.rpc('supplier_review_drift_details', { p_supplier_id: id })
    if (e) { showToast(e.message || 'تعذّر تحميل التفاصيل', 'error'); return }
    setDetails((d) => ({ ...d, [id]: data || [] }))
  }

  async function approve(items, date, label, resetIds = []) {
    if (!items.length) return
    const resetNote = resetIds.length
      ? `\n\n⚠ ${resetIds.length} مورد معتمدين لحد تاريخ أبعد من ${fmtDate(date)}. اعتماداتهم بعد ${fmtDate(date)} هتتشال، وبعدها الأرصدة تتثبّت لحد ${fmtDate(date)} (وده بيفتح الفترة اللي بعده للمستخدمين).`
      : ''
    const ok = window.confirm(
      `${label}\n\nالأرصدة هتتثبّت لحد ${fmtDate(date)} بعد خصم الدفعات اللي اتسجّلت بعده. بعد كده غير مدير النظام مش هيقدر يسجّل أو يعدّل عملية بتاريخ ${fmtDate(date)} أو قبله لنفس المورد.${resetNote}\n\nمتأكد؟`
    )
    if (!ok) return
    setBusy(true)
    if (resetIds.length) {
      const { error: re } = await supabase.rpc('reset_supplier_reviews_after', { p_supplier_ids: resetIds, p_after: date })
      if (re) { setBusy(false); showToast(re.message || 'تعذّر إرجاع الاعتماد — اتأكد إنك شغّلت sql/54', 'error'); return }
    }
    const { data, error: e } = await supabase.rpc('approve_supplier_balances', {
      p_as_of: date,
      p_items: items.map((id) => ({ supplier_id: id, note: '' })),
      p_period_from: null,
    })
    setBusy(false)
    if (e) { showToast(e.message || 'تعذّر الاعتماد', 'error'); return }
    showToast(`اتعتمد ${data?.inserted ?? items.length} مورد لحد ${fmtDate(date)}`)
    setDetails({})
    setOpenId(null)
    setTick((t) => t + 1)
  }

  async function approveAll() {
    if (!asOf) return showToast('اختار تاريخ الاعتماد', 'error')
    setBusy(true)
    let ids = []
    try {
      const list = await fetchAll(() => supabase.from('suppliers').select('id').order('id'))
      // المخفيين مش بيتعتمدوا (بنقرا قايمتهم من جديد وقت الضغط عشان تبقى حديثة)
      const hid = await fetchHiddenSuppliers()
      // لو قراية المخفيين فشلت لسبب غير إن العمود لسه مش موجود (sql/61)، منكمّلش عشان مفيش مخفي يتعتمد بالغلط
      if (hid.error && !(hid.error.code === '42703' || /is_hidden/.test(hid.error.message || ''))) throw hid.error
      const skip = new Set(hid.list.map((h) => String(h.id)))
      ids = (list || []).map((s) => s.id).filter((id) => !skip.has(String(id)))
    } catch (err) {
      setBusy(false)
      return showToast(err.message || 'تعذّر تحميل الموردين', 'error')
    }
    setBusy(false)
    // اعتماد المخفيين ما بيتلمسش أبدًا: ولا بيتعتمدوا ولا اعتماداتهم القديمة بتتشال
    const idSet = new Set(ids.map((i) => String(i)))
    const resetIds = drift.filter((d) => String(d.as_of_date).slice(0, 10) > asOf && idSet.has(String(d.supplier_id))).map((d) => d.supplier_id)
    await approve(ids, asOf, `اعتماد أرصدة كل الموردين (${ids.length} مورد)`, resetIds)
  }

  // دمج: صف لكل مورد (من أرصدة التاريخ) + حالة اعتماده
  const driftMap = Object.fromEntries(drift.map((d) => [d.supplier_id, d]))
  const merged = preview.filter((p) => !hs.isHidden(p.supplier_id)).map((p) => ({
    id: p.supplier_id,
    name: p.name,
    end: Number(p.end_balance || 0),
    later: Number(p.later_payments || 0),
    laterCount: p.later_payments_count,
    hasBalance: true,
    d: driftMap[p.supplier_id] || null,
  }))
  const seen = new Set(merged.map((m) => m.id))
  drift.forEach((d) => {
    if (!seen.has(d.supplier_id) && Number(d.drift) !== 0 && !hs.isHidden(d.supplier_id)) {
      merged.push({ id: d.supplier_id, name: d.supplier_name, end: 0, later: 0, laterCount: 0, hasBalance: false, d })
    }
  })
  const changedCount = drift.filter((d) => Number(d.drift) !== 0 && !hs.isHidden(d.supplier_id)).length
  const shown = onlyChanged ? merged.filter((m) => m.d && Number(m.d.drift) !== 0) : merged
  const totalEnd = shown.reduce((s, m) => s + m.end, 0)
  const totalLater = shown.reduce((s, m) => s + m.later, 0)

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-[var(--text-dark)]">اعتماد ومراجعة الأرصدة</h2>
        <p className="text-sm text-[var(--muted)]">
          اختار التاريخ فيظهر رصيد كل مورد لحد التاريخ ده بس، بعد خصم الدفعات اللي اتسجّلت بعده (زي «أرصدة الموردين»). اعتمده بعد ما تراجعه، وبعدها الجدول بيقولك لو أي رصيد معتمد اتغيّر وإيه السبب.
        </p>
      </div>

      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4">
        <div className="flex flex-wrap items-end gap-3 mb-3">
          <label className="text-sm text-[var(--muted)]">
            الأرصدة لحد تاريخ
            <input type="date" value={asOf} max={localDate()} onChange={(e) => setAsOf(e.target.value)} className="block mt-1 border border-[var(--border)] rounded-md px-3 py-2 bg-[var(--surface)] text-[var(--text-dark)]" />
          </label>
          <button type="button" disabled={busy || previewLoading} onClick={approveAll} className="px-4 py-2 rounded-md bg-[var(--accent)] text-white font-bold disabled:opacity-50">
            {busy ? 'بيتنفّذ…' : `اعتماد كل الموردين لحد ${fmtDate(asOf)}`}
          </button>
          <div className="flex-1" />
          <div className="flex border border-[var(--border)] rounded-md overflow-hidden text-sm">
            <button type="button" onClick={() => setOnlyChanged(false)} className={`px-3 py-1.5 ${!onlyChanged ? 'bg-[var(--accent)] text-white font-bold' : 'bg-[var(--surface)] text-[var(--text-dark)]'}`}>كل الموردين</button>
            <button type="button" onClick={() => setOnlyChanged(true)} className={`px-3 py-1.5 ${onlyChanged ? 'bg-[var(--accent)] text-white font-bold' : 'bg-[var(--surface)] text-[var(--text-dark)]'}`}>اللي رصيده المعتمد اتغيّر ({changedCount})</button>
          </div>
          <button type="button" onClick={() => setTick((t) => t + 1)} className="px-3 py-1.5 rounded-md border border-[var(--border)] text-sm">تحديث</button>
        </div>

        {driftError && <div className="text-sm text-red-600 mb-2">{driftError}</div>}
        {drift.length > 0 && (
          <div className={`rounded-md px-3 py-2 mb-3 text-sm ${changedCount ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-green-50 text-green-800 border border-green-200'}`}>
            {changedCount === 0
              ? `كل الأرصدة المعتمدة (${num(drift.length, 0)} مورد) لسه زي ما اتعتمدت.`
              : `${num(changedCount, 0)} مورد من ${num(drift.length, 0)} رصيدهم المعتمد اتغيّر بعد الاعتماد. اضغط «تفاصيل» جنب المورد تعرف إيه اللي حصل.`}
          </div>
        )}

        {previewLoading && <div className="text-sm text-[var(--muted)]">بيتحمّل أرصدة {fmtDate(asOf)}…</div>}
        {previewError && <div className="text-sm text-red-600">{previewError}</div>}

        {!previewLoading && !previewError && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse bg-[var(--surface)]">
              <thead>
                <tr>
                  <th className={`${th} text-right`}>المورد</th>
                  <th className={th}>الرصيد لحد {fmtDate(asOf)}</th>
                  <th className={th}>دفعات اتسجّلت بعد التاريخ</th>
                  <th className={th}>الرصيد بعد خصم الدفعات</th>
                  <th className={`${th} text-right`}>الاعتماد</th>
                  <th className={th}>إجراء</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((m) => {
                  const dr = m.d
                  const dv = dr ? Number(dr.drift) : 0
                  const rd = dr ? String(dr.as_of_date).slice(0, 10) : ''
                  const open = openId === m.id
                  return (
                    <Fragment key={m.id}>
                      <tr className={`${dv !== 0 ? 'bg-red-50/40' : ''} ${open ? 'border-r-4 border-r-[var(--accent)]' : ''}`}>
                        <td className={`${td} text-right font-semibold text-[var(--text-dark)]`}>{m.name}</td>
                        <td className={td}>{m.hasBalance ? <Money v={m.end} /> : <span className="text-[var(--muted)]">—</span>}</td>
                        <td className={td}>
                          {m.later !== 0
                            ? <span><Money v={m.later} signed /> <span className="text-xs text-[var(--muted)]">({m.laterCount})</span></span>
                            : <span className="text-[var(--muted)]">—</span>}
                        </td>
                        <td className={td}>{m.hasBalance ? <Money v={m.end + m.later} /> : <span className="text-[var(--muted)]">—</span>}</td>
                        <td className={`${td} text-right`}>
                          {!dr && <span className="text-[var(--muted)] text-xs">لسه متعتمدش</span>}
                          {dr && dv === 0 && (
                            <span className="text-green-700 text-xs font-semibold">✓ معتمد لحد {fmtDate(dr.as_of_date)} بـ {Number(dr.saved_balance || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (بعد خصم الدفعات)</span>
                          )}
                          {dr && dv !== 0 && (
                            <span className="text-red-600 text-xs font-semibold">
                              معتمد لحد {fmtDate(dr.as_of_date)} بـ {Number(dr.saved_balance || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} — واتغيّر <span dir="ltr">{dv > 0 ? '+' : ''}{Number(dv || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                            </span>
                          )}
                        </td>
                        <td className={`${td} text-center bal-act`}>
                          <div className="flex flex-col items-stretch gap-1.5">
                            {(!dr || rd < asOf || (rd === asOf && dv !== 0)) && (
                              <button type="button" disabled={busy} onClick={() => approve([m.id], asOf, `اعتماد ${m.name}`)} className="px-3 py-1 rounded-md bg-[var(--accent)] text-white text-xs font-bold disabled:opacity-50">
                                {rd === asOf ? 'إعادة اعتماد' : 'اعتماد'}
                              </button>
                            )}
                            {dr && rd > asOf && (
                              <button type="button" disabled={busy} onClick={() => approve([m.id], asOf, `إرجاع اعتماد ${m.name}`, [m.id])} className="px-3 py-1 rounded-md border border-[var(--accent)] text-[var(--accent-text)] text-xs font-bold disabled:opacity-50">
                                إرجاع الاعتماد
                              </button>
                            )}
                            {dv !== 0 && (
                              <button type="button" onClick={() => toggle(m.id)} className="px-3 py-1 rounded-md border border-[var(--border)] text-xs font-bold">{open ? 'إخفاء' : 'تفاصيل'}</button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {open && (
                        <tr className="border-r-4 border-r-[var(--accent)] border-b-4 border-b-[var(--border)]">
                          <td colSpan={6} className="p-3 bg-[var(--bg-light)]/50">
                            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl overflow-hidden">
                              <div className="flex items-center justify-between px-4 py-3 bg-[var(--bg-light)] border-b border-[var(--border)]">
                                <h3 className="font-extrabold text-sm text-[var(--text-dark)]">تفاصيل: {m.name}</h3>
                                <button type="button" onClick={() => toggle(m.id)} className="text-xs font-bold text-[var(--muted)] hover:text-[var(--text-dark)]">✕ إغلاق</button>
                              </div>
                              <div className="p-4">
                                {!details[m.id] ? (
                                  <div className="text-sm text-[var(--muted)]">بيتحمّل…</div>
                                ) : details[m.id].length === 0 ? (
                                  <div className="text-sm text-[var(--muted)]">مفيش تفاصيل.</div>
                                ) : (
                                  <table className="w-full border-collapse border border-[var(--border)] rounded-md overflow-hidden">
                                    <thead className="bg-[var(--bg-light)]">
                                      <tr>
                                        <th className={`${thD} !text-right`}>إيه اللي حصل</th>
                                        <th className={thD}>تاريخ العملية</th>
                                        <th className={`${thD} !text-right`}>البيان</th>
                                        <th className={thD}>قبل</th>
                                        <th className={thD}>بعد</th>
                                        <th className={thD}>الفرق</th>
                                        <th className={thD}>إمتى</th>
                                        <th className={thD}>بواسطة</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {details[m.id].map((x, i) => (
                                        <tr key={`${x.kind}-${x.ref_id || i}`}>
                                          <td className={`${tdD} !text-right font-semibold text-[var(--text-dark)]`}>{x.kind}{x.ref_id && x.kind.startsWith('عملية') ? ` #${x.ref_id}` : ''}</td>
                                          <td className={tdD}>{x.event_date ? fmtDate(x.event_date) : '—'}</td>
                                          <td className={`${tdD} !text-right text-[var(--muted)]`}>{x.note || '—'}</td>
                                          <td className={tdD}><Money v={x.before_amount} /></td>
                                          <td className={tdD}><Money v={x.after_amount} /></td>
                                          <td className={tdD}><Money v={x.delta} signed /></td>
                                          <td className={`${tdD} text-[var(--muted)]`}>{fmtTime(x.changed_at)}</td>
                                          <td className={`${tdD} text-[var(--muted)]`}>{x.changed_by || '—'}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
                {shown.length === 0 && (
                  <tr><td colSpan={6} className={`${td} text-[var(--muted)]`}>{onlyChanged ? 'مفيش أرصدة معتمدة اتغيّرت.' : 'مفيش أرصدة لحد التاريخ ده.'}</td></tr>
                )}
                {shown.length > 0 && (
                  <tr className="bg-[var(--bg-light)] font-bold">
                    <td className={`${td} text-right`}>الإجمالي ({num(shown.length, 0)} مورد)</td>
                    <td className={td}><Money v={totalEnd} /></td>
                    <td className={td}><Money v={totalLater} signed /></td>
                    <td className={td}><Money v={totalEnd + totalLater} /></td>
                    <td className={td}></td>
                    <td className={td}></td>
                    <td className={`${td} print:hidden`}></td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        <HiddenSuppliersCard hidden={hs.hidden} restore={hs.restore} busyId={hs.busyId} />

        <p className="text-xs text-[var(--muted)] mt-3">
          الرصيد المعتمد هو «الرصيد بعد خصم الدفعات» اللي في الجدول. الدفعات اللي بتتسجّل بعد الاعتماد بتاريخ بعد الفترة مش بتتحسب تغيير. أي عملية أو دفعة بتاريخ جوه الفترة المعتمدة هي اللي بتظهر كتغيير.
        </p>
      </div>
    </div>
  )
}
