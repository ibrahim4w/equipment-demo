import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../lib/supabaseClient'
import NumberField from '../common/NumberField'
import { fmtDateTime } from '../../utils/dates'
import { useToast } from '../common/Toast'
import SettingsPriceChangeModal from './SettingsPriceChangeModal'
import { TaxRatesCard, ExtractInfoCard } from './ExtractSettingsCards'

const SETTING_LABELS = {
  fuel_price: 'سعر لتر السولار',
  meter_price: 'سعر المتر للعربيات',
}

// شكل خانة السعر جوه الكارت: رقم كبير في النص، والوحدة جنبه
const priceInputCls =
  'w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2.5 text-[var(--text-dark)] text-2xl font-bold text-center outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/25'

export default function SettingsScreen({ onNavigate }) {
  const showToast = useToast()
  const [fuelPrice, setFuelPrice] = useState('')
  const [meterPrice, setMeterPrice] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [history, setHistory] = useState([])

  // تغيير سعر بأثر رجعي: { kind, label, current }
  const [priceTarget, setPriceTarget] = useState(null)

  // القيم الأصلية من القاعدة (للتحقق من الفرق الكبير وقت الحفظ)
  const loadedRef = useRef({ fuel: 0, meter: 0 })

  useEffect(() => {
    loadSettings()
    loadHistory()
  }, [])

  async function loadSettings() {
    setLoading(true)
    const { data } = await supabase.from('settings').select('key, value')

    const fuel = data?.find((s) => s.key === 'fuel_price')
    const meter = data?.find((s) => s.key === 'meter_price')

    setFuelPrice(fuel?.value ?? '')
    setMeterPrice(meter?.value ?? '')
    loadedRef.current = { fuel: Number(fuel?.value) || 0, meter: Number(meter?.value) || 0 }
    setLoading(false)
  }

  async function loadHistory() {
    const { data } = await supabase
      .from('settings_history')
      .select('id, setting_key, old_value, new_value, changed_at')
      .order('changed_at', { ascending: false })
      .limit(30)

    setHistory(data || [])
  }

  // آخر تاريخ تغيير لكل سعر (من نفس سجل التغييرات) — للعرض بس
  function lastChangeOf(key) {
    const row = history.find((h) => h.setting_key === key)
    return row ? fmtDateTime(row.changed_at) : '—'
  }

  function diffOf(row) {
    const from = Number(row.old_value)
    const to = Number(row.new_value)
    if (!Number.isFinite(from) || !Number.isFinite(to)) return null
    return to - from
  }

  async function handleSave(e) {
    e.preventDefault()

    // السعر لازم يكون رقم أكبر من صفر: سعر فاضي أو صفر بيوقّف تسجيل السولار/عمليات المتر
    // أو بيسجّلها بقيمة صفر. وفرق كبير عن السعر الحالي غالبًا غلطة كتابة (زي 2225 بدل 22.25).
    const fuel = Number(fuelPrice)
    const meter = Number(meterPrice)
    if (!(fuel > 0) || !(meter > 0)) {
      showToast('سعر السولار وسعر المتر لازم يكونوا أرقام أكبر من صفر', 'error')
      return
    }
    const { fuel: oldFuel, meter: oldMeter } = loadedRef.current
    const jump = (n, o) => o > 0 && Math.abs(n - o) / o > 0.3
    if (jump(fuel, oldFuel) || jump(meter, oldMeter)) {
      const ok = window.confirm(
        `الفرق كبير عن السعر الحالي (السولار ${oldFuel} ← ${fuel}، المتر ${oldMeter} ← ${meter}). ` +
          'التغيير هنا بيأثر على العمليات الجديدة بس. متأكد إن الأرقام صح؟'
      )
      if (!ok) return
    }

    setSaving(true)

    const { error: err1 } = await supabase.from('settings').update({ value: fuelPrice }).eq('key', 'fuel_price')
    const { error: err2 } = await supabase.from('settings').update({ value: meterPrice }).eq('key', 'meter_price')

    setSaving(false)

    if (err1 || err2) {
      showToast('حدث خطأ أثناء الحفظ', 'error')
      return
    }

    loadedRef.current = { fuel, meter }
    showToast('تم حفظ الإعدادات بنجاح', 'success')
    loadHistory()
  }

  if (loading) {
    return <div className="max-w-5xl mx-auto p-6 text-center text-[var(--muted)] py-16">جارٍ التحميل...</div>
  }

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-5 masaha-settings">
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm">
        <div className="px-6 pt-6 pb-2">
          <h2 className="masaha-original-title text-xl font-bold text-[var(--text-dark)]">الأسعار العامة</h2>
          <p className="text-[var(--muted)] text-sm mt-1.5 leading-relaxed">
            الأسعار دي بتتستخدم تلقائيًا في أي عملية جديدة. ولحساب الفرق على العمليات القديمة استخدم «تغيير بأثر رجعي»
            جوه كارت السعر نفسه.
          </p>
        </div>

        <form onSubmit={handleSave}>
          <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="border border-[var(--border)] rounded-xl p-4 flex flex-col">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold text-[var(--text-dark)]">سعر لتر السولار</span>
                <span className="text-xs text-[var(--muted)] font-semibold">جنيه / لتر</span>
              </div>
              <div className="mt-3">
                <NumberField value={fuelPrice} onChange={setFuelPrice} className={priceInputCls} aria-label="سعر لتر السولار" />
              </div>
              <div className="text-xs text-[var(--muted)] mt-2">آخر تغيير: {lastChangeOf('fuel_price')}</div>
              <div className="mt-auto pt-3">
                <button
                  type="button"
                  onClick={() => setPriceTarget({ kind: 'fuel_price', label: 'سعر لتر السولار', current: fuelPrice })}
                  className="w-full py-2 rounded-md border border-[var(--border)] text-[var(--text-dark)] text-xs font-bold hover:border-[var(--accent)] hover:text-[var(--accent-text)] transition-colors"
                >
                  تغيير بأثر رجعي
                </button>
              </div>
            </div>

            <div className="border border-[var(--border)] rounded-xl p-4 flex flex-col">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold text-[var(--text-dark)]">سعر المتر للعربيات</span>
                <span className="text-xs text-[var(--muted)] font-semibold">جنيه / م³</span>
              </div>
              <div className="mt-3">
                <NumberField value={meterPrice} onChange={setMeterPrice} className={priceInputCls} aria-label="سعر المتر للعربيات" />
              </div>
              <div className="text-xs text-[var(--muted)] mt-2">آخر تغيير: {lastChangeOf('meter_price')}</div>
              <div className="mt-auto pt-3">
                <button
                  type="button"
                  onClick={() => setPriceTarget({ kind: 'meter_price', label: 'سعر المتر للعربيات', current: meterPrice })}
                  className="w-full py-2 rounded-md border border-[var(--border)] text-[var(--text-dark)] text-xs font-bold hover:border-[var(--accent)] hover:text-[var(--accent-text)] transition-colors"
                >
                  تغيير بأثر رجعي
                </button>
              </div>
            </div>

            <div className="border border-[var(--border)] rounded-xl p-4 flex flex-col bg-[var(--bg-light)]/60">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold text-[var(--text-dark)]">أسعار المعدات</span>
                <span className="text-xs text-[var(--muted)] font-semibold">لكل معدة</span>
              </div>
              <p className="text-xs text-[var(--muted)] leading-relaxed mt-3">
                كل معدة لها سعرها العام (بالساعة أو بالمتر)، وكل مورد ممكن يكون له سعر خاص على نفس المعدة.
              </p>
              <div className="mt-auto pt-3">
                <button
                  type="button"
                  onClick={() => onNavigate && onNavigate('master', { tab: 'equipment' })}
                  className="w-full py-2 rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text-dark)] text-xs font-bold hover:border-[var(--accent)] hover:text-[var(--accent-text)] transition-colors"
                >
                  فتح المعدات وأسعارها
                </button>
              </div>
            </div>
          </div>

          <div className="px-6 pb-6">
            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 rounded-md bg-[var(--primary)] text-white font-bold text-sm hover:bg-[var(--primary-hover)] transition-colors disabled:bg-[var(--muted)]"
            >
              {saving ? 'جارٍ الحفظ...' : 'حفظ الأسعار'}
            </button>
          </div>
        </form>
      </div>

      <TaxRatesCard />

      <ExtractInfoCard />

      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm">
        <div className="px-6 py-5 border-b border-[var(--border)]">
          <h3 className="text-lg font-bold text-[var(--text-dark)]">سجل تغييرات الأسعار</h3>
          <p className="text-[var(--muted)] text-sm mt-1">آخر 30 تغيير على الأسعار العامة</p>
        </div>

        {history.length === 0 ? (
          <div className="text-center py-8 text-[var(--muted)] text-sm">لا توجد تغييرات مسجلة بعد</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="text-[var(--muted)] text-xs">
                  <th className="text-right px-4 py-3 bg-[var(--bg-light)] border-b border-[var(--border)]">التاريخ</th>
                  <th className="text-right px-4 py-3 bg-[var(--bg-light)] border-b border-[var(--border)]">البند</th>
                  <th className="text-center px-4 py-3 bg-[var(--bg-light)] border-b border-[var(--border)]">من</th>
                  <th className="text-center px-4 py-3 bg-[var(--bg-light)] border-b border-[var(--border)]">إلى</th>
                  <th className="text-center px-4 py-3 bg-[var(--bg-light)] border-b border-[var(--border)]">الفرق</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => {
                  const d = diffOf(h)
                  return (
                    <tr key={h.id} className="border-b border-[var(--border)] last:border-0">
                      <td className="px-4 py-3 text-[var(--muted)] whitespace-nowrap">{fmtDateTime(h.changed_at)}</td>
                      <td className="px-4 py-3 font-semibold text-[var(--text-dark)]">{SETTING_LABELS[h.setting_key] || h.setting_key}</td>
                      <td className="px-4 py-3 text-center text-[var(--muted)]">{h.old_value}</td>
                      <td className="px-4 py-3 text-center font-semibold text-[var(--text-dark)]">{h.new_value}</td>
                      <td className="px-4 py-3 text-center">
                        {d === null ? (
                          <span className="text-[var(--muted)]">—</span>
                        ) : (
                          <span dir="ltr" className={`font-semibold ${d > 0 ? 'text-[var(--accent-text)]' : d < 0 ? 'text-green-700' : 'text-[var(--muted)]'}`}>
                            {d > 0 ? '+' : ''}
                            {d}
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {priceTarget && (
        <SettingsPriceChangeModal
          kind={priceTarget.kind}
          label={priceTarget.label}
          currentPrice={priceTarget.current}
          onClose={() => setPriceTarget(null)}
          onDone={() => {
            loadSettings()
            loadHistory()
          }}
        />
      )}
    </div>
  )
}
