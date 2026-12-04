import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { handleSessionExpired } from '../../utils/authErrors'
import SearchableSelect from '../common/SearchableSelect'
import NumberField from '../common/NumberField'
import { useToast } from '../common/Toast'
import { localDate } from '../../utils/dates'
import { scopeClientsQuery } from '../../utils/siteScope'
import Attachments from '../common/Attachments'

/**
 * تعديل توريد (زي تعديل العملية): نفس حقول فورم التسجيل.
 * الصلاحية: المدير أو اللي سجّل التوريد (القاعدة في قاعدة البيانات بتفرض ده برضه).
 * إجمالي الأمتار بيتحسب في القاعدة (نقلات × تكعيب) فمابنبعتوش.
 */
export default function SupplyEdit({ supply, currentUser, onClose, onSaved }) {
  const showToast = useToast()
  const [itemId, setItemId] = useState(supply.item_id ?? '')
  const [date, setDate] = useState(supply.supply_date)
  const [clientId, setClientId] = useState(supply.client_id ?? '')
  const [tripCount, setTripCount] = useState(String(supply.trip_count ?? ''))
  const [cubicCapacity, setCubicCapacity] = useState(String(supply.cubic_capacity ?? ''))
  const [notes, setNotes] = useState(supply.notes || '')
  const [items, setItems] = useState([])
  const [clients, setClients] = useState([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    ;(async () => {
      const { data: it } = await supabase.from('supply_items').select('id, name, code, status')
      // البند الحالي يفضل ظاهر حتى لو اتوقف، وغيره بس النشط
      setItems(
        (it || [])
          .filter((i) => i.status === 'نشط' || i.id === supply.item_id)
          .map((i) => ({ value: i.id, label: `${i.name} (${i.code})` }))
      )
      let cq = supabase.from('clients').select('id, name, code, status')
      cq = scopeClientsQuery(cq, currentUser)
      const { data: cli } = await cq
      setClients(
        (cli || [])
          .filter((c) => c.status === 'نشط' || c.id === supply.client_id)
          .map((c) => ({ value: c.id, label: `${c.name} (${c.code})` }))
      )
    })()
  }, [])

  const totalMeters =
    tripCount && cubicCapacity ? (parseFloat(tripCount) * parseFloat(cubicCapacity)).toLocaleString('en-US') : '—'

  async function handleSubmit(e) {
    e.preventDefault()
    if (!itemId) return showToast('اختر البند', 'error')
    if (!clientId) return showToast('اختر العميل', 'error')
    if (!(parseFloat(tripCount) > 0) || !(parseFloat(cubicCapacity) > 0)) {
      return showToast('أدخل عدد النقلات والتكعيب (أكبر من صفر)', 'error')
    }
    // تاريخ في المستقبل (غالبًا غلطة كتابة زي سنة غلط)
    if (date > localDate(new Date(Date.now() + 86400000))) {
      return showToast('التاريخ ده في المستقبل، راجع التاريخ', 'error')
    }

    setLoading(true)
    const { data, error } = await supabase
      .from('supplies')
      .update({
        item_id: itemId,
        supply_date: date,
        client_id: clientId,
        trip_count: parseFloat(tripCount),
        cubic_capacity: parseFloat(cubicCapacity),
        notes: notes.trim() || null,
      })
      .eq('id', supply.id)
      .select('id')
    setLoading(false)

    if (error) {
      if (await handleSessionExpired(error)) return
      showToast('حدث خطأ أثناء الحفظ: ' + error.message, 'error')
      return
    }
    if (!data || data.length === 0) {
      showToast('ما اتحفظش التعديل — الصلاحيات مش مسموحة', 'error')
      return
    }
    showToast('تم تعديل التوريد', 'success')
    onSaved?.()
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="w-full max-w-xl max-h-[92vh] overflow-y-auto bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6">
          <div className="flex justify-between items-center mb-5">
            <h3 className="text-lg font-bold text-[var(--text-dark)]">تعديل التوريد رقم {supply.id}</h3>
            <button onClick={onClose} className="text-[var(--muted)] hover:text-[var(--text-dark)] text-xl leading-none">
              ✕
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <SearchableSelect label="البند" options={items} value={itemId} onChange={setItemId} placeholder="اختر البند" />

            <div>
              <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">التاريخ</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-3 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
              />
            </div>

            <SearchableSelect label="العميل" options={clients} value={clientId} onChange={setClientId} placeholder="اختر العميل" />
            <NumberField label="عدد النقلات" value={tripCount} onChange={setTripCount} />
            <NumberField label="التكعيب (متر مكعب)" value={cubicCapacity} onChange={setCubicCapacity} />

            <div className="px-4 py-3 rounded-md bg-[var(--bg-light)] border border-[var(--border)] flex justify-between items-center">
              <span className="text-[var(--muted)] text-sm font-semibold">إجمالي الأمتار</span>
              <span className="text-[var(--text-dark)] font-bold text-lg">{totalMeters}</span>
            </div>

            <div>
              <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">ملاحظات (اختياري)</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-3 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="submit"
                disabled={loading}
                className="flex-1 py-3 rounded-md bg-[var(--primary)] text-white font-bold text-sm hover:bg-[var(--primary-hover)] disabled:bg-[var(--muted)] transition-colors"
              >
                {loading ? 'جارٍ الحفظ...' : 'حفظ التعديل'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-3 rounded-md bg-transparent border border-[var(--border)] text-[var(--text-dark)] font-semibold text-sm hover:bg-[var(--bg-light)] transition-colors"
              >
                إلغاء
              </button>
            </div>
          </form>
          <Attachments supplyId={supply.id} currentUser={currentUser} />
        </div>
      </div>
    </div>
  )
}
