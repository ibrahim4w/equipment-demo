import { useState, useMemo } from 'react'
import { supabase } from '../../../lib/supabaseClient'
import SearchableSelect from '../../common/SearchableSelect'
import NumberField from '../../common/NumberField'
import { useToast } from '../../common/Toast'
import { saveRow, deleteRow } from '../../../utils/dbHelpers'
import { localDate, fmtDate } from '../../../utils/dates'
import { priceAt } from '../../../utils/extractCalc'
import { fmtPrice, fmtQty, fmtMoney } from './ExtractSheet'

const KIND_LABEL = { equipment: 'معدات', supply: 'توريدات' }
const DEFAULT_MONEY_LABEL = { equipment: 'رصيد سابق قبل الزيادة', supply: 'رصيد سابق' }

const card = 'bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-sm'
const inputCls =
  'w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2.5 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/25'
const btnPrimary =
  'px-4 py-2.5 rounded-md bg-[var(--primary)] text-white font-bold text-sm hover:bg-[var(--primary-hover)] transition-colors disabled:bg-[var(--muted)]'
const btnGhost = 'px-3 py-1.5 rounded-md border border-[var(--border)] text-xs font-semibold text-[var(--text-dark)] hover:bg-[var(--bg-light)]'

/**
 * إعداد المستخلص للعميل: نوع الحساب (كميات فقط / بأسعار)، أسعار كل بند بتاريخ سريان،
 * الكميات السابقة اليدوية، والرصيد السابق بالفلوس.
 */
