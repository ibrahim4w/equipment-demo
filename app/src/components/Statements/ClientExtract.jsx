import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { supabase } from '../../lib/supabaseClient'
import SearchableSelect from '../common/SearchableSelect'
import { fetchAll } from '../../utils/fetchAll'
import { usePersistentState } from '../../utils/usePersistentState'
import { localDate, monthStart } from '../../utils/dates'
import { buildRows, computeTotals, rateAt } from '../../utils/extractCalc'
import { scopeClientsQuery } from '../../utils/siteScope'
import ExtractSheet from './extract/ExtractSheet'
import ExtractSetupPanel from './extract/ExtractSetupPanel'
import EquipmentLabelsPanel from './extract/EquipmentLabelsPanel'
import { usePrintName, periodPart } from '../../utils/printName'
import DateField from '../common/DateField'

// لوجو الشركة (اختياري): حط ملف src/assets/logo.png (أو jpg / svg / webp) وهيظهر في رأس المستخلص
const logoModules = import.meta.glob('../../assets/logo.{png,jpg,jpeg,svg,webp}', { eager: true, import: 'default' })
const LOGO_URL = Object.values(logoModules)[0] || null

const asList = (m) => [...m].map(([key, v]) => ({ key, ...v })).sort((a, b) => a.label.localeCompare(b.label, 'ar'))
const eqLabel = (e) => (e.extract_label || '').trim() || e.type
const eqUnit = (e) => (e.pricing_type === 'hourly' ? 'الساعة' : 'النقلة')
// عربية المياه = equipment.category 'مياه' (خانة «عربية مياه» في تعديل المعدة). بتتحسب في مستخلص التوريدات مش المعدات.
const isWaterEquipment = (e) => e?.category === 'مياه'

// تحكم كامل في مكان ظهور أي حاجة:
//  - المعدة: equipment.extract_sheet = 'equipment' | 'supplies'، وفاضي = تلقائي (عربيات المياه ← التوريدات، والباقي ← المعدات)
//  - بند التوريد: supply_items.extract_sheet = 'equipment' | 'supplies'، وفاضي = التوريدات
//  - الكمية زي ما هي: المعدة بالساعات أو النقلات (حسب تسعيرها)، والبند بالأمتار أو النقلات (supply_items.extract_qty)
//  - وحدة العرض للمعدة ممكن تتغيّر (equipment.extract_unit) من غير ما تتغيّر الكمية
// عملية متسجّلة بطريقة الحساب التانية للمعدة (أسعار إضافية): نقلات على معدة بالساعة، أو أيام على معدة بالمتر.
// بتتحسب على سطر لوحدها (الاسم + طريقة الحساب) عشان الأيام ماتتجمّعش مع النقلات.
const isAltShape = (o) =>
  (o.equipment?.pricing_type === 'hourly' && o.trip_count != null) ||
  (o.equipment?.pricing_type === 'per_meter' && o.hours != null)
const altSuffix = (o) => (o.equipment?.pricing_type === 'hourly' ? ' (بالمتر)' : ' (باليومية)')
const altUnit = (o) => (o.equipment?.pricing_type === 'hourly' ? 'النقلة' : 'الساعة')
const opLabel = (o) => eqLabel(o.equipment) + (isAltShape(o) ? altSuffix(o) : '')
const equipSheet = (e) => e?.extract_sheet || (isWaterEquipment(e) ? 'supplies' : 'equipment')
const itemSheet = (i) => i?.extract_sheet || 'supplies'
const equipUnit = (e) => e?.extract_unit || eqUnit(e)
const itemUnit = (i) => (i?.extract_qty === 'trips' ? 'النقلة' : 'م³')

const inputCls =
  'w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-3 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/25'

/**
 * مستخلص عميل — ورقة للطباعة تتسلّم لشركة العميل.
 *  - عميل «كميات فقط»: سابق / حالي / إجمالي للفترة المختارة.
 *  - عميل «كميات وأسعار»: نفس الكميات + الفئة والقيمة + ض.ق.م / الخصم الضريبي / الصافي بالتفصيل.
 *  - ورقة للمعدات وورقة للتوريدات، كل واحدة بمعادلتها (المنطق في utils/extractCalc.js).
 * السابق = الكميات اليدوية + كل العمليات قبل الفترة، والحالي = عمليات الفترة.
 */
