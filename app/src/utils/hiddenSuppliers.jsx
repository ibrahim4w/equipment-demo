import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabaseClient'

/**
 * إخفاء الموردين من شاشتين بس: «أرصدة الموردين» و«اعتماد ومراجعة الأرصدة».
 * الإخفاء مش حذف: عمود suppliers.is_hidden (sql/61) والمورد بيرجع من قسم «المخفيين».
 * لو العمود لسه مش موجود (sql/61 ما اتشغّلش) الشاشات بتشتغل زي ما هي ومفيش حاجة بتتخفي.
 */
export async function fetchHiddenSuppliers() {
  const { data, error } = await supabase.from('suppliers').select('id, code, name').eq('is_hidden', true).order('name')
  if (error) return { list: [], available: false, error }
  return { list: data || [], available: true, error: null }
}

export function useHiddenSuppliers(showToast) {
  const [hidden, setHidden] = useState([])
  const [available, setAvailable] = useState(true)
  const [busyId, setBusyId] = useState(null)

  const reload = useCallback(async () => {
    const r = await fetchHiddenSuppliers()
    setHidden(r.list)
    setAvailable(r.available)
    return r
  }, [])

  useEffect(() => { reload() }, [reload])

  const hiddenIds = new Set(hidden.map((h) => String(h.id)))
  const isHidden = (id) => hiddenIds.has(String(id))

  async function setHiddenFlag(id, value) {
    setBusyId(id)
    const { error } = await supabase.from('suppliers').update({ is_hidden: value }).eq('id', id)
    setBusyId(null)
    if (error) {
      showToast?.(/is_hidden/.test(error.message || '') ? 'اتأكد إنك شغّلت sql/61 على القاعدة الأول' : (error.message || 'تعذّر التنفيذ'), 'error')
      return false
    }
    await reload()
    return true
  }

  async function hide(id, name) {
    if (!window.confirm(`إخفاء «${name}» من الأرصدة والاعتماد والطباعة؟ بترجّعه من قسم «المخفيين» وقت ما تحب.`)) return false
    return setHiddenFlag(id, true)
  }
  const restore = (id) => setHiddenFlag(id, false)

  return { hidden, isHidden, hide, restore, busyId, available, reload }
}

export function HiddenSuppliersCard({ hidden, restore, busyId }) {
  if (!hidden.length) return null
  return (
    <div className="print:hidden rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-4 mt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b className="text-sm text-[var(--text-dark)]">
          المخفيين <span className="mr-1.5 px-2 py-0.5 rounded-full bg-[var(--bg-light)] text-xs">{hidden.length}</span>
        </b>
        <span className="text-xs text-[var(--muted)]">مش ظاهرين في الاعتماد ولا في الطباعة لحد ما ترجّعهم</span>
      </div>
      {hidden.map((h) => (
        <div key={h.id} className="flex items-center justify-between gap-3 py-2.5 mt-2.5 border-t border-[var(--border)]">
          <div><b className="text-sm text-[var(--text-dark)]">{h.name}</b> <span className="text-xs text-[var(--muted)]">{h.code}</span></div>
          <button type="button" disabled={busyId === h.id} onClick={() => restore(h.id)} className="px-3.5 py-1.5 rounded-md bg-[var(--accent)] text-[var(--on-accent,#fff)] text-xs font-bold disabled:opacity-50">إرجاع</button>
        </div>
      ))}
    </div>
  )
}

export function HideButton({ onClick, disabled }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} title="إخفاء المورد من الأرصدة والاعتماد (بترجّعه من قسم المخفيين)" className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] text-xs font-bold hover:text-[var(--text-dark)] disabled:opacity-50">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0112 6c5 0 8.5 4 9.5 6a14 14 0 01-3 3.7M6.5 7.5C4.4 8.9 3 11 2.5 12c1 2 4.5 6 9.5 6 1.4 0 2.7-.3 3.8-.8" /></svg>
      <span>إخفاء المورد</span>
    </button>
  )
}