export default function ExtractSetupPanel({
  client,
  equipmentLabels, // [{ key, label, unit }]
  supplyLines, // [{ key, label, unit }]
  usedKeys, // { equipment: Set, supply: Set } البنود اللي العميل اشتغل بيها
  setup, // { prices, openings, money }
  onChanged,
  onModeChanged,
  canChangeMode = true, // تغيير نوع الحساب (كميات/أسعار): المدير ومستخدم التشغيل (لعملاء موقعه)؛ شكل الطباعة بيتغيّر من زرار «بأسعار / كميات فقط» في الشاشة
}) {
  const showToast = useToast()
  const [tab, setTab] = useState('prices')
  const priced = client.extract_mode === 'priced'

  async function setMode(mode) {
    if (mode === client.extract_mode) return
    // دالة في القاعدة (مش update مباشر على clients): بتسمح للمدير ولمستخدم التشغيل في عملاء مواقعه بس، والتغيير بيتسجّل في «سجل التعديلات».
    const { error } = await supabase.rpc('set_client_extract_mode', { p_client_id: client.id, p_mode: mode })
    if (error) {
      showToast(`تعذّر تغيير نوع الحساب: ${error.message}`, 'error')
      return
    }
    onModeChanged(mode)
    showToast(mode === 'priced' ? 'العميل بقى على حساب كميات وأسعار' : 'العميل بقى على حساب كميات فقط')
  }

  return (
    <div className={`${card} p-6 space-y-6`}>
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div>
          <h3 className="font-bold text-[var(--text-dark)]">إعداد المستخلص للعميل: {client.name}</h3>
          <p className="text-xs text-[var(--muted)] mt-1">النوع ده بيحدد شكل الورقة اللي بتتطبع لشركة العميل.</p>
        </div>
        {canChangeMode && (
        <div className="flex rounded-lg overflow-hidden border border-[var(--border)]">
          {[
            ['quantities', 'كميات فقط'],
            ['priced', 'كميات وأسعار'],
          ].map(([v, l]) => (
            <button
              key={v}
              type="button"
              onClick={() => setMode(v)}
              className={`px-4 py-2 text-sm font-semibold transition-colors ${
                client.extract_mode === v ? 'bg-[var(--primary)] text-white' : 'bg-[var(--surface)] text-[var(--text-dark)] hover:bg-[var(--bg-light)]'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
        )}
      </div>

      <div className="flex gap-2 border-b border-[var(--border)] text-sm">
        {[
          ['prices', 'الأسعار'],
          ['openings', 'الكميات السابقة'],
          ['money', 'الرصيد السابق بالفلوس'],
        ].map(([v, l]) => (
          <button
            key={v}
            type="button"
            onClick={() => setTab(v)}
            className={`px-4 py-2 font-semibold border-b-2 -mb-px ${
              tab === v ? 'border-[var(--accent)] text-[var(--primary)]' : 'border-transparent text-[var(--muted)] hover:text-[var(--text-dark)]'
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === 'prices' &&
        (priced ? (
          <PricesTab
            client={client}
            equipmentLabels={equipmentLabels}
            supplyLines={supplyLines}
            usedKeys={usedKeys}
            prices={setup.prices}
            onChanged={onChanged}
          />
        ) : (
          <p className="text-sm text-[var(--muted)] py-4">
            العميل ده على حساب «كميات فقط» فمفيش أسعار. لو عايز تحسبله بالفلوس اختار «كميات وأسعار» من فوق.
          </p>
        ))}

      {tab === 'openings' && (
        <OpeningsTab
          client={client}
          equipmentLabels={equipmentLabels}
          supplyLines={supplyLines}
          openings={setup.openings}
          onChanged={onChanged}
        />
      )}

      {tab === 'money' &&
        (priced ? (
          <MoneyTab client={client} money={setup.money} onChanged={onChanged} />
        ) : (
          <p className="text-sm text-[var(--muted)] py-4">الرصيد بالفلوس بيتستخدم مع «كميات وأسعار» بس.</p>
        ))}
    </div>
  )
}

/* ------------------------------------------------------------------ الأسعار */

function PricesTab({ client, equipmentLabels, supplyLines, usedKeys, prices, onChanged }) {
  const showToast = useToast()
  const [editing, setEditing] = useState(null) // { kind, key }
  const [priceInput, setPriceInput] = useState('')
  const [dateInput, setDateInput] = useState(localDate())
  const [saving, setSaving] = useState(false)
  const [addKind, setAddKind] = useState('equipment')
  const [addKey, setAddKey] = useState('')

  const today = localDate()

  // كل بند العميل اشتغل بيه أو عليه سعر، متقسّمين معدات/توريدات
  const sections = useMemo(() => {
    const build = (kind, all) => {
      const metaByKey = new Map(all.map((l) => [l.key, l]))
      const keys = new Set([...(usedKeys[kind] || [])])
      for (const p of prices) if (p.kind === kind) keys.add(p.ref_key)
      return [...keys]
        .map((key) => ({ kind, key, label: metaByKey.get(key)?.label ?? key, unit: metaByKey.get(key)?.unit ?? '' }))
        .sort((a, b) => a.label.localeCompare(b.label, 'ar'))
    }
    return { equipment: build('equipment', equipmentLabels), supply: build('supply', supplyLines) }
  }, [equipmentLabels, supplyLines, usedKeys, prices])

  function historyOf(kind, key) {
    return prices
      .filter((p) => p.kind === kind && p.ref_key === key)
      .sort((a, b) => (a.effective_from < b.effective_from ? -1 : 1))
  }

  function startEdit(kind, key) {
    const list = historyOf(kind, key)
    setEditing({ kind, key })
    setPriceInput(list.length ? String(priceAt(list, today)) : '')
    setDateInput(today)
  }

  async function savePrice() {
    const price = parseFloat(priceInput)
    // سعر صفر كان بيتحفظ وبيطلّع قيمة صفر في الورقة من غير أي تحذير (التحذير بتاع «بدون سعر» ما بيظهرش لأن فيه سجل سعر)
    if (!editing || Number.isNaN(price) || price <= 0) {
      showToast('اكتب سعر أكبر من صفر', 'error')
      return
    }
    if (!dateInput) {
      showToast('اختار تاريخ السريان', 'error')
      return
    }
    // تاريخ سريان قديم بيغيّر قيمة مستخلصات اتسلّمت قبل كده لنفس الفترات
    const oldLimit = new Date(Date.now() - 31 * 86400000)
    const oldLimitStr = `${oldLimit.getFullYear()}-${String(oldLimit.getMonth() + 1).padStart(2, '0')}-${String(oldLimit.getDate()).padStart(2, '0')}`
    const hasHistory = historyOf(editing.kind, editing.key).length > 0
    if (hasHistory && dateInput < oldLimitStr) {
      if (
        !window.confirm(
          `تاريخ السريان (${fmtDate(dateInput)}) قديم. الكميات من التاريخ ده هتتحسب بالسعر الجديد، يعني ممكن تتغيّر قيمة مستخلصات اتسلّمت قبل كده لنفس الفترات. تكمل؟`
        )
      ) {
        return
      }
    }
    setSaving(true)
    const err = await saveRow(
      'client_prices',
      { client_id: client.id, kind: editing.kind, ref_key: editing.key, effective_from: dateInput },
      { price }
    )
    setSaving(false)
    if (err) {
      showToast('تعذّر حفظ السعر', 'error')
      return
    }
    showToast('تم حفظ السعر')
    setEditing(null)
    onChanged()
  }

  async function removePrice(id) {
    if (!window.confirm('تحذف السعر ده من السجل؟ الكميات اللي كانت بتتسعّر بيه هتتسعّر بالسعر اللي قبله (أو بأقدم سعر لو ده كان الأول)، وده بيغيّر قيمة المستخلصات.')) return
    const err = await deleteRow('client_prices', id)
    if (err) {
      showToast('تعذّر الحذف', 'error')
      return
    }
    showToast('تم الحذف')
    onChanged()
  }

  const addOptions = (addKind === 'equipment' ? equipmentLabels : supplyLines)
    .filter((l) => !sections[addKind].some((s) => s.key === l.key))
    .map((l) => ({ value: l.key, label: l.label }))

  return (
    <div className="space-y-7">
      <p className="text-xs text-[var(--muted)] leading-relaxed">
        سعر لكل بند لوحده. لو السعر اتغيّر من تاريخ قديم دوس «تغيير السعر» واختار التاريخ: الكميات من التاريخ ده بتتحسب
        بالسعر الجديد، وقبله بالسعر القديم. أول سعر بتسجّله بيتحسب على أي كمية أقدم منه.
      </p>

      {['equipment', 'supply'].map((kind) => (
        <div key={kind}>
          <h4 className="text-sm font-bold text-[var(--primary)] mb-3">{KIND_LABEL[kind]}</h4>
          {sections[kind].length === 0 && <p className="text-xs text-[var(--muted)]">مفيش بنود لسه — ضيف بند من تحت.</p>}

          <div className="divide-y divide-[var(--border)] border border-[var(--border)] rounded-lg">
            {sections[kind].map((s) => {
              const list = historyOf(kind, s.key)
              const isEditing = editing && editing.kind === kind && editing.key === s.key
              const cur = list.length ? priceAt(list, today) : null
              const curFrom = list.length ? [...list].reverse().find((p) => p.effective_from <= today) || list[0] : null
              return (
                <div key={s.key} className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-sm text-[var(--text-dark)]">{s.label}</span>
                      {s.unit && <span className="text-xs text-[var(--muted)] mr-2">({s.unit})</span>}
                    </div>
                    <div className="flex items-center gap-3">
                      {cur == null ? (
                        <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-0.5">
                          بدون سعر
                        </span>
                      ) : (
                        <span className="text-sm">
                          <b>{fmtPrice(cur)}</b>
                          <span className="text-xs text-[var(--muted)] mr-1">من {fmtDate(curFrom.effective_from)}</span>
                        </span>
                      )}
                      <button type="button" className={btnGhost} onClick={() => (isEditing ? setEditing(null) : startEdit(kind, s.key))}>
                        {isEditing ? 'إغلاق' : cur == null ? 'إضافة سعر' : 'تغيير السعر'}
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="mt-4 bg-[var(--bg-light)] rounded-lg p-4 space-y-4">
                      <div className="grid sm:grid-cols-3 gap-4 items-end">
                        <NumberField label="السعر (للوحدة)" value={priceInput} onChange={setPriceInput} />
                        <div>
                          <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">يسري من تاريخ</label>
                          <input type="date" value={dateInput} onChange={(e) => setDateInput(e.target.value)} className={inputCls} />
                        </div>
                        <button type="button" onClick={savePrice} disabled={saving} className={btnPrimary}>
                          {saving ? 'جارٍ الحفظ...' : 'حفظ السعر'}
                        </button>
                      </div>
                      <p className="text-xs text-[var(--muted)]">
                        التاريخ ممكن يكون قديم. لو سجّلت سعر بنفس التاريخ بيتعدّل السعر اللي كان فيه.
                      </p>
                      {list.length > 0 && (
                        <div className="text-xs">
                          <div className="font-bold text-[var(--text-dark)] mb-1">سجل الأسعار</div>
                          {list.map((p) => (
                            <div key={p.id} className="flex items-center justify-between py-1 border-t border-[var(--border)]">
                              <span>
                                {fmtDate(p.effective_from)} ← <b>{fmtPrice(p.price)}</b>
                              </span>
                              <button type="button" onClick={() => removePrice(p.id)} className="text-red-600 hover:underline">
                                حذف
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      ))}

      <div className="border-t border-[var(--border)] pt-6">
        <h4 className="text-sm font-bold text-[var(--primary)] mb-3">إضافة بند جديد للعميل</h4>
        <div className="grid sm:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">النوع</label>
            <select
              value={addKind}
              onChange={(e) => {
                setAddKind(e.target.value)
                setAddKey('')
              }}
              className={inputCls}
            >
              <option value="equipment">معدات</option>
              <option value="supply">توريدات</option>
            </select>
          </div>
          <SearchableSelect label="البند" options={addOptions} value={addKey} onChange={setAddKey} placeholder="اختر البند..." />
          <button
            type="button"
            disabled={!addKey}
            onClick={() => {
              startEdit(addKind, addKey)
              // البند بيظهر في القائمة أول ما نفتح له محرر السعر
              setEditing({ kind: addKind, key: addKey })
              setPriceInput('')
              setAddKey('')
            }}
            className={btnPrimary}
          >
            تسعير البند
          </button>
        </div>
        {editing && !sections[editing.kind].some((s) => s.key === editing.key) && (
          <div className="mt-4 bg-[var(--bg-light)] rounded-lg p-4 space-y-4">
            <div className="text-sm font-semibold">
              {(editing.kind === 'equipment' ? equipmentLabels : supplyLines).find((l) => l.key === editing.key)?.label}
            </div>
            <div className="grid sm:grid-cols-3 gap-4 items-end">
              <NumberField label="السعر (للوحدة)" value={priceInput} onChange={setPriceInput} />
              <div>
                <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">يسري من تاريخ</label>
                <input type="date" value={dateInput} onChange={(e) => setDateInput(e.target.value)} className={inputCls} />
              </div>
              <button type="button" onClick={savePrice} disabled={saving} className={btnPrimary}>
                {saving ? 'جارٍ الحفظ...' : 'حفظ السعر'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------ الكميات السابقة */

function OpeningsTab({ client, equipmentLabels, supplyLines, openings, onChanged }) {
  const showToast = useToast()
  const [kind, setKind] = useState('equipment')
  const [key, setKey] = useState('')
  const [qty, setQty] = useState('')
  const [asOf, setAsOf] = useState('')
  const [saving, setSaving] = useState(false)

  const options = (kind === 'equipment' ? equipmentLabels : supplyLines).map((l) => ({ value: l.key, label: l.label }))
  const labelOf = (k, ref) => (k === 'equipment' ? equipmentLabels : supplyLines).find((l) => l.key === ref)?.label ?? ref

  async function save() {
    const quantity = parseFloat(qty)
    if (!key || Number.isNaN(quantity)) {
      showToast('اختار البند واكتب الكمية', 'error')
      return
    }
    setSaving(true)
    const err = await saveRow(
      'client_extract_openings',
      { client_id: client.id, kind, ref_key: key },
      { quantity, as_of_date: asOf || null, updated_at: new Date().toISOString() }
    )
    setSaving(false)
    if (err) {
      showToast('تعذّر حفظ الكمية السابقة', 'error')
      return
    }
    showToast('تم حفظ الكمية السابقة')
    setKey('')
    setQty('')
    setAsOf('')
    onChanged()
  }

  async function remove(id) {
    if (!window.confirm('تحذف الكمية السابقة دي؟')) return
    const err = await deleteRow('client_extract_openings', id)
    if (err) {
      showToast('تعذّر الحذف', 'error')
      return
    }
    showToast('تم الحذف')
    onChanged()
  }

  return (
    <div className="space-y-5">
      <p className="text-xs text-[var(--muted)] leading-relaxed">
        لو بتشتغل مع العميل قبل السيستم، ضيف الكمية اللي اشتغلتها قبل كده لكل بند. بتتجمع تلقائيًا على عمود «سابق» مع أي عمليات
        قبل الفترة. لو سجّلت بند تاني مرة بتتعدّل الكمية (مش بتتضاف).
      </p>

      <div className="grid sm:grid-cols-5 gap-4 items-end">
        <div>
          <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">النوع</label>
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value)
              setKey('')
            }}
            className={inputCls}
          >
            <option value="equipment">معدات</option>
            <option value="supply">توريدات</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <SearchableSelect label="البند" options={options} value={key} onChange={setKey} placeholder="اختر البند..." />
        </div>
        <NumberField label="الكمية السابقة" value={qty} onChange={setQty} />
        <button type="button" onClick={save} disabled={saving} className={btnPrimary}>
          {saving ? '...' : 'حفظ'}
        </button>
      </div>
      <div className="max-w-xs">
        <label className="block text-[var(--muted)] text-xs font-semibold mb-1">
          يتسعّر بسعر يوم (اختياري — لو فاضي بيتسعّر بأقدم سعر)
        </label>
        <input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} className={inputCls} />
      </div>

      <div className="divide-y divide-[var(--border)] border border-[var(--border)] rounded-lg">
        {openings.length === 0 && <div className="p-4 text-sm text-[var(--muted)] text-center">مفيش كميات سابقة مسجّلة</div>}
        {openings.map((o) => (
          <div key={o.id} className="p-4 flex items-center justify-between gap-3">
            <div className="text-sm">
              <b>{labelOf(o.kind, o.ref_key)}</b>
              <span className="text-xs text-[var(--muted)] mr-2">({KIND_LABEL[o.kind]})</span>
              {o.as_of_date && <span className="text-xs text-[var(--muted)] mr-2">بسعر {fmtDate(o.as_of_date)}</span>}
            </div>
            <div className="flex items-center gap-3">
              <span className="font-semibold">{fmtQty(o.quantity)}</span>
              <button type="button" className={btnGhost} onClick={() => { setKind(o.kind); setKey(o.ref_key); setQty(String(o.quantity)); setAsOf(o.as_of_date || '') }}>
                تعديل
              </button>
              <button type="button" onClick={() => remove(o.id)} className="text-red-600 text-xs hover:underline">
                حذف
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/* -------------------------------------------------------- الرصيد السابق بالفلوس */

function MoneyTab({ client, money, onChanged }) {
  return (
    <div className="space-y-5">
      <p className="text-xs text-[var(--muted)] leading-relaxed">
        مبلغ بالفلوس بيتحط في أول الجدول (زي «رصيد سابق قبل الزيادة») وبيدخل في عمود «قيمة الإجمالي» وفي حساب الضرائب.
        كل نوع (معدات / توريدات) له رصيد لوحده. سيب المبلغ فاضي أو احذفه لو مفيش.
      </p>
      {['equipment', 'supply'].map((kind) => (
        <MoneyRow key={kind} client={client} kind={kind} row={money.find((m) => m.kind === kind)} onChanged={onChanged} />
      ))}
    </div>
  )
}

function MoneyRow({ client, kind, row, onChanged }) {
  const showToast = useToast()
  const [amount, setAmount] = useState(row ? String(row.amount) : '')
  const [label, setLabel] = useState(row ? row.label : DEFAULT_MONEY_LABEL[kind])
  const [saving, setSaving] = useState(false)

  async function save() {
    const value = parseFloat(amount)
    if (Number.isNaN(value)) {
      showToast('اكتب المبلغ', 'error')
      return
    }
    setSaving(true)
    const err = await saveRow(
      'client_opening_money',
      { client_id: client.id, kind },
      { amount: value, label: label.trim() || DEFAULT_MONEY_LABEL[kind], updated_at: new Date().toISOString() }
    )
    setSaving(false)
    if (err) {
      showToast('تعذّر حفظ الرصيد', 'error')
      return
    }
    showToast('تم حفظ الرصيد السابق')
    onChanged()
  }

  async function remove() {
    if (!row || !window.confirm('تحذف الرصيد السابق ده؟')) return
    const err = await deleteRow('client_opening_money', row.id)
    if (err) {
      showToast('تعذّر الحذف', 'error')
      return
    }
    setAmount('')
    showToast('تم الحذف')
    onChanged()
  }

  return (
    <div className="border border-[var(--border)] rounded-lg p-4">
      <div className="text-sm font-bold text-[var(--primary)] mb-3">
        {KIND_LABEL[kind]}
        {row && <span className="text-xs font-normal text-[var(--muted)] mr-2">الحالي: {fmtMoney(row.amount)}</span>}
      </div>
      <div className="grid sm:grid-cols-4 gap-4 items-end">
        <div className="sm:col-span-2">
          <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">الاسم في الورقة</label>
          <input value={label} onChange={(e) => setLabel(e.target.value)} className={inputCls} />
        </div>
        <NumberField label="المبلغ (جنيه)" value={amount} onChange={setAmount} />
        <div className="flex gap-2">
          <button type="button" onClick={save} disabled={saving} className={btnPrimary}>
            {saving ? '...' : 'حفظ'}
          </button>
          {row && (
            <button type="button" onClick={remove} className="text-red-600 text-xs hover:underline">
              حذف
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
