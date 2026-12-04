import LiveEntry from '../Demo/LiveEntry'
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { handleSessionExpired } from '../../utils/authErrors'
import SearchableSelect from '../common/SearchableSelect'
import NumberField from '../common/NumberField'
import { useToast } from '../common/Toast'
import { localDate } from '../../utils/dates'
import { usePersistentState } from '../../utils/usePersistentState'
import AnimatedFormBackground from '../common/AnimatedFormBackground'
import Attachments from '../common/Attachments'
import { scopeClientsQuery } from '../../utils/siteScope'

// البند والتكعيب والعميل بيفضلوا زي ما اخترتهم بين توريد والتاني لحد ما تغيّرهم — بس طول ما انت فاتح الصفحة دي:
// لما تطلع لصفحة تانية أو تعمل خروج أو ترفريش بيتصفّروا، وزرار «تفريغ الحقول» بيصفّرهم في أي وقت.
// التاريخ هو الوحيد اللي بيفضل طول الجلسة (زي فورم تسجيل العمليات).
// (شاشة «تم الحفظ» بتعرض ملخص اللي اتسجّل عشان لو حاجة فاضلة غلط تتلاحظ فورًا.)
const LAST_SUPPLY_DATE_KEY = 'eq_last_supply_date'

export default function SupplyForm({ currentUser }) {
  const showToast = useToast()
  const [itemId, setItemId] = useState('')
  const [date, setDate] = usePersistentState(LAST_SUPPLY_DATE_KEY, () => localDate())
  const [clientId, setClientId] = useState('')
  const [tripCount, setTripCount] = useState('')
  const [cubicCapacity, setCubicCapacity] = useState('')
  const [notes, setNotes] = useState('')

  const [items, setItems] = useState([])
  const [clients, setClients] = useState([])

  const [loading, setLoading] = useState(false)
  // بعد الحفظ: بنعرض صفحة «تم الحفظ» (إرفاق ملف أو تسجيل توريد جديد) زي شاشة تسجيل العمليات
  const [savedSupplyId, setSavedSupplyId] = useState(null)
  const [savedSummary, setSavedSummary] = useState(null) // ملخص اللي اتسجّل (بيظهر في شاشة «تم الحفظ»)

  async function loadReferenceData() {
    const { data: it } = await supabase.from('supply_items').select('id, name, code').eq('status', 'نشط')
    setItems((it || []).map((i) => ({ value: i.id, label: `${i.name} (${i.code})` })))
    // لو البند المحفوظ اتوقف أو اتمسح، منسيبوش متحدد من غير ما يظهر
    setItemId((cur) => (cur && !(it || []).some((i) => i.id === cur) ? '' : cur))

    let cliQuery = supabase.from('clients').select('id, name, code').eq('status', 'نشط')
    cliQuery = scopeClientsQuery(cliQuery, currentUser)
    const { data: cli } = await cliQuery
    setClients((cli || []).map((c) => ({ value: c.id, label: `${c.name} (${c.code})` })))
  }

  useEffect(() => {
    loadReferenceData()
  }, [])

  function resetForm() {
    setTripCount('')
    setNotes('')
    setSavedSupplyId(null)
    setSavedSummary(null)
    // التاريخ والبند والتكعيب والعميل بيفضلوا زي ما اخترتهم لحد ما تغيّرهم — عدد النقلات والبيان بس هما اللي بيتفضّوا
  }

  // زرار «تفريغ الحقول»: بيفضّي كل حاجة (البند والتكعيب والعميل كمان) — التاريخ بس بيفضل
  function clearAllFields() {
    resetForm()
    setItemId('')
    setClientId('')
    setCubicCapacity('')
  }

  const totalMeters =
    tripCount && cubicCapacity ? (parseFloat(tripCount) * parseFloat(cubicCapacity)).toLocaleString('en-US') : '—'

  async function handleSubmit(e) {
    e.preventDefault()

    if (!itemId) {
      showToast('اختر البند', 'error')
      return
    }
    if (!clientId) {
      showToast('اختر العميل', 'error')
      return
    }
    if (!tripCount || !cubicCapacity) {
      showToast('أدخل عدد النقلات والتكعيب', 'error')
      return
    }
    // تاريخ في المستقبل (غالبًا غلطة كتابة زي سنة غلط) هيدخل في حسابات شهر ماجاش لسه
    if (date > localDate(new Date(Date.now() + 86400000))) {
      showToast('التاريخ ده في المستقبل، راجع التاريخ', 'error')
      return
    }

    setLoading(true)

    const payload = {
      supply_date: date,
      item_id: itemId,
      client_id: clientId,
      trip_count: parseFloat(tripCount),
      cubic_capacity: parseFloat(cubicCapacity),
      notes: notes || null,
      created_by: currentUser.id,
    }

    const { data: inserted, error } = await supabase.from('supplies').insert(payload).select('id').single()

    setLoading(false)

    if (error) {
      if (await handleSessionExpired(error)) return // التطبيق هيرجّعك لشاشة الدخول برسالة
      showToast('حدث خطأ أثناء الحفظ: ' + error.message, 'error')
      return
    }

    showToast('تم حفظ التوريد بنجاح', 'success')
    setSavedSummary([
      ['البند', items.find((i) => i.value === payload.item_id)?.label || '—'],
      ['العميل', clients.find((c) => c.value === payload.client_id)?.label || '—'],
      ['التاريخ', payload.supply_date],
      ['النقلات × التكعيب', `${payload.trip_count} × ${payload.cubic_capacity}`],
      ...(payload.notes ? [['البيان', payload.notes]] : []),
    ])
    setSavedSupplyId(inserted.id)
  }

  // بعد الحفظ الناجح: شاشة تأكيد + رفع مرفق + زرار تسجيل توريد جديد (نفس شاشة العمليات)
  if (savedSupplyId) {
    return (
      <div className="max-w-2xl mx-auto p-6">
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm p-8 text-center space-y-5">
          <div className="text-green-600 text-3xl">✓</div>
          <h2 className="text-lg font-bold text-[var(--text-dark)]">تم حفظ التوريد بنجاح</h2>

          {savedSummary && (
            <div className="max-w-sm mx-auto text-right">
              <p className="text-xs text-[var(--muted)] mb-1.5">راجع اللي اتسجّل:</p>
              <div className="bg-[var(--bg-light)] border border-[var(--border)] rounded-lg divide-y divide-[var(--border)] text-sm">
                {savedSummary.map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 px-4 py-2">
                    <span className="text-[var(--muted)] shrink-0">{k}</span>
                    <span className="font-semibold text-[var(--text-dark)] text-left break-words">{String(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="max-w-sm mx-auto text-right">
            <Attachments supplyId={savedSupplyId} currentUser={currentUser} />
          </div>

          <button
            onClick={resetForm}
            className="w-full max-w-sm mx-auto block py-3 rounded-md bg-[var(--primary)] text-white font-bold text-sm hover:bg-[var(--primary-hover)] transition-colors"
          >
            تسجيل توريد جديد
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto p-6">
      <AnimatedFormBackground title="تسجيل توريد جديد">
        <div className="p-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            <SearchableSelect
              label="البند"
              options={items}
              value={itemId}
              onChange={setItemId}
              placeholder="اختر البند (مياه، رملة ردم...)"
            />

            <div>
              <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">التاريخ</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-3 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)]"
              />
              {date !== localDate() && (
                <p className="text-xs text-[var(--accent-text)] mt-1.5">
                  ⚠️ التاريخ مش النهاردة — لسه محدد آخر تاريخ اخترته قبل كده
                </p>
              )}
            </div>

            <SearchableSelect
              label="العميل"
              options={clients}
              value={clientId}
              onChange={setClientId}
              placeholder="اختر العميل"
            />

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

            <LiveEntry kind="supply" user={currentUser} draft={{ supply_date: date, item_id: itemId, client_id: clientId, trip_count: parseFloat(tripCount) || 0, cubic_capacity: parseFloat(cubicCapacity) || 0 }} />

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-md bg-[var(--primary)] text-white font-bold text-sm transition-all duration-200 hover:bg-[var(--primary-hover)] disabled:bg-[var(--muted)]"
            >
              {loading ? 'جارٍ الحفظ...' : 'حفظ التوريد'}
            </button>

            <button
              type="button"
              onClick={clearAllFields}
              className="w-full py-2.5 rounded-md bg-transparent border border-[var(--border)] text-[var(--muted)] font-semibold text-sm hover:border-[var(--accent)] hover:text-[var(--text-dark)] transition-colors"
            >
              تفريغ الحقول
            </button>
          </form>
        </div>
      </AnimatedFormBackground>
    </div>
  )
}