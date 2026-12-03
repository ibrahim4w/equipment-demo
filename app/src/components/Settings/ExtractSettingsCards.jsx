import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import NumberField from '../common/NumberField'
import { useToast } from '../common/Toast'
import { saveRow, deleteRow } from '../../utils/dbHelpers'
import { localDate, fmtDate } from '../../utils/dates'
import { rateAt } from '../../utils/extractCalc'

const TAXES = [
  { key: 'equipment_vat', label: 'ض.ق.م — ضريبة القيمة المضافة (مستخلص المعدات)', hint: 'بتتضاف على إجمالي المستحق' },
  { key: 'equipment_withholding', label: 'خ.ض — الخصم الضريبي (مستخلص المعدات)', hint: 'بيتخصم من إجمالي المستحق' },
  { key: 'supply_withholding', label: 'الخصم الضريبي (مستخلص التوريدات)', hint: 'بيتخصم من إجمالي المستحق' },
  { key: 'supplier_withholding', label: 'الخصم من مستحقات المورد (لكل عملية تشغيل)', hint: 'بيتخصم من صافي المستحق للمورد وقت تسجيل العملية نفسها' },
]

const inputCls =
  'w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-3 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/25'

/**
 * نسب الضرائب بتاعت المستخلصات. النسبة ثابتة، ولو اتغيّرت بتسجّل نسبة جديدة من تاريخ (ممكن يكون قديم).
 * المستخلص بياخد النسبة الساريّة وقت نهاية الفترة اللي بتختارها.
 */