export default function ClientExtract({ currentUser, initialClientId }) {
  const isManager = currentUser?.role === 'manager'
  const [clients, setClients] = useState([])
  const [equipment, setEquipment] = useState([])
  const [supplyItems, setSupplyItems] = useState([])
  const [taxRows, setTaxRows] = useState([])
  const [info, setInfo] = useState({ company_name: '', extract_signer_name: '' })
  const [refError, setRefError] = useState('')

  // الاختيارات دي بتفضل زي ما هي لحد ما تغيّرها (حتى لو خرجت من الشاشة ورجعت)
  const [clientId, setClientId] = usePersistentState('eq_extract_client', '')
  useEffect(() => {
    if (initialClientId) setClientId(initialClientId)
  }, [initialClientId])
  const [kind, setKind] = usePersistentState('eq_extract_kind', 'equipment')
  const [fromDate, setFromDate] = usePersistentState('eq_extract_from', () => monthStart())
  const [toDate, setToDate] = usePersistentState('eq_extract_to', () => localDate())
  usePrintName('مستخلص عميل', clients.find((x) => String(x.id) === String(clientId))?.name, periodPart(fromDate, toDate))
  const [number, setNumber] = usePersistentState('eq_extract_number', '')
  const [note, setNote] = usePersistentState('eq_extract_note', '')

  // التبويبات (للمدير بس): المستخلص / إعداد العميل / أسماء المعدات
  const [tab, setTab] = useState('sheet')
  const [raw, setRaw] = useState({ ops: [], sups: [] })
  const [setup, setSetup] = useState({ prices: [], openings: [], money: [] })
  // شكل المستخلص (لأي مستخدم): 'auto' = زي إعداد العميل، أو 'priced' بأسعار، أو 'quantities' كميات بس.
  const [printMode, setPrintMode] = useState('auto')
  useEffect(() => {
    setPrintMode('auto')
  }, [clientId])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const tokenRef = useRef(0)

  const loadReference = useCallback(async () => {
    const [cl, eq, it, tx, st] = await Promise.all([
      scopeClientsQuery(supabase.from('clients').select('id, name, code, extract_mode').eq('status', 'نشط'), currentUser).order('name'),
      supabase.from('equipment').select('id, type, code, pricing_type, extract_label, category, extract_sheet, extract_unit').order('type'),
      supabase.from('supply_items').select('id, name, code, extract_sheet, extract_qty').order('name'),
      supabase.from('tax_rates').select('tax_key, rate, effective_from'),
      supabase.from('settings').select('key, value').in('key', ['company_name', 'extract_signer_name']),
    ])
    const firstError = [cl, eq, it, tx, st].find((r) => r.error)
    setRefError(firstError ? 'تعذّر تحميل البيانات الأساسية للمستخلص — تأكد من تشغيل ملف sql/04_client_extract.sql' : '')
    setClients(cl.data || [])
    setEquipment(eq.data || [])
    setSupplyItems(it.data || [])
    setTaxRows(tx.data || [])
    const map = {}
    for (const s of st.data || []) map[s.key] = s.value
    setInfo({ company_name: map.company_name || '', extract_signer_name: map.extract_signer_name || '' })
  }, [currentUser])
  const client = clients.find((c) => c.id === clientId) || null
  const activeId = client ? client.id : null

  const loadSetup = useCallback(async (id) => {
    const [pr, op, mo] = await Promise.all([
      supabase.from('client_prices').select('id, kind, ref_key, price, effective_from').eq('client_id', id).order('effective_from'),
      supabase.from('client_extract_openings').select('id, kind, ref_key, quantity, as_of_date').eq('client_id', id),
      supabase.from('client_opening_money').select('id, kind, amount, label').eq('client_id', id),
    ])
    if (pr.error || op.error || mo.error) {
      setLoadError('تعذّر تحميل أسعار وأرصدة العميل')
      return
    }
    setSetup({ prices: pr.data || [], openings: op.data || [], money: mo.data || [] })
  }, [])

  const loadClientData = useCallback(async (id) => {
    const token = ++tokenRef.current
    setLoading(true)
    setLoadError('')
    try {
      // الكميات بتيجي من دوال في القاعدة (مش من جدول operations مباشرة): جدول العمليات محمي بحيث
      // مستخدم التشغيل يشوف عملياته هو بس، وده كان هيطلّع مستخلص بكميات ناقصة. الدوال دي بترجّع
      // كميات مجمّعة لكل العمليات النشطة على العميل (من غير مبالغ) وبتتحقق إن العميل في موقع المستخدم.
      const [opRows, sups] = await Promise.all([
        fetchAll(() => supabase.rpc('client_extract_operations', { p_client_id: id })),
        fetchAll(() => supabase.rpc('client_extract_supplies', { p_client_id: id })),
      ])
      // الدالة بترجّع لكل معدة في اليوم: مجموع ساعات + مجموع نقلات. الرقم الغائب بيرجع ٠ مش فاضي،
      // فلو خلّيناه ٠ الكود بيحسب كل عملية "طريقة حساب تانية" (شوف isAltShape) ويطلع سطر زيادة لكل معدة.
      // الحل: سطر لكل طريقة حساب — سطر ساعات وسطر نقلات، والغائب يبقى null زي ما isAltShape متوقّع.
      const ops = []
      for (const r of opRows) {
        const hours = Number(r.hours) || 0
        const trips = Number(r.trip_count) || 0
        const equipment = { type: r.equipment_type, extract_label: r.extract_label, pricing_type: r.pricing_type }
        if (hours > 0) ops.push({ operation_date: r.operation_date, equipment_id: r.equipment_id, hours, trip_count: null, equipment })
        if (trips > 0) ops.push({ operation_date: r.operation_date, equipment_id: r.equipment_id, hours: null, trip_count: trips, equipment })
      }
      if (token === tokenRef.current) setRaw({ ops, sups })
    } catch (err) {
      if (token === tokenRef.current) setLoadError(`تعذّر تحميل عمليات العميل: ${err.message || err}`)
    } finally {
      if (token === tokenRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadReference()
  }, [loadReference])

  useEffect(() => {
    if (activeId == null) {
      setRaw({ ops: [], sups: [] })
      setSetup({ prices: [], openings: [], money: [] })
      return
    }
    setSetup({ prices: [], openings: [], money: [] })
    loadClientData(activeId)
    loadSetup(activeId)
  }, [activeId, loadClientData, loadSetup])

  // ---------- تجهيز البيانات للحساب ----------
  const equipById = useMemo(() => new Map(equipment.map((e) => [e.id, e])), [equipment])
  const itemById = useMemo(() => new Map(supplyItems.map((i) => [i.id, i])), [supplyItems])
  // بند توريد بنفس اسم المعدة (وبيظهر في التوريدات): عمليات المعدة بتتجمّع على سطر البند ده
  const supplyItemByName = useMemo(
    () => new Map(supplyItems.filter((i) => itemSheet(i) === 'supplies').map((i) => [i.name, i])),
    [supplyItems]
  )
  const sheetOfOp = useCallback((o) => equipSheet(equipById.get(o.equipment_id) || o.equipment), [equipById])
  // مفتاح سطر المعدة في مستخلص التوريدات: رقم البند لو في بند بنفس الاسم، وإلا اسم المعدة في الورقة
  const supplyKeyOfEquip = useCallback(
    (e) => {
      const label = eqLabel(e)
      const it = supplyItemByName.get(label)
      return it ? String(it.id) : label
    },
    [supplyItemByName]
  )
  const supplyKeyOfOp = useCallback(
    (o) => (isAltShape(o) ? opLabel(o) : supplyKeyOfEquip(equipById.get(o.equipment_id) || o.equipment)),
    [supplyKeyOfEquip, equipById]
  )
  const unitOfOp = (o) => (isAltShape(o) ? altUnit(o) : equipUnit(equipById.get(o.equipment_id) || o.equipment))

  // مستخلص المعدات: المعدات (مفتاحها اسمها في الورقة) + بنود التوريد اللي اخترت تظهر هنا (مفتاحها اسم البند)
  const equipLines = useMemo(() => {
    const m = new Map()
    for (const e of equipment) {
      if (equipSheet(e) !== 'equipment') continue
      const label = eqLabel(e)
      if (!m.has(label)) m.set(label, { label, unit: equipUnit(e) })
    }
    for (const o of raw.ops) {
      if (!o.equipment || sheetOfOp(o) !== 'equipment') continue
      const label = opLabel(o)
      if (!m.has(label)) m.set(label, { label, unit: unitOfOp(o) })
    }
    for (const i of supplyItems) {
      if (itemSheet(i) !== 'equipment') continue
      if (!m.has(i.name)) m.set(i.name, { label: i.name, unit: itemUnit(i) })
    }
    return m
  }, [equipment, raw.ops, supplyItems, sheetOfOp, equipById])

  // مستخلص التوريدات: البنود (مفتاحها رقم البند) + المعدات اللي اخترت تظهر هنا (مفتاحها اسمها في الورقة)
  const supplyLinesMap = useMemo(() => {
    const m = new Map()
    for (const i of supplyItems) {
      if (itemSheet(i) === 'supplies') m.set(String(i.id), { label: i.name, unit: itemUnit(i) })
    }
    for (const e of equipment) {
      if (equipSheet(e) !== 'supplies') continue
      const key = supplyKeyOfEquip(e)
      if (!m.has(key)) m.set(key, { label: eqLabel(e), unit: equipUnit(e) })
    }
    for (const o of raw.ops) {
      if (!o.equipment || sheetOfOp(o) !== 'supplies') continue
      const key = supplyKeyOfOp(o)
      if (!m.has(key)) m.set(key, { label: opLabel(o), unit: unitOfOp(o) })
    }
    return m
  }, [supplyItems, equipment, raw.ops, sheetOfOp, supplyKeyOfEquip, supplyKeyOfOp, equipById])

  const equipmentLabels = useMemo(() => asList(equipLines), [equipLines])
  const supplyLines = useMemo(() => asList(supplyLinesMap), [supplyLinesMap])

  const supsOn = useCallback(
    (sheet) => raw.sups.filter((s) => s.item_id && itemSheet(itemById.get(s.item_id)) === sheet),
    [raw.sups, itemById]
  )
  const opsOn = useCallback((sheet) => raw.ops.filter((o) => o.equipment && sheetOfOp(o) === sheet), [raw.ops, sheetOfOp])

  const usedKeys = useMemo(
    () => ({
      equipment: new Set([
        ...opsOn('equipment').map(opLabel),
        ...supsOn('equipment').map((s) => itemById.get(s.item_id)?.name),
      ]),
      supply: new Set([
        ...supsOn('supplies').map((s) => String(s.item_id)),
        ...opsOn('supplies').map(supplyKeyOfOp),
      ]),
    }),
    [opsOn, supsOn, supplyKeyOfOp, itemById]
  )

  const clientDefaultPriced = client?.extract_mode === 'priced'
  // «بأسعار» متاحة لو العميل على حساب أسعار أو ليه أسعار مسجّلة
  const canPrice = clientDefaultPriced || setup.prices.length > 0
  const priced = printMode === 'auto' ? clientDefaultPriced : printMode === 'priced' && canPrice
  const valid = !!client && !!fromDate && !!toDate && fromDate <= toDate

  const rows = useMemo(() => {
    if (!valid) return []
    // الكمية حسب شكل العملية نفسها (ساعات/أيام أو نقلات) — بتدّي نفس النتيجة القديمة لأي عملية عادية
    const opQty = (o, key) => ({
      key,
      qty: o.hours != null ? o.hours : o.trip_count,
      date: o.operation_date,
    })
    // الكمية زي ما هي: البند بالأمتار، أو بالنقلات لو اخترت كده في إعداد البند
    const supQty = (s, key) => ({
      key,
      qty: itemById.get(s.item_id)?.extract_qty === 'trips' ? Number(s.trip_count) || 0 : s.total_meters,
      date: s.supply_date,
    })
    const ops =
      kind === 'equipment'
        ? [
            ...opsOn('equipment').map((o) => opQty(o, opLabel(o))),
            ...supsOn('equipment').map((s) => supQty(s, itemById.get(s.item_id).name)),
          ]
        : [
            ...supsOn('supplies').map((s) => supQty(s, String(s.item_id))),
            // معدات ظاهرة في التوريدات (زي عربيات المياه): بالنقلة، وعليها الخصم الضريبي بتاع التوريدات (1% من غير ض.ق.م)
            ...opsOn('supplies').map((o) => opQty(o, supplyKeyOfOp(o))),
          ]

    const prices = new Map()
    for (const p of setup.prices) {
      if (p.kind !== kind) continue
      if (!prices.has(p.ref_key)) prices.set(p.ref_key, [])
      prices.get(p.ref_key).push({ effective_from: p.effective_from, price: Number(p.price) })
    }
    for (const list of prices.values()) list.sort((a, b) => (a.effective_from < b.effective_from ? -1 : 1))

    const openings = setup.openings
      .filter((o) => o.kind === kind)
      .map((o) => ({ key: o.ref_key, quantity: Number(o.quantity), as_of_date: o.as_of_date }))

    return buildRows({
      ops,
      openings,
      prices,
      lines: kind === 'equipment' ? equipLines : supplyLinesMap,
      fromDate,
      toDate,
      priced,
      includePricedEmpty: true,
    })
  }, [valid, kind, raw, setup, equipLines, supplyLinesMap, fromDate, toDate, priced, opsOn, supsOn, supplyKeyOfOp, itemById])

  const money = setup.money.find((m) => m.kind === kind)
  const rates = useMemo(
    () => ({
      vat: rateAt(taxRows, 'equipment_vat', toDate),
      withholding: rateAt(taxRows, kind === 'equipment' ? 'equipment_withholding' : 'supply_withholding', toDate),
    }),
    [taxRows, kind, toDate]
  )
  const totals = useMemo(
    () => (priced && valid ? computeTotals({ kind, rows, openingMoney: money ? Number(money.amount) : 0, rates }) : null),
    [priced, valid, kind, rows, money, rates]
  )
  const missingPrice = rows.filter((r) => r.missingPrice)

  function setPreviousMonth() {
    const d = new Date()
    setFromDate(localDate(new Date(d.getFullYear(), d.getMonth() - 1, 1)))
    setToDate(localDate(new Date(d.getFullYear(), d.getMonth(), 0)))
  }

  const clientOptions = clients.map((c) => ({ value: c.id, label: `${c.name} (${c.code})` }))

  // مستخدم التشغيل هو اللي بيقفل المستخلصات مع الشركات، فبيضيف الأسعار والكميات السابقة بنفسه (لعملاء موقعه).
  // «أسماء المعدات في الورقة» إعداد عام: للمدير بس.
  const canSetup = isManager || currentUser?.role === 'operations'
  const TABS = [
    ['sheet', 'المستخلص (الورقة)'],
    ['setup', 'إعداد العميل: الأسعار والأرصدة'],
    ...(canSetup ? [['labels', 'أسماء المعدات في الورقة']] : []),
  ]
  const activeTab = canSetup && TABS.some(([v]) => v === tab) ? tab : 'sheet'

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      {/* ---------- الخطوة 1: العميل (فوق كل التبويبات) ---------- */}
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl px-5 py-4 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="masaha-original-title text-xl font-bold text-[var(--text-dark)]">مستخلص عميل</h2>
            <p className="text-[var(--muted)] text-sm mt-1">اختار العميل، وبعدها الفترة ونوع المستخلص، وبعدين اطبع الورقة.</p>
          </div>
          <div className="w-full sm:w-[360px]">
            <SearchableSelect label="العميل" options={clientOptions} value={clientId} onChange={setClientId} placeholder="اختر العميل..." />
          </div>
          {client && (
            <span className="text-xs font-semibold px-3 py-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-light)] text-[var(--text-dark)]">
              حساب العميل ده: {priced ? 'كميات وأسعار' : 'كميات فقط'}
            </span>
          )}
        </div>
      </div>

      {canSetup && (
        <div className="flex flex-wrap gap-2 border-b border-[var(--border)] text-sm">
          {TABS.map(([v, l]) => (
            <button
              key={v}
              type="button"
              onClick={() => setTab(v)}
              className={`px-4 py-2.5 font-semibold border-b-2 -mb-px ${
                activeTab === v ? 'border-[var(--accent)] text-[var(--primary)]' : 'border-transparent text-[var(--muted)] hover:text-[var(--text-dark)]'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
      )}

      {refError && <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm">{refError}</div>}
      {loadError && <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 text-sm">{loadError}</div>}

      {/* ---------- تبويب: إعداد العميل (مدير) ---------- */}
      {activeTab === 'setup' && (
        <>
          {!client && <div className="text-center text-[var(--muted)] py-12">اختار عميل من فوق عشان تظبط أسعاره وأرصدته</div>}
          {client && (
            <>
              <ExtractSetupPanel
                key={client.id}
                client={client}
                equipmentLabels={equipmentLabels}
                supplyLines={supplyLines}
                usedKeys={usedKeys}
                setup={setup}
                onChanged={() => loadSetup(client.id)}
                canChangeMode={canSetup}
                onModeChanged={(mode) => setClients((prev) => prev.map((c) => (c.id === client.id ? { ...c, extract_mode: mode } : c)))}
              />
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setTab('sheet')}
                  className="px-5 py-2.5 rounded-md border border-[var(--border)] text-sm font-semibold text-[var(--text-dark)] hover:bg-[var(--bg-light)]"
                >
                  خلصت الإعداد — ارجع للمستخلص
                </button>
              </div>
            </>
          )}
        </>
      )}

      {/* ---------- تبويب: أسماء المعدات (مدير) ---------- */}
      {activeTab === 'labels' && <EquipmentLabelsPanel equipment={equipment} onSaved={loadReference} defaultOpen />}

      {/* ---------- تبويب: المستخلص ---------- */}
      {activeTab === 'sheet' && (
        <>

          {!client && <div className="text-center text-[var(--muted)] py-12">اختار عميل عشان يظهر المستخلص</div>}

          {client && (
            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-6">
              <div className="grid md:grid-cols-2 gap-5 items-end">
                <div>
                  <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">من تاريخ</label>
                  <DateField value={fromDate} onChange={(v) => setFromDate(v)} ariaLabel="من تاريخ" />
                </div>
                <div>
                  <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">إلى تاريخ</label>
                  <DateField value={toDate} onChange={(v) => setToDate(v)} ariaLabel="إلى تاريخ" />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="text-[var(--muted)]">اختصارات:</span>
                <button
                  type="button"
                  onClick={() => {
                    setFromDate(monthStart())
                    setToDate(localDate())
                  }}
                  className="px-3 py-1.5 rounded-md border border-[var(--border)] font-semibold hover:bg-[var(--bg-light)]"
                >
                  الشهر الحالي
                </button>
                <button type="button" onClick={setPreviousMonth} className="px-3 py-1.5 rounded-md border border-[var(--border)] font-semibold hover:bg-[var(--bg-light)]">
                  الشهر السابق
                </button>
              </div>

              <div className="grid md:grid-cols-3 gap-5 items-end">
                <div>
                  <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">نوع المستخلص</label>
                  <div className="flex rounded-lg overflow-hidden border border-[var(--border)]">
                    {[
                      ['equipment', 'معدات'],
                      ['supply', 'توريدات'],
                    ].map(([v, l]) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setKind(v)}
                        className={`flex-1 px-4 py-3 text-sm font-semibold transition-colors ${
                          kind === v ? 'bg-[var(--primary)] text-white' : 'bg-[var(--surface)] text-[var(--text-dark)] hover:bg-[var(--bg-light)]'
                        }`}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">رقم المستخلص (اختياري)</label>
                  <input value={number} onChange={(e) => setNumber(e.target.value)} className={inputCls} placeholder="مثال: 27" />
                </div>
                <div>
                  <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">بيان إضافي (اختياري)</label>
                  <input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="مثال: تطبيق زيادة 10 مارس بداية من مايو" />
                </div>
              </div>
            </div>
          )}

          {client && !valid && (
            <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-4 text-sm">
              اختار الفترة صح: تاريخ البداية لازم يكون قبل أو يساوي تاريخ النهاية.
            </div>
          )}

          {client && loading && <div className="text-center text-[var(--muted)] py-8">جارٍ تحميل عمليات العميل...</div>}

          {client && valid && !loading && (
            <>
              {missingPrice.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-4 text-sm">
                  بنود ليها كميات ومفيش لها سعر (اتحسبت بصفر): <b>{missingPrice.map((r) => r.label).join('، ')}</b>.{' '}
                  {canSetup ? (
                    <button type="button" onClick={() => setTab('setup')} className="underline font-semibold">
                      ضيف أسعارها من «إعداد العميل»
                    </button>
                  ) : (
                    'كلّم مدير النظام يضيف أسعارها.'
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-3">
                {/* شكل المستخلص: بأسعار أو كميات فقط (متاح لكل المستخدمين) */}
                <div className="flex items-center gap-2">
                  <span className="text-sm text-[var(--muted)]">المستخلص:</span>
                  <div className="flex rounded-md overflow-hidden border border-[var(--border)]">
                    {[
                      ['priced', 'بأسعار'],
                      ['quantities', 'كميات فقط'],
                    ].map(([v, l]) => {
                      const disabled = v === 'priced' && !canPrice
                      const active = (v === 'priced') === priced
                      return (
                        <button
                          key={v}
                          type="button"
                          disabled={disabled}
                          title={disabled ? 'العميل ده مفيش له أسعار مسجّلة — ضيفها من «إعداد العميل» أو خلّيه «كميات وأسعار»' : undefined}
                          onClick={() => setPrintMode(v)}
                          className={`px-4 py-2 text-sm font-semibold transition-colors ${
                            active ? 'bg-[var(--primary)] text-white' : 'bg-[var(--surface)] text-[var(--text-dark)] hover:bg-[var(--bg-light)]'
                          } ${disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
                        >
                          {l}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-5 py-2.5 rounded-md bg-[var(--accent)] text-[var(--on-accent)] font-bold text-sm hover:bg-[var(--accent-hover)] transition-colors"
                >
                  🖨 طباعة / حفظ PDF
                </button>
              </div>

              <div className="overflow-x-auto print:overflow-visible pt-2 pb-4">
                <ExtractSheet
                  kind={kind}
                  clientName={client.name}
                  priced={priced}
                  rows={rows}
                  totals={totals}
                  openingMoneyLabel={money?.label}
                  fromDate={fromDate}
                  toDate={toDate}
                  number={number}
                  note={note}
                  companyName={info.company_name}
                  ownerName={info.extract_signer_name}
                  logoUrl={LOGO_URL}
                />
              </div>

              <details className="bg-[var(--bg-light)] border border-[var(--border)] rounded-xl p-4 text-sm text-[var(--text-dark)] print:hidden">
                <summary className="cursor-pointer font-semibold">إزاي المستخلص ده بيتحسب؟</summary>
                <ul className="mt-3 space-y-1.5 text-[var(--muted)] leading-relaxed list-disc pr-5">
                  <li>
                    <b>السابق</b> = الكميات اللي مدير النظام سجّلها يدويًا + كل عمليات العميل قبل «من تاريخ». <b>الحالي</b> = عمليات الفترة المختارة. <b>الإجمالي</b> = السابق + الحالي.
                  </li>
                  <li>القيمة = الكمية × الفئة. لو السعر اتغيّر من تاريخ معيّن، كل عملية بتتسعّر بالسعر السارِي في تاريخها هي.</li>
                  <li>
                    المعدات: المجموع = الرصيد السابق بالفلوس + قيم البنود. الصافي = المجموع + ض.ق.م − الخصم الضريبي (الاتنين نسبة من المجموع).
                  </li>
                  <li>التوريدات: الصافي = المجموع − الخصم الضريبي (من غير ض.ق.م).</li>
                  <li>عربيات المياه بتتحسب هنا في التوريدات بالنقلة تلقائي. وأي معدة أو بند توريد تقدر تحدد يظهر في أي مستخلص (معدات أو توريدات) من تعديلها في «الموردين والعملاء والمعدات».</li>
                  <li>نسب الضرائب بتتاخد وقت «إلى تاريخ». عملية محذوفة مش بتدخل في أي رقم.</li>
                </ul>
              </details>
            </>
          )}
        </>
      )}
    </div>
  )
}
