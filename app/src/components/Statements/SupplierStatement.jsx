import { useState, useEffect, useRef } from 'react'
import { supabase } from '../../lib/supabaseClient'
import SearchableSelect from '../common/SearchableSelect'
import StatementFilters, { ActiveFiltersLine } from '../common/StatementFilters'
import { useSiteOptions } from '../../utils/useSiteOptions'
import OwnDataNotice from '../common/OwnDataNotice'
import { fetchAll } from '../../utils/fetchAll'
import { buildWhatsappLink } from '../../utils/whatsapp'
import { usePersistentState } from '../../utils/usePersistentState'
import { scopeOperationsQuery, scopeClientsQuery } from '../../utils/siteScope'
import { getAdjustments } from '../../utils/balances'
import { fmtRate } from '../../utils/rates'
import PriceCell from '../common/PriceCell'
import BasisTag from '../common/BasisTag'
import { useBasisInfo, opBasisLabel } from '../../utils/equipmentBases'
import { dateInCairo, fmtDate } from '../../utils/dates'
import OperationBreakdownCards from '../common/OperationBreakdownCards'
import { usePrintName, periodPart } from '../../utils/printName'
import { money } from '../../utils/format'
import DateField from '../common/DateField'

export default function SupplierStatement({ currentUser, initialSupplierId }) {
  const basisInfo = useBasisInfo()
  const isManager = currentUser.role === 'manager'
  const printRef = useRef(null)

  const [suppliers, setSuppliers] = useState([])
  const [supplierId, setSupplierId] = usePersistentState('eq_supplier_statement_supplier', initialSupplierId || '')
  const [fromDate, setFromDate] = usePersistentState('eq_supplier_statement_from', '')
  const [toDate, setToDate] = usePersistentState('eq_supplier_statement_to', '')
  usePrintName('كشف حساب مورد', suppliers.find((x) => String(x.value) === String(supplierId))?.name, periodPart(fromDate, toDate))
  // فلاتر على عمليات الكشف (مع بعض): الموقع / العميل (الشركة) / المعدة — الرصيد الإجمالي مش بيتأثر بيها
  const [siteIds, setSiteIds] = usePersistentState('eq_supplier_statement_sites', [])
  const [clientIds, setClientIds] = usePersistentState('eq_supplier_statement_clients', [])
  const [equipmentIds, setEquipmentIds] = usePersistentState('eq_supplier_statement_equipment', [])
  const siteOptions = useSiteOptions()
  const [clientOptions, setClientOptions] = useState([])
  const [equipmentOptions, setEquipmentOptions] = useState([])
  const [operations, setOperations] = useState([])
  const [overall, setOverall] = useState(null) // الرصيد الإجمالي كله من الـ View (مش مرتبط بفلتر التاريخ)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  // رصيد الفترة (لو اخترت «إلى تاريخ»): الرصيد قبل بداية الفترة وفي نهايتها + الدفعات اللي اتسجّلت بعد النهاية
  const [periodBal, setPeriodBal] = useState(null) // { prev, end }
  const [laterPayments, setLaterPayments] = useState([])
  const [deductLater, setDeductLater] = usePersistentState('eq_supplier_statement_deduct_later', true)
  const [adjustments, setAdjustments] = useState([]) // تعديلات أرصدة المورد (فرق أسعار + يدوي) — داخلة في الرصيد الحالي
  const loadToken = useRef(0)

  useEffect(() => {
    if (initialSupplierId) setSupplierId(initialSupplierId)
  }, [initialSupplierId])

  useEffect(() => {
    loadSuppliers()
    let cq = supabase.from('clients').select('id, name, site_id').neq('status', 'محذوف').order('name')
    cq = scopeClientsQuery(cq, currentUser)
    cq.then(({ data }) => setClientOptions((data || []).map((c) => ({ value: c.id, label: c.name, site_id: c.site_id }))))
    supabase
      .from('equipment')
      .select('id, type')
      .neq('status', 'محذوف')
      .order('type')
      .then(({ data }) => setEquipmentOptions((data || []).map((e) => ({ value: e.id, label: e.type }))))
  }, [])

  useEffect(() => {
    if (supplierId) loadStatement()
    else {
      setOperations([])
      setOverall(null)
      setAdjustments([])
      setPeriodBal(null)
      setLaterPayments([])
    }
  }, [supplierId, fromDate, toDate, siteIds, clientIds, equipmentIds])

  async function loadSuppliers() {
    const { data } = await supabase.from('suppliers').select('id, name, code, phone').eq('status', 'نشط')
    setSuppliers((data || []).map((s) => ({ value: s.id, label: `${s.name} (${s.code})`, name: s.name, phone: s.phone })))
  }

  async function loadStatement() {
    const token = ++loadToken.current
    setLoading(true)
    setLoadError('')
    try {
      // الرصيد: الإجمالي كله (رصيد سابق + كل العمليات + التعديلات) — ثابت مهما غيّرت الفترة
      let balanceRow = null
      let adjRows = []
      if (isManager) {
        const { data, error } = await supabase.from('supplier_balances').select('*').eq('id', supplierId).maybeSingle()
        if (error) throw error
        balanceRow = data
        // التعديلات كلها (مش بس اللي في الفترة) عشان مجموعها يطابق «تعديلات الأرصدة» في الرصيد الإجمالي فوق
        adjRows = await getAdjustments({ partyType: 'supplier', partyId: supplierId })
      }

      // رصيد الفترة: قبل البداية وفي النهاية (من دالة القاعدة)، + الدفعات اللي اتسجّلت بعد النهاية (حتى لو بيوم)
      let periodRes = null
      let laterRows = []
      if (isManager && toDate) {
        const [endRes, prevRes] = await Promise.all([
          supabase.rpc('supplier_balance_as_of', { p_supplier_id: supplierId, p_date: toDate }),
          fromDate ? supabase.rpc('supplier_balance_as_of', { p_supplier_id: supplierId, p_date: dayBefore(fromDate) }) : Promise.resolve(null),
        ])
        if (!endRes.error) {
          periodRes = { end: Number(endRes.data), prev: prevRes && !prevRes.error ? Number(prevRes.data) : null }
          laterRows = await fetchAll(() =>
            supabase
              .from('operations')
              .select('id, operation_date, net_amount, notes')
              .eq('supplier_id', supplierId)
              .eq('is_active', true)
              .eq('operation_type', 'سلفة')
              .gt('operation_date', toDate)
              .order('operation_date', { ascending: true })
              .order('id', { ascending: true })
          )
        }
      }

      // عمليات الفترة بس (كل الصفوف على دفعات، مش أول 1000)
      const rows = await fetchAll(() => {
        let q = supabase
          .from('operations')
          .select(`
            id, operation_type, operation_date, equipment_id, hours, fuel_liters, advance_amount,
            hourly_rate_used, meter_price_used, fuel_price_used, price_before_change, trip_count, cubic_capacity_used,
            operation_value, fuel_value, tax_value, net_amount, notes,
            clients ( name ), equipment ( type ), haul_routes ( name )
          `)
          .eq('supplier_id', supplierId)
          .eq('is_active', true)
          .order('operation_date', { ascending: true })
          .order('id', { ascending: true })
        if (fromDate) q = q.gte('operation_date', fromDate)
        if (toDate) q = q.lte('operation_date', toDate)
        if (siteIds.length > 0) q = q.in('site_id', siteIds)
        if (clientIds.length > 0) q = q.in('client_id', clientIds)
        if (equipmentIds.length > 0) q = q.in('equipment_id', equipmentIds)
        q = scopeOperationsQuery(q, currentUser)
        return q
      })

      if (token !== loadToken.current) return
      setOverall(balanceRow)
      setAdjustments(adjRows)
      setPeriodBal(periodRes)
      setLaterPayments(laterRows || [])
      setOperations(rows)
    } catch (err) {
      if (token === loadToken.current) setLoadError(`تعذّر تحميل كشف الحساب: ${err.message || err}`)
    } finally {
      if (token === loadToken.current) setLoading(false)
    }
  }


  // ساعات كل معدة لوحدها (بتظهر جوه كارت «إجمالي الساعات» لما في أكتر من معدة)
  const eqHours = (() => {
    const map = {}
    operations.forEach((op) => {
      if (op.operation_type !== 'تشغيل' || op.equipment_id == null) return
      const h = Number(op.hours) || 0
      if (h <= 0) return
      if (!map[op.equipment_id]) map[op.equipment_id] = { id: op.equipment_id, name: op.equipment?.type || equipmentOptions.find((o) => o.value === op.equipment_id)?.label || '—', hours: 0 }
      map[op.equipment_id].hours += h
    })
    return Object.values(map).sort((a, b) => b.hours - a.hours)
  })()
  const hoursExtra = eqHours.length > 1 ? (
    <div className="mt-2 pt-2 border-t border-[var(--border)] space-y-1">
      {eqHours.map((e) => (
        <div key={e.id} className="flex justify-between gap-2 text-xs">
          <span className="text-[var(--muted)]">{e.name}</span>
          <b className="text-[var(--text-dark)]">{Number(e.hours).toLocaleString('en-US')}</b>
        </div>
      ))}
    </div>
  ) : null


  const totals = operations.reduce(
    (acc, op) => {
      acc.operation_value += op.operation_value || 0
      acc.fuel_value += op.fuel_value || 0
      acc.tax_value += op.tax_value || 0
      acc.advance_amount += op.advance_amount || 0
      acc.net_amount += op.net_amount || 0
      acc.hours += op.hours || 0
      acc.fuel_liters += op.fuel_liters || 0
      if (op.operation_type === 'تشغيل') {
        acc.work_count += 1
        acc.trips += op.trip_count || 0
        acc.meters += (op.trip_count || 0) * (op.cubic_capacity_used || 0)
        if (op.trip_count != null && op.cubic_capacity_used != null) acc.capacities.add(Number(op.cubic_capacity_used))
      }
      return acc
    },
    { operation_value: 0, fuel_value: 0, tax_value: 0, advance_amount: 0, net_amount: 0, hours: 0, fuel_liters: 0, work_count: 0, trips: 0, meters: 0, capacities: new Set() }
  )

  // الرصيد الحالي = الإجمالي كله من الـ View، مش مجموع الفترة المفلترة
  const currentBalance = Number(overall?.current_balance || 0)
  // مجموع الدفعات اللي بعد الفترة (قيمتها سالبة في الرصيد)
  const laterTotal = laterPayments.reduce((sum, p) => sum + Number(p.net_amount || 0), 0)
  const selectedSupplier = suppliers.find((s) => s.value === supplierId)

  function whatsappMessage() {
    const periodText = fromDate || toDate ? `عن الفترة من ${fromDate || '...'} إلى ${toDate || '...'}` : ''
    return [
      `كشف حساب ${selectedSupplier?.name || ''} ${periodText}`.trim(),
      `عدد العمليات: ${operations.length}`,
      overall ? `الرصيد الحالي (إجمالي كل الفترات): ${money(currentBalance)} جنيه` : null,
      '',
      'التفاصيل الكاملة مرفقة / متاحة معايا لو محتاجها.',
    ]
      .filter((l) => l !== null)
      .join('\n')
  }

  function typeColor(type) {
    if (type === 'تشغيل') return 'bg-[var(--accent)]/15 text-[var(--accent-text)] border-[var(--accent)]/40'
    if (type === 'سولار') return 'bg-blue-50 text-blue-700 border-blue-200'
    return 'bg-purple-50 text-purple-700 border-purple-200'
  }

  // عمود «الكمية»: ساعات / نقلات / لترات
  function qtyText(op) {
    if (op.operation_type === 'تشغيل') {
      if (op.trip_count != null) return `${op.trip_count} نقلة`
      return op.hours != null ? `${op.hours} ساعة` : '—'
    }
    if (op.operation_type === 'سولار') return op.fuel_liters ? `${op.fuel_liters} لتر` : '—'
    return '—'
  }
  // العربيات بالمتر: تكعيب النقلة وإجمالي الأمتار (= نقلات × تكعيب) لكل عملية
  const isMeterOp = (op) => op.operation_type === 'تشغيل' && op.trip_count != null
  const metersOf = (op) => (op.trip_count || 0) * (op.cubic_capacity_used || 0)
  const hasMeterOps = operations.some(isMeterOp)
  const hasRoutes = operations.some((op) => isMeterOp(op) && op.haul_routes?.name)

  function priceText(op) {
    if (op.operation_type !== 'تشغيل') return '—'
    if (op.trip_count != null) {
      return <PriceCell current={op.meter_price_used} before={op.price_before_change} unit="ج/م³" />
    }
    return <PriceCell current={op.hourly_rate_used} before={op.price_before_change} unit="ج/ساعة" />
  }

  // فروق الأسعار بأثر رجعي (معلومة بس): بتتحسب من العمليات المعروضة اللي سعرها اتعدّل (price_before_change).
  // الفرق ده داخل أصلاً في قيمة العمليات والرصيد — متضافش للرصيد تاني.
  const retroRows = (() => {
    if (!isManager) return []
    const map = new Map()
    for (const op of operations) {
      if (op.price_before_change == null) continue
      let cur, qty, label, unit, isFuel = false
      if (op.operation_type === 'تشغيل' && op.trip_count != null) {
        cur = op.meter_price_used; qty = metersOf(op); unit = 'م³'; label = op.equipment?.type
      } else if (op.operation_type === 'تشغيل') {
        cur = op.hourly_rate_used; qty = op.hours; unit = 'ساعة'; label = op.equipment?.type
      } else if (op.operation_type === 'سولار') {
        cur = op.fuel_price_used; qty = op.fuel_liters; unit = 'لتر'; label = 'سولار'; isFuel = true
      } else continue
      const before = Number(op.price_before_change)
      cur = Number(cur)
      qty = Number(qty || 0)
      if (!Number.isFinite(cur) || !Number.isFinite(before) || before === cur || qty <= 0) continue
      const diff = qty * (cur - before)
      const gross = isFuel ? -diff : diff // السولار بيتخصم من المورد، فزيادة سعره بتقلّل الرصيد
      const taxRate = !isFuel && Number(op.operation_value) > 0 ? Number(op.tax_value || 0) / Number(op.operation_value) : 0
      const net = gross * (1 - taxRate)
      const key = `${label || '—'}|${before}|${cur}|${unit}`
      const row = map.get(key) || { label: label || '—', before, cur, unit, qty: 0, gross: 0, net: 0 }
      row.qty += qty
      row.gross += gross
      row.net += net
      map.set(key, row)
    }
    return [...map.values()]
  })()
  const retroTotals = retroRows.reduce((t, r) => ({ gross: t.gross + r.gross, net: t.net + r.net }), { gross: 0, net: 0 })

  // عدد الأعمدة: # + تاريخ + نوع + عميل + معدة + كمية، + (تكعيب + أمتار [+ وجهة]) للعربيات بالمتر، + 6 أعمدة مالية للمدير
  const colCount = 6 + (hasMeterOps ? 2 + (hasRoutes ? 1 : 0) : 0) + (isManager ? 6 : 0)

  return (
    <div className="max-w-[1600px] mx-auto p-6">
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm masaha-list-card">
        <div className="p-6">
          <div className="masaha-toolbar">
            <div>
              <label className="block text-[var(--muted)] text-xs font-semibold mb-1">من تاريخ</label>
              <DateField value={fromDate} onChange={(v) => setFromDate(v)} ariaLabel="من تاريخ" />
            </div>
            <div>
              <label className="block text-[var(--muted)] text-xs font-semibold mb-1">إلى تاريخ</label>
              <DateField value={toDate} onChange={(v) => setToDate(v)} ariaLabel="إلى تاريخ" />
            </div>

            <div className="min-w-[220px]">
              <SearchableSelect
                label="المورد"
                options={suppliers}
                value={supplierId}
                onChange={setSupplierId}
                placeholder="اختر المورد"
              />
            </div>
            <button
              onClick={() => window.print()}
              disabled={!supplierId}
              title="من نافذة الطباعة اختار 'حفظ كـ PDF' كطابعة عشان تنزّله PDF"
              className="ms-auto text-sm px-4 py-2 rounded-md bg-[var(--bg-light)] border border-[var(--border)] text-[var(--text-dark)] font-semibold hover:bg-[var(--border)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              🖨️ طباعة / حفظ PDF
            </button>
            <a
              href={supplierId ? buildWhatsappLink(selectedSupplier?.phone, whatsappMessage()) : undefined}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => { if (!supplierId) e.preventDefault() }}
              className={`text-sm px-4 py-2 rounded-md bg-green-50 border border-green-300 text-green-700 font-semibold hover:bg-green-100 transition-colors ${!supplierId ? 'opacity-40 cursor-not-allowed pointer-events-none' : ''}`}
            >
              💬 واتساب
            </a>
          </div>

          <StatementFilters
            filters={[
              { label: 'الموقع', options: siteOptions, values: siteIds, onChange: setSiteIds, placeholder: 'كل المواقع', itemLabel: 'موقع' },
              {
                label: 'العميل (الشركة)',
                options: clientOptions.filter((c) => siteIds.length === 0 || siteIds.includes(c.site_id)),
                values: clientIds,
                onChange: setClientIds,
                placeholder: 'كل العملاء',
                itemLabel: 'عميل',
              },
              { label: 'المعدة', options: equipmentOptions, values: equipmentIds, onChange: setEquipmentIds, placeholder: 'كل المعدات', itemLabel: 'معدة' },
            ]}
            onClear={() => {
              setSiteIds([])
              setClientIds([])
              setEquipmentIds([])
            }}
            note="الفلتر بيأثر على جدول العمليات وإجمالياته بس. الرصيد (الإجمالي ورصيد الفترة) بيفضل للمورد كله. والسولار والدفعات مالهاش عميل ولا موقع، فبتختفي من الجدول لما تفلتر بعميل أو موقع."
          />

          {supplierId && !selectedSupplier?.phone && (
            <p className="text-xs text-[var(--muted)] -mt-4 mb-4">
              ملحوظة: المورد ده مسجّل بدون رقم هاتف، هيفتحلك واتساب وتختار المحادثة بنفسك.
            </p>
          )}

          {!supplierId && (
            <div className="masaha-empty">
              <div className="masaha-empty-ic">
                <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5M9 12h7M9 16h5" />
                </svg>
              </div>
              <b>ابدأ باختيار مورد</b>
              <p>اختار المورد من القائمة فوق، وهيظهر كشف حسابه كامل: الحركات والرصيد وآخر التعاملات.</p>
              {suppliers.length > 0 && (
                <div className="masaha-empty-chips">
                  <span>اختار بسرعة:</span>
                  {suppliers.slice(0, 3).map((sp) => (
                    <button key={sp.value} type="button" onClick={() => setSupplierId(sp.value)}>{sp.label}</button>
                  ))}
                </div>
              )}
            </div>
          )}

          {supplierId && (
            <div ref={printRef} className="print-area statement-print">
              <OwnDataNotice currentUser={currentUser} className="mb-4" />
              <ActiveFiltersLine
                parts={[
                  { label: 'الموقع', values: siteIds, names: siteIds.map((id) => siteOptions.find((o) => o.value === id)?.label || '—') },
                  { label: 'العميل', values: clientIds, names: clientIds.map((id) => clientOptions.find((o) => o.value === id)?.label || '—') },
                  { label: 'المعدة', values: equipmentIds, names: equipmentIds.map((id) => equipmentOptions.find((o) => o.value === id)?.label || '—') },
                ]}
                note="إجماليات الجدول تحت للعمليات المفلترة بس؛ الرصيد للمورد كله."
              />
              {loadError && (
                <div className="mb-4 px-4 py-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm">{loadError}</div>
              )}

              {isManager && overall && (
                <div className="print:hidden mb-4 rounded-md border border-[var(--accent)]/40 bg-[var(--accent)]/10 p-4">
                  <div className="text-[var(--accent-text)] text-sm font-bold mb-3">
                    الرصيد الإجمالي للمورد — كل الفترات (مش بيتأثر بفلتر التاريخ)
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
                    {[
                      ['رصيد سابق', overall.opening_balance],
                      ['صافي كل العمليات', overall.operations_total],
                      ['تعديلات الأرصدة (فرق أسعار + احتياطي)', overall.adjustments_total],
                    ].map(([label, value]) => (
                      <div key={label} className="bg-[var(--surface)] border border-[var(--border)] rounded-md p-3">
                        <div className="text-[var(--muted)] text-xs mb-1">{label}</div>
                        <div className={`font-bold text-lg masaha-num ${Number(value) < 0 ? 'text-red-600' : 'text-[var(--text-dark)]'}`}>
                          {money(value)}
                        </div>
                      </div>
                    ))}
                    <div className="bg-[var(--surface)] border-2 border-[var(--accent)] rounded-md p-3">
                      <div className="text-[var(--accent-text)] text-xs mb-1 font-semibold">الرصيد الحالي</div>
                      <div className={`font-bold text-lg masaha-num ${currentBalance < 0 ? 'text-red-600' : 'text-green-600'}`}>
                        {money(currentBalance)}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {isManager && overall && !periodBal && (
                <div className="hidden print:block mb-4 rounded-md border border-[var(--border)] p-4 text-center">
                  <div className="text-[var(--muted)] text-xs mb-1">الرصيد الحالي</div>
                  <div className="font-bold text-lg">{money(currentBalance)}</div>
                </div>
              )}

              {isManager && periodBal && (
                <div className="mb-4 rounded-md border border-[var(--border)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                    <div className="text-[var(--text-dark)] text-sm font-bold">رصيد الفترة المختارة</div>
                    <label className="print:hidden flex items-center gap-2 text-xs text-[var(--text-dark)] cursor-pointer select-none">
                      <input type="checkbox" checked={deductLater} onChange={(e) => setDeductLater(e.target.checked)} />
                      اخصم الدفعات اللي اتسجّلت بعد الفترة
                    </label>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
                    {periodBal.prev != null && (
                      <div className="print:hidden bg-[var(--surface)] border border-[var(--border)] rounded-md p-3">
                        <div className="text-[var(--muted)] text-xs mb-1">الرصيد قبل بداية الفترة</div>
                        <div className={`font-bold text-lg masaha-num ${periodBal.prev < 0 ? 'text-red-600' : 'text-[var(--text-dark)]'}`}>
                          {money(periodBal.prev)}
                        </div>
                      </div>
                    )}
                    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-md p-3">
                      <div className="text-[var(--muted)] text-xs mb-1">الرصيد في نهاية الفترة (لحد {fmtDate(toDate)})</div>
                      <div className={`font-bold text-lg masaha-num ${periodBal.end < 0 ? 'text-red-600' : 'text-[var(--text-dark)]'}`}>
                        {money(periodBal.end)}
                      </div>
                    </div>
                    {deductLater && laterPayments.length > 0 && (
                      <>
                        <div className="print:hidden bg-[var(--surface)] border border-[var(--border)] rounded-md p-3">
                          <div className="text-[var(--muted)] text-xs mb-1">دفعات اتسجّلت بعد الفترة ({laterPayments.length.toLocaleString('en-US')})</div>
                          <div className="font-bold text-lg masaha-num text-red-600">{money(laterTotal)}</div>
                        </div>
                        <div className="print:hidden bg-[var(--surface)] border-2 border-[var(--accent)] rounded-md p-3">
                          <div className="text-[var(--accent-text)] text-xs mb-1 font-semibold">الرصيد بعد خصم الدفعات دي</div>
                          <div className={`font-bold text-lg masaha-num ${periodBal.end + laterTotal < 0 ? 'text-red-600' : 'text-green-600'}`}>
                            {money(periodBal.end + laterTotal)}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                  {deductLater && laterPayments.length > 0 && (
                    <table className="print:hidden w-full text-xs border-collapse mt-3">
                      <thead>
                        <tr className="text-[var(--muted)]">
                          <th className="text-center px-3 py-1.5 border-b border-[var(--border)]">تاريخ الدفعة</th>
                          <th className="text-center px-3 py-1.5 border-b border-[var(--border)]">المبلغ</th>
                          <th className="text-center px-3 py-1.5 border-b border-[var(--border)]">البيان</th>
                        </tr>
                      </thead>
                      <tbody>
                        {laterPayments.map((p) => (
                          <tr key={p.id}>
                            <td className="text-center px-3 py-1.5 border-b border-[var(--border)]">{fmtDate(p.operation_date)}</td>
                            <td className="text-center px-3 py-1.5 border-b border-[var(--border)] text-red-600 font-semibold">
                              {money(p.net_amount)}
                            </td>
                            <td className="text-center px-3 py-1.5 border-b border-[var(--border)] text-[var(--muted)]">{p.notes || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              <div className="statement-ops-table overflow-x-auto rounded-md border border-[var(--border)] mb-5">
                <table className="w-full text-sm border-collapse border border-[var(--border)]">
                  <thead>
                    <tr className="text-[var(--muted)] text-xs">
                      <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">#</th>
                      <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">التاريخ</th>
                      <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">النوع</th>
                      <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">العميل</th>
                      <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">المعدة</th>
                      <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">الكمية</th>
                      {hasMeterOps && <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">تكعيب النقلة (م³)</th>}
                      {hasMeterOps && <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">إجمالي الأمتار (م³)</th>}
                      {hasRoutes && <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">الوجهة</th>}
                      {isManager && (
                        <>
                          <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">السعر</th>
                          <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">قيمة التشغيل</th>
                          <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">سولار</th>
                          <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">ضريبة الخصم</th>
                          <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">دفعة</th>
                          <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">الصافي</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {loading && (
                      <tr><td colSpan={colCount} className="text-center py-8 text-[var(--muted)] border border-[var(--border)]">جارٍ التحميل...</td></tr>
                    )}
                    {!loading && operations.length === 0 && (
                      <tr><td colSpan={colCount} className="text-center py-8 text-[var(--muted)] border border-[var(--border)]">لا توجد عمليات في هذه الفترة</td></tr>
                    )}
                    {!loading && operations.map((op, idx) => (
                      <tr key={op.id} className={idx % 2 === 0 ? 'bg-transparent' : 'bg-[var(--bg-light)]/60'}>
                        <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">{idx + 1}</td>
                        <td className="px-4 py-3 text-[var(--text-dark)] whitespace-nowrap border border-[var(--border)] text-center">{op.operation_date}</td>
                        <td className="px-4 py-3 border border-[var(--border)] text-center">
                          <span className={`text-xs px-2.5 py-1 rounded-full border ${typeColor(op.operation_type)}`}>
                            {op.operation_type}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">
                          {op.operation_type === 'تشغيل' ? (op.clients?.name || '—') : '—'}
                        </td>
                        <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">
                          {op.equipment?.type || '—'}
                          <BasisTag label={opBasisLabel(op, basisInfo)} />
                        </td>
                        <td className="px-4 py-3 text-[var(--muted)] whitespace-nowrap border border-[var(--border)] text-center">
                          {qtyText(op)}
                        </td>
                        {hasMeterOps && (
                          <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">
                            {isMeterOp(op) ? Number(op.cubic_capacity_used ?? 0).toLocaleString('en-US') : '—'}
                          </td>
                        )}
                        {hasMeterOps && (
                          <td className="px-4 py-3 text-[var(--text-dark)] font-semibold border border-[var(--border)] text-center">
                            {isMeterOp(op) ? metersOf(op).toLocaleString('en-US') : '—'}
                          </td>
                        )}
                        {hasRoutes && (
                          <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">{isMeterOp(op) ? op.haul_routes?.name || '—' : '—'}</td>
                        )}
                        {isManager && (
                          <>
                            <td className="px-4 py-3 text-[var(--muted)] whitespace-nowrap border border-[var(--border)] text-center">
                              {priceText(op)}
                            </td>
                            <td className="px-4 py-3 text-[var(--text-dark)] border border-[var(--border)] text-center">{op.operation_value ? money(op.operation_value) : '—'}</td>
                            <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">{op.fuel_value ? money(op.fuel_value) : '—'}</td>
                            <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">{op.tax_value ? money(op.tax_value) : '—'}</td>
                            <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">{op.advance_amount ? money(op.advance_amount) : '—'}</td>
                            <td className={`px-4 py-3 font-semibold border border-[var(--border)] text-center ${op.net_amount < 0 ? 'text-red-600' : 'text-green-600'}`}>
                              {op.net_amount != null ? money(op.net_amount) : null}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                  {!loading && operations.length > 0 && (
                    <tfoot>
                      <tr className="bg-[var(--bg-light)] font-bold text-[var(--text-dark)]">
                        <td colSpan={5} className="px-4 py-3 border border-[var(--border)] text-right">
                          إجمالي الفترة ({totals.work_count} عملية)
                        </td>
                        <td className="px-4 py-3 border border-[var(--border)] text-center">
                          {totals.trips > 0 ? `${totals.trips.toLocaleString('en-US')} نقلة` : `${totals.hours.toLocaleString('en-US')} ساعة`}
                        </td>
                        {hasMeterOps && <td className="px-4 py-3 border border-[var(--border)] text-center">—</td>}
                        {hasMeterOps && <td className="px-4 py-3 border border-[var(--border)] text-center">{totals.meters.toLocaleString('en-US')}</td>}
                        {hasRoutes && <td className="px-4 py-3 border border-[var(--border)] text-center">—</td>}
                        {isManager && (
                          <>
                            <td className="px-4 py-3 border border-[var(--border)] text-center">—</td>
                            <td className="px-4 py-3 border border-[var(--border)] text-center">{money(totals.operation_value)}</td>
                            <td className="px-4 py-3 border border-[var(--border)] text-center">{money(totals.fuel_value)}</td>
                            <td className="px-4 py-3 border border-[var(--border)] text-center">{money(totals.tax_value)}</td>
                            <td className="px-4 py-3 border border-[var(--border)] text-center">{money(totals.advance_amount)}</td>
                            <td className="px-4 py-3 border border-[var(--border)] text-center">{money(totals.net_amount)}</td>
                          </>
                        )}
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {isManager && adjustments.length > 0 && (
                <div className="mb-5 rounded-md border border-[var(--border)] overflow-hidden">
                  <div className="px-4 py-2.5 bg-[var(--bg-light)] border-b border-[var(--border)]">
                    <span className="text-sm font-bold text-[var(--text-dark)]">تعديلات الأرصدة</span>
                    <span className="text-xs text-[var(--muted)]"> — مش جوه جدول العمليات اللي فوق، لكنها داخلة في الرصيد الحالي</span>
                  </div>
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="text-[var(--muted)] text-xs">
                        <th className="text-center px-4 py-2 border-b border-[var(--border)]">التاريخ</th>
                        <th className="text-center px-4 py-2 border-b border-[var(--border)]">النوع</th>
                        <th className="text-center px-4 py-2 border-b border-[var(--border)]">البيان</th>
                        <th className="text-center px-4 py-2 border-b border-[var(--border)]">المبلغ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {adjustments.map((a) => (
                        <tr key={a.id}>
                          <td className="text-center px-4 py-2 border-b border-[var(--border)] whitespace-nowrap">
                            {fmtDate(a.period_to || dateInCairo(a.created_at))}
                          </td>
                          <td className="text-center px-4 py-2 border-b border-[var(--border)] text-xs">
                            {a.adjustment_type === 'price_diff' ? 'فرق سعر' : 'يدوي'}
                          </td>
                          <td className="text-center px-4 py-2 border-b border-[var(--border)] text-[var(--muted)]">{a.description || '—'}</td>
                          <td className={`text-center px-4 py-2 border-b border-[var(--border)] font-bold ${Number(a.amount) < 0 ? 'text-red-600' : 'text-green-600'}`}>
                            {money(a.amount)}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-[var(--bg-light)] font-bold">
                        <td colSpan={3} className="text-center px-4 py-2">إجمالي التعديلات</td>
                        <td className="text-center px-4 py-2">
                          {money(adjustments.reduce((sum, a) => sum + Number(a.amount || 0), 0))}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {isManager && retroRows.length > 0 && (
                <div className="mb-5 rounded-md border border-[var(--border)] overflow-hidden">
                  <div className="px-4 py-2.5 bg-[var(--bg-light)] border-b border-[var(--border)]">
                    <span className="text-sm font-bold text-[var(--text-dark)]">فروق أسعار بأثر رجعي</span>
                    <span className="text-xs text-[var(--muted)]"> — معلومة بس: داخلة بالفعل في قيمة العمليات اللي فوق وفي الرصيد (للعمليات المعروضة)</span>
                  </div>
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="text-[var(--muted)] text-xs">
                        <th className="text-center px-4 py-2 border-b border-[var(--border)]">البيان</th>
                        <th className="text-center px-4 py-2 border-b border-[var(--border)]">الكمية</th>
                        <th className="text-center px-4 py-2 border-b border-[var(--border)]">من ← إلى</th>
                        <th className="text-center px-4 py-2 border-b border-[var(--border)]">قيمة الفرق</th>
                        <th className="text-center px-4 py-2 border-b border-[var(--border)]">الأثر على الرصيد (بعد الضريبة)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {retroRows.map((r) => (
                        <tr key={`${r.label}|${r.before}|${r.cur}|${r.unit}`}>
                          <td className="text-center px-4 py-2 border-b border-[var(--border)]">فرق سعر {r.label}</td>
                          <td className="text-center px-4 py-2 border-b border-[var(--border)] whitespace-nowrap">{Number(r.qty).toLocaleString('en-US')} {r.unit}</td>
                          <td className="text-center px-4 py-2 border-b border-[var(--border)] whitespace-nowrap">{fmtRate(r.before)} ← {fmtRate(r.cur)}</td>
                          <td className={`text-center px-4 py-2 border-b border-[var(--border)] font-bold ${r.gross < 0 ? 'text-red-600' : 'text-green-600'}`}>
                            {money(r.gross)}
                          </td>
                          <td className={`text-center px-4 py-2 border-b border-[var(--border)] font-bold ${r.net < 0 ? 'text-red-600' : 'text-green-600'}`}>
                            {money(r.net)}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-[var(--bg-light)] font-bold">
                        <td colSpan={3} className="text-center px-4 py-2">إجمالي فروق الأسعار</td>
                        <td className="text-center px-4 py-2">{money(retroTotals.gross)}</td>
                        <td className="text-center px-4 py-2">{money(retroTotals.net)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {operations.length > 0 && (
                <div className="mb-3">
                  <div className="text-[var(--muted)] text-xs font-semibold mb-2">
                    كميات الفترة {fromDate || toDate ? `(من ${fromDate || '...'} إلى ${toDate || '...'})` : '(كل العمليات)'}
                  </div>
                  <div className={`grid grid-cols-2 gap-3 ${totals.trips > 0 ? 'md:grid-cols-6' : 'md:grid-cols-5'}`}>
                    {[
                      ['عدد عمليات التشغيل', totals.work_count],
                      ['إجمالي الساعات', totals.hours, hoursExtra],
                      ['إجمالي النقلات', totals.trips],
                      // تكعيب النقلة: رقم واحد لو كل النقلات بنفس التكعيب (زي لما تفلتر على عربية واحدة)، أو «متفاوت»
                      ...(totals.trips > 0 ? [['تكعيب النقلة (م³)', totals.capacities.size === 1 ? [...totals.capacities][0] : totals.capacities.size > 1 ? 'متفاوت' : '—']] : []),
                      ['إجمالي الأمتار (م³)', totals.meters],
                      ['كمية السولار (لتر)', totals.fuel_liters],
                    ].map(([label, value, extra]) => (
                      <div key={label} className="bg-[var(--surface)] border border-[var(--border)] rounded-md p-3 shadow-sm">
                        <div className="text-[var(--muted)] text-xs mb-1">{label}</div>
                        <div className="text-[var(--text-dark)] font-bold text-lg">{typeof value === 'number' ? Number(value).toLocaleString('en-US') : value}</div>
                        {extra}
                      </div>
                    ))}
                  </div>
                  <OperationBreakdownCards operations={operations} equipmentName={() => ""} showEquipment={false} showRoutes className="mt-3" />
                </div>
              )}

              {operations.length > 0 && isManager && (
                <div>
                  <div className="text-[var(--muted)] text-xs font-semibold mb-2">مبالغ الفترة</div>
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-md p-3 shadow-sm">
                      <div className="text-[var(--muted)] text-xs mb-1">إجمالي التشغيل</div>
                      <div className="text-[var(--text-dark)] font-bold">{money(totals.operation_value)}</div>
                    </div>
                    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-md p-3 shadow-sm">
                      <div className="text-[var(--muted)] text-xs mb-1">إجمالي السولار</div>
                      <div className="text-[var(--text-dark)] font-bold">{money(totals.fuel_value)}</div>
                    </div>
                    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-md p-3 shadow-sm">
                      <div className="text-[var(--muted)] text-xs mb-1">إجمالي الضريبة</div>
                      <div className="text-[var(--text-dark)] font-bold">{money(totals.tax_value)}</div>
                    </div>
                    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-md p-3 shadow-sm">
                      <div className="text-[var(--muted)] text-xs mb-1">إجمالي الدفعات</div>
                      <div className="text-[var(--text-dark)] font-bold">{money(totals.advance_amount)}</div>
                    </div>
                    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-md p-3 shadow-sm">
                      <div className="text-[var(--muted)] text-xs mb-1">صافي الفترة</div>
                      <div className={`font-bold ${totals.net_amount < 0 ? 'text-red-600' : 'text-green-600'}`}>
                        {money(totals.net_amount)}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// اليوم اللي قبل تاريخ بصيغة 2026-10-14 (بنستخدم الساعة 12 عشان تغيير التوقيت الصيفي ما يلخبطش اليوم)
function dayBefore(dateStr) {
  const d = new Date(`${dateStr}T12:00:00`)
  d.setDate(d.getDate() - 1)
  return d.toLocaleDateString('en-CA')
}