export function TaxRatesCard() {
  const showToast = useToast()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(null) // tax_key
  const [rateInput, setRateInput] = useState('')
  const [dateInput, setDateInput] = useState(localDate())
  const [saving, setSaving] = useState(false)

  async function load() {
    const { data, error } = await supabase.from('tax_rates').select('id, tax_key, rate, effective_from').order('effective_from')
    if (error) showToast('تعذّر تحميل نسب الضرائب', 'error')
    setRows(data || [])
    setLoading(false)
  }

  useEffect(() => {
    load()
  }, [])

  const today = localDate()

  function startEdit(key) {
    setEditing(key)
    setRateInput(String(rateAt(rows, key, today)))
    setDateInput(today)
  }

  async function save() {
    const rate = parseFloat(rateInput)
    if (Number.isNaN(rate) || rate < 0 || rate > 100) {
      showToast('اكتب نسبة من 0 لـ 100', 'error')
      return
    }
    if (!dateInput) {
      showToast('اختار تاريخ السريان', 'error')
      return
    }
    setSaving(true)
    const err = await saveRow('tax_rates', { tax_key: editing, effective_from: dateInput }, { rate })
    setSaving(false)
    if (err) {
      showToast('تعذّر حفظ النسبة', 'error')
      return
    }
    showToast('تم حفظ النسبة')
    setEditing(null)
    load()
  }

  async function remove(row, count) {
    if (count <= 1) {
      showToast('لازم تفضل نسبة واحدة على الأقل', 'error')
      return
    }
    if (!window.confirm('تحذف النسبة دي من السجل؟')) return
    const err = await deleteRow('tax_rates', row.id)
    if (err) {
      showToast('تعذّر الحذف', 'error')
      return
    }
    showToast('تم الحذف')
    load()
  }

  // تاريخ سريان النسبة السارية دلوقتي (آخر نسبة بدأت قبل النهاردة أو النهاردة)
  function effectiveFromOf(key) {
    const list = rows
      .filter((r) => r.tax_key === key && r.effective_from <= today)
      .sort((a, b) => (a.effective_from < b.effective_from ? 1 : -1))
    return list[0]?.effective_from || null
  }

  const editingLabel = TAXES.find((t) => t.key === editing)?.label || ''
  const editingList = rows.filter((r) => r.tax_key === editing)

  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm">
      <div className="px-6 py-5 border-b border-[var(--border)]">
        <h3 className="text-lg font-bold text-[var(--text-dark)]">ضرائب المستخلصات</h3>
        <p className="text-[var(--muted)] text-sm mt-1.5 leading-relaxed">
          أول 3 نسب بتتطبق على مستخلصات العملاء اللي على حساب «كميات وأسعار». آخر واحدة (الخصم من مستحقات المورد)
          بتتطبق على كل عملية تشغيل وقت تسجيلها. لو أي نسبة اتغيّرت سجّل النسبة الجديدة واختار تاريخ السريان.
        </p>
      </div>

      {loading ? (
        <div className="text-[var(--muted)] text-sm py-6 text-center">جارٍ التحميل...</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-[var(--muted)] text-xs">
                <th className="text-right px-4 py-3 bg-[var(--bg-light)] border-b border-[var(--border)]">البند</th>
                <th className="text-center px-4 py-3 bg-[var(--bg-light)] border-b border-[var(--border)]">النسبة الحالية</th>
                <th className="text-center px-4 py-3 bg-[var(--bg-light)] border-b border-[var(--border)]">سارية من</th>
                <th className="text-center px-4 py-3 bg-[var(--bg-light)] border-b border-[var(--border)]">إجراء</th>
              </tr>
            </thead>
            <tbody>
              {TAXES.map((t) => {
                const cur = rateAt(rows, t.key, today)
                const from = effectiveFromOf(t.key)
                const isEditing = editing === t.key
                return (
                  <tr key={t.key} className="border-b border-[var(--border)] last:border-0 align-top">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[var(--text-dark)]">{t.label}</div>
                      <div className="text-xs text-[var(--muted)] mt-0.5">{t.hint}</div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-block px-2.5 py-1 rounded-full text-xs font-bold bg-[var(--accent)]/15 text-[var(--accent-text)] border border-[var(--accent)]/40">
                        {cur}%
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center text-[var(--muted)] whitespace-nowrap">{from ? fmtDate(from) : '—'}</td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => (isEditing ? setEditing(null) : startEdit(t.key))}
                        className="px-3 py-1.5 rounded-md border border-[var(--border)] text-xs font-semibold hover:border-[var(--accent)] hover:text-[var(--accent-text)] transition-colors"
                      >
                        {isEditing ? 'إغلاق' : 'تغيير النسبة'}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <div className="px-6 py-5 bg-[var(--bg-light)] border-t border-[var(--border)] space-y-3">
          <div className="text-sm font-bold text-[var(--text-dark)]">تغيير النسبة — {editingLabel}</div>
          <div className="grid sm:grid-cols-3 gap-3 items-end">
            <NumberField label="النسبة الجديدة (%)" value={rateInput} onChange={setRateInput} />
            <div>
              <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">تسري من تاريخ</label>
              <input type="date" value={dateInput} onChange={(e) => setDateInput(e.target.value)} className={inputCls} />
            </div>
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="py-3 rounded-md bg-[var(--primary)] text-white font-bold text-sm hover:bg-[var(--primary-hover)] disabled:bg-[var(--muted)]"
            >
              {saving ? 'جارٍ الحفظ...' : 'حفظ'}
            </button>
          </div>
          <div className="text-xs">
            <div className="font-bold text-[var(--text-dark)] mb-1">سجل النسب</div>
            {[...editingList].reverse().map((r) => (
              <div key={r.id} className="flex items-center justify-between py-1 border-t border-[var(--border)]">
                <span>
                  من {fmtDate(r.effective_from)} ← <b>{Number(r.rate)}%</b>
                </span>
                <button type="button" onClick={() => remove(r, editingList.length)} className="text-red-600 hover:underline">
                  حذف
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** اسم الشركة واسم صاحب الشركة اللي بيظهروا في رأس المستخلص (المفتاح في القاعدة extract_signer_name). */
export function ExtractInfoCard() {
  const showToast = useToast()
  const [company, setCompany] = useState('')
  const [signer, setSigner] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    ;(async () => {
      const { data } = await supabase.from('settings').select('key, value').in('key', ['company_name', 'extract_signer_name'])
      for (const s of data || []) {
        if (s.key === 'company_name') setCompany(s.value || '')
        if (s.key === 'extract_signer_name') setSigner(s.value || '')
      }
      setLoading(false)
    })()
  }, [])

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    const results = await Promise.all(
      [
        ['company_name', company.trim()],
        ['extract_signer_name', signer.trim()],
      ].map(([key, value]) => supabase.from('settings').update({ value }).eq('key', key).select('key'))
    )
    setSaving(false)
    if (results.some((r) => r.error || !r.data || r.data.length === 0)) {
      showToast('تعذّر حفظ بيانات المستخلص', 'error')
      return
    }
    showToast('تم حفظ بيانات المستخلص')
  }

  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm">
      <form onSubmit={save} className="p-8 space-y-4">
        <div>
          <h3 className="text-lg font-bold text-[var(--text-dark)] mb-1">بيانات رأس المستخلص</h3>
          <p className="text-[var(--muted)] text-sm">
            اسم الشركة واسم صاحب الشركة بيظهروا في أعلى المستخلص (الاسم تحت اللوجو). لو عايز تحط اللوجو ضيف ملف{' '}
            <span dir="ltr">src/assets/logo.png</span> في المشروع.
          </p>
        </div>
        {loading ? (
          <div className="text-[var(--muted)] text-sm">جارٍ التحميل...</div>
        ) : (
          <>
            <div>
              <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">اسم الشركة</label>
              <input value={company} onChange={(e) => setCompany(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">اسم صاحب الشركة (أعلى المستخلص)</label>
              <input value={signer} onChange={(e) => setSigner(e.target.value)} className={inputCls} />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 rounded-md bg-[var(--primary)] text-white font-bold text-sm hover:bg-[var(--primary-hover)] transition-colors disabled:bg-[var(--muted)]"
            >
              {saving ? 'جارٍ الحفظ...' : 'حفظ'}
            </button>
          </>
        )}
      </form>
    </div>
  )
}
