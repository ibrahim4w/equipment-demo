import { useState, useMemo } from 'react'
import { supabase } from '../../../lib/supabaseClient'
import { useToast } from '../../common/Toast'

const inputCls =
  'w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/25'

/**
 * ربط المعدات ببنود المستخلص.
 * المستخلص بيتجمّع حسب «اسم البند» مش حسب كل معدة لوحدها. مثلًا كل عربيات القلاب ممكن يبقى
 * اسم بندها «ايجار قلاب 18م3». لو سبت الخانة فاضية بيتاخد اسم المعدة نفسه.
 */
export default function EquipmentLabelsPanel({ equipment, onSaved, defaultOpen = false }) {
  const showToast = useToast()
  const [open, setOpen] = useState(defaultOpen)
  const [search, setSearch] = useState('')
  const [edits, setEdits] = useState({}) // { [id]: نص الخانة }
  const [saving, setSaving] = useState(false)

  const existingLabels = useMemo(
    () => [...new Set(equipment.map((e) => (e.extract_label || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar')),
    [equipment]
  )

  const visible = equipment.filter((e) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return `${e.type} ${e.code} ${e.extract_label || ''}`.toLowerCase().includes(q)
  })

  // البنود اللي فيها معدات بالساعة وبالنقلة مع بعض (غالبًا غلط في الربط)
  const mixedUnits = useMemo(() => {
    const byLabel = new Map()
    for (const e of equipment) {
      const label = (edits[e.id] ?? e.extract_label ?? '').trim() || e.type
      if (!byLabel.has(label)) byLabel.set(label, new Set())
      byLabel.get(label).add(e.pricing_type)
    }
    return [...byLabel.entries()].filter(([, s]) => s.size > 1).map(([l]) => l)
  }, [equipment, edits])

  const changedIds = Object.keys(edits).filter((id) => {
    const e = equipment.find((x) => String(x.id) === id)
    return e && (edits[id] || '').trim() !== (e.extract_label || '').trim()
  })

  async function saveAll() {
    // أسعار العملاء والكميات السابقة بتتربط باسم البند. لو اسم بند قديم ماعادش مستخدم بعد التعديل،
    // أسعاره بتفضل مسجّلة بالاسم القديم والبند الجديد يطلع «بدون سعر» (قيمته صفر) لحد ما تنقلها.
    const labelOf = (e, label) => (label || '').trim() || e.type
    const oldKeys = new Set()
    for (const id of changedIds) {
      const e = equipment.find((x) => String(x.id) === id)
      if (e) oldKeys.add(labelOf(e, e.extract_label))
    }
    const stillUsed = new Set(
      equipment.map((e) => (changedIds.includes(String(e.id)) ? labelOf(e, edits[e.id]) : labelOf(e, e.extract_label)))
    )
    const dropped = [...oldKeys].filter((k) => !stillUsed.has(k))
    if (dropped.length > 0) {
      // العدّاد في القاعدة بيعدّ أسعار وكميات كل العملاء في كل المواقع (مش اللي المستخدم شايفه بس)، وبيشمل بنود المعدات وعربيات المياه.
      const { data: refs, error: refsError } = await supabase.rpc('count_extract_label_refs', { p_labels: dropped })
      if (refsError) {
        showToast(`تعذّر التحقق من أسعار العملاء: ${refsError.message}`, 'error')
        return
      }
      const p = { count: refs?.prices || 0 }
      const o = { count: refs?.openings || 0 }
      const n = p.count + o.count
      if (n > 0) {
        const ok = window.confirm(
          `البنود دي ماعادتش مستخدمة بعد التعديل: ${dropped.join('، ')}.\nعليها ${p.count || 0} سعر عميل و${o.count || 0} كمية سابقة مسجّلة بالاسم القديم، ومش هتتنقل لوحدها: العملاء دول هيطلع عندهم البند الجديد «بدون سعر» لحد ما تسعّره من «إعداد العميل».\nتكمل؟`
        )
        if (!ok) return
      }
    }

    setSaving(true)
    // دالة في القاعدة (مش update مباشر): بتسمح للمدير ولمستخدم التشغيل، وكل تعديل بيتسجّل في «سجل التعديلات». كله أو ولا حاجة.
    const items = changedIds.map((id) => ({ id: Number(id), label: (edits[id] || '').trim() || null }))
    const { error } = await supabase.rpc('set_equipment_extract_labels', { p_items: items })
    setSaving(false)
    if (error) {
      showToast(`تعذّر الحفظ: ${error.message}`, 'error')
      return
    }
    showToast(`تم حفظ ${changedIds.length} تعديل`)
    setEdits({})
    onSaved()
  }

  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-sm">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between p-6 text-right"
      >
        <div>
          <h3 className="font-bold text-[var(--text-dark)]">ربط المعدات ببنود المستخلص</h3>
          <p className="text-xs text-[var(--muted)] mt-1">
            بتحدد اسم البند اللي بيظهر في المستخلص لكل معدة (مثلًا كل القلابات تحت بند واحد).
          </p>
        </div>
        <span className="text-[var(--muted)]">{open ? '▴' : '▾'}</span>
      </button>

      {open && (
        <div className="px-6 pb-6 space-y-4">
          <div className="flex flex-wrap gap-3 items-center">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالاسم أو الكود..."
              className={`${inputCls} max-w-xs`}
            />
            <button
              type="button"
              disabled={saving || changedIds.length === 0}
              onClick={saveAll}
              className="px-4 py-2 rounded-md bg-[var(--primary)] text-white font-bold text-sm hover:bg-[var(--primary-hover)] disabled:bg-[var(--muted)]"
            >
              {saving ? 'جارٍ الحفظ...' : `حفظ التعديلات (${changedIds.length})`}
            </button>
          </div>

          {mixedUnits.length > 0 && (
            <div className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-lg p-3">
              تنبيه: البنود دي فيها معدات بالساعة ومعدات بالنقلة مع بعض، والكميات هتتجمع مع بعض: {mixedUnits.join('، ')}
            </div>
          )}

          <datalist id="extract-label-options">
            {existingLabels.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>

          <div className="max-h-96 overflow-y-auto border border-[var(--border)] rounded-lg divide-y divide-[var(--border)]">
            {visible.map((e) => (
              <div key={e.id} className="p-3.5 grid grid-cols-12 gap-4 items-center text-sm">
                <div className="col-span-5 font-medium text-[var(--text-dark)]">
                  {e.type} <span className="text-xs text-[var(--muted)]">({e.code})</span>
                </div>
                <div className="col-span-1 text-xs text-[var(--muted)]">{e.pricing_type === 'hourly' ? 'ساعة' : 'نقلة'}</div>
                <div className="col-span-6">
                  <input
                    list="extract-label-options"
                    value={edits[e.id] ?? e.extract_label ?? ''}
                    onChange={(ev) => setEdits({ ...edits, [e.id]: ev.target.value })}
                    placeholder={e.type}
                    className={inputCls}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
