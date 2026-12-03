import { useState, useEffect, useMemo, Fragment } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { useToast } from '../common/Toast'
import SearchableMultiSelect from '../common/SearchableMultiSelect'
import PeriodPicker from '../common/PeriodPicker'
import OwnDataNotice from '../common/OwnDataNotice'
import { useSiteOptions } from '../../utils/useSiteOptions'
import { usePersistentState } from '../../utils/usePersistentState'
import { usePrintName, periodPart, buildFileName } from '../../utils/printName'
import { fetchAll } from '../../utils/fetchAll'
import { scopeOperationsQuery, scopeSuppliesQuery } from '../../utils/siteScope'
import { fmtDate } from '../../utils/dates'
import { num } from '../../utils/format'
import { presetRange, presetLabel } from '../../utils/datePresets'
import { aggregateSupplies, capText } from '../../utils/suppliesAggregate'
import { exportReportXlsx } from '../../utils/exportReportXlsx'
import ReportHighlights from './ReportHighlights'

/**
 * تقرير الشغل — ورقة واحدة مرتبة للطباعة / PDF / Excel، بتتسلّم للمدير أو للعميل.
 *
 * الترتيب جوه الورقة:
 *   1) كروت الإجمالي + ملخص الفترة (ReportHighlights: الأعلى في الساعات والتوريدات والنقلات)
 *   2) جدول واحد بكل عميل: ساعاته وأيام شغله وأكتر معدة، والمياه والنقلات، والتوريدات
 *   (التفاصيل اليومية والتوريدات بالتفصيل موجودة في ملف Excel)
 *
 * القواعد (زي لوحة الإدارة بالظبط):
 *  - الساعات = عمليات «تشغيل» النشطة بس. عربيات المياه بتتحسب بالنقلات والمتر المكعب مش بالساعة.
 *  - التوريدات مالهاش مورد ولا معدة، فبتتشال لو فلترت بمورد أو معدة.
 */
export default function WorkReport({ currentUser, initialFilters }) {
  const showToast = useToast()
  const [defFrom, defTo] = presetRange('lastWeek')
  const [rawPreset, setPreset] = usePersistentState('eq_work_report_preset', 'lastWeek')
  // الفترات الجاهزة القديمة اتلغت من الشاشة: أي قيمة محفوظة غير custom بتتعامل كـ«الأسبوع اللي فات»
  const preset = rawPreset === 'custom' ? 'custom' : 'lastWeek'
  const [from, setFrom] = usePersistentState('eq_work_report_from', defFrom)
  const [to, setTo] = usePersistentState('eq_work_report_to', defTo)
  const [siteIds, setSiteIds] = usePersistentState('eq_work_report_sites', [])
  const [clientIds, setClientIds] = usePersistentState('eq_work_report_clients', [])
  const [supplierIds, setSupplierIds] = usePersistentState('eq_work_report_suppliers', [])
  const [equipmentIds, setEquipmentIds] = usePersistentState('eq_work_report_equipment', [])
  const [showOpDetails, setShowOpDetails] = usePersistentState('eq_work_report_op_details', false)
  const [expandedClients, setExpandedClients] = useState({})
  // اختيار الأعمدة: شكل بس — الأعمدة المخفية بتتشال من الجدول (شاشة وطباعة) والحسابات زي ما هي
  const [hiddenCols, setHiddenCols] = usePersistentState('eq_work_report_hidden_cols', [])
  const colOn = (k) => !hiddenCols.includes(k)
  const toggleCol = (k) => setHiddenCols((h) => (h.includes(k) ? h.filter((x) => x !== k) : [...h, k]))

  usePrintName('ملخص الفترة', periodPart(from, to))
  const siteOptions = useSiteOptions()
  const [clientOptions, setClientOptions] = useState([])
  const [supplierOptions, setSupplierOptions] = useState([])
  const [equipmentOptions, setEquipmentOptions] = useState([])
  const [ops, setOps] = useState([])
  const [supplies, setSupplies] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // جاي من لوحة الإدارة بنفس الفلتر والفترة
  useEffect(() => {
    if (!initialFilters || !initialFilters.from || !initialFilters.to) return
    setPreset(initialFilters.preset || 'custom')
    setFrom(initialFilters.from)
    setTo(initialFilters.to)
    setSiteIds(initialFilters.siteIds || [])
    setClientIds(initialFilters.clientIds || [])
    setSupplierIds(initialFilters.supplierIds || [])
    setEquipmentIds(initialFilters.equipmentIds || [])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFilters])

  useEffect(() => {
    Promise.all([
      supabase.from('clients').select('id, name, site_id').neq('status', 'محذوف').order('name'),
      supabase.from('suppliers').select('id, name').neq('status', 'محذوف').order('name'),
      supabase.from('equipment').select('id, type').neq('status', 'محذوف').order('type'),
    ]).then(([c, s, e]) => {
      setClientOptions((c.data || []).map((x) => ({ value: x.id, label: x.name, site_id: x.site_id })))
      setSupplierOptions((s.data || []).map((x) => ({ value: x.id, label: x.name })))
      setEquipmentOptions((e.data || []).map((x) => ({ value: x.id, label: x.type })))
    })
  }, [])

  const showSupplies = supplierIds.length === 0 && equipmentIds.length === 0

  useEffect(() => {
    if (!from || !to || from > to) return undefined
    let cancelled = false
    setLoading(true)
    setError('')
    ;(async () => {
      try {
        const opRows = await fetchAll(() => {
          let q = supabase
            .from('operations')
            .select('id, operation_date, hours, trip_count, total_meters, client_id, equipment_id, supplier_id, clients ( name ), equipment ( type, code ), suppliers ( name )')
            .eq('is_active', true)
            .eq('operation_type', 'تشغيل')
            .gte('operation_date', from)
            .lte('operation_date', to)
          if (siteIds.length > 0) q = q.in('site_id', siteIds)
          if (clientIds.length > 0) q = q.in('client_id', clientIds)
          if (supplierIds.length > 0) q = q.in('supplier_id', supplierIds)
          if (equipmentIds.length > 0) q = q.in('equipment_id', equipmentIds)
          q = scopeOperationsQuery(q, currentUser)
          return q.order('id', { ascending: true })
        })
        let supRows = []
        if (showSupplies) {
          supRows = await fetchAll(() => {
            let q = supabase
              .from('supplies')
              .select('id, supply_date, trip_count, cubic_capacity, total_meters, notes, client_id, item_id, clients ( name ), supply_items ( name )')
              .eq('is_active', true)
              .gte('supply_date', from)
              .lte('supply_date', to)
            if (siteIds.length > 0) q = q.in('site_id', siteIds)
            if (clientIds.length > 0) q = q.in('client_id', clientIds)
            q = scopeSuppliesQuery(q, currentUser)
            return q.order('id', { ascending: true })
          })
        }
        if (cancelled) return
        setOps(opRows || [])
        setSupplies(supRows || [])
      } catch (e) {
        if (!cancelled) setError(e.message || String(e))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [from, to, siteIds, clientIds, supplierIds, equipmentIds, showSupplies, currentUser])

  // ---------- تجميع: عميل ← معدة، وعميل ← توريدات ----------
  const model = useMemo(() => {
    const byClient = {}
    const getClient = (id, name) => {
      const key = id == null ? 'none' : String(id)
      if (!byClient[key]) byClient[key] = { id: key, name: name || (id == null ? 'بدون عميل' : '—'), hours: 0, trips: 0, meters: 0, equipment: {}, supplyRows: [], supply: null, days: new Set() }
      return byClient[key]
    }
    const allEquipment = {}
    ops.forEach((o) => {
      const c = getClient(o.client_id, o.clients?.name)
      const hours = Number(o.hours || 0)
      const trips = Number(o.trip_count || 0)
      const meters = Number(o.total_meters || 0)
      const ekey = o.equipment_id == null ? 'none' : String(o.equipment_id)
      if (!c.equipment[ekey]) c.equipment[ekey] = { id: ekey, type: o.equipment?.type || 'بدون معدة', code: o.equipment?.code || '', hours: 0, trips: 0, meters: 0, days: new Set(), rows: [] }
      const e = c.equipment[ekey]
      e.hours += hours
      e.trips += trips
      e.meters += meters
      e.days.add(o.operation_date)
      e.rows.push({ id: o.id, date: o.operation_date, supplier: o.suppliers?.name || '—', hours, trips, meters })
      c.hours += hours
      c.trips += trips
      c.meters += meters
      c.days.add(o.operation_date)
      allEquipment[ekey] = o.equipment?.type || 'بدون معدة'
    })

    const agg = aggregateSupplies(supplies)
    agg.clientList.forEach((sc) => {
      const c = getClient(sc.id, sc.name)
      c.supply = sc
    })
    supplies.forEach((s) => {
      getClient(s.client_id, s.clients?.name).supplyRows.push(s)
    })

    // لو نوعين معدات ليهم نفس الاسم نضيف الكود عشان نفرّق بينهم
    const typeCount = {}
    Object.values(allEquipment).forEach((t) => {
      typeCount[t] = (typeCount[t] || 0) + 1
    })
    const eqName = (e) => (typeCount[e.type] > 1 && e.code ? `${e.type} (${e.code})` : e.type)

    const clients = Object.values(byClient)
      .map((c) => ({
        ...c,
        equipmentList: Object.values(c.equipment)
          .map((e) => ({ ...e, name: eqName(e), dayCount: e.days.size, rows: [...e.rows].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id)) }))
          .sort((a, b) => b.hours - a.hours || b.meters - a.meters),
        supplyRows: [...c.supplyRows].sort((a, b) => (a.supply_date < b.supply_date ? -1 : a.supply_date > b.supply_date ? 1 : a.id - b.id)),
        supplyMeters: c.supply ? c.supply.meters : 0,
        dayCount: c.days.size,
      }))
      .sort((a, b) => b.hours - a.hours || b.meters + b.supplyMeters - (a.meters + a.supplyMeters))

    const totals = {
      hours: clients.reduce((s, c) => s + c.hours, 0),
      trips: clients.reduce((s, c) => s + c.trips, 0),
      meters: clients.reduce((s, c) => s + c.meters, 0),
      equipment: Object.keys(allEquipment).length,
      supplies: agg.grand,
    }
    return { clients, totals, hasMeterOps: totals.trips > 0, itemList: agg.itemList }
  }, [ops, supplies])

  const { clients, totals, hasMeterOps } = model

  // ---------- أسماء الفلاتر للعنوان ----------
  const names = (opts, ids) => ids.map((id) => opts.find((o) => o.value === id)?.label || '—').join('، ')
  const filterLines = [
    siteIds.length > 0 && `الموقع: ${names(siteOptions, siteIds)}`,
    clientIds.length > 0 && `العميل: ${names(clientOptions, clientIds)}`,
    supplierIds.length > 0 && `المورد: ${names(supplierOptions, supplierIds)}`,
    equipmentIds.length > 0 && `المعدة: ${names(equipmentOptions, equipmentIds)}`,
  ].filter(Boolean)
  const anyFilter = filterLines.length > 0

  function handlePeriod({ preset: p, from: f, to: t }) {
    setPreset(p)
    setFrom(f)
    setTo(t)
  }

  // ---------- Excel: شيت للملخص + شيت للمعدات + (تفاصيل يومية) + شيت للتوريدات ----------
  async function handleExcel() {
    try {
      const summaryCols = [
        { header: 'العميل', key: 'name', width: 30, type: 'text' },
        { header: 'الساعات', key: 'hours', width: 14, type: 'detail' },
        { header: 'أيام الشغل', key: 'days', width: 12, type: 'int' },
        { header: 'أكتر معدة اشتغلت', key: 'topEq', width: 28, type: 'text' },
        ...(hasMeterOps ? [{ header: 'نقلات مياه', key: 'trips', width: 14, type: 'int' }, { header: 'مياه م³', key: 'meters', width: 14, type: 'detail' }] : []),
        ...(showSupplies ? [{ header: 'عدد التوريدات', key: 'supCount', width: 14, type: 'int' }, { header: 'نقلات توريدات', key: 'supTrips', width: 14, type: 'int' }, { header: 'توريدات م³', key: 'supMeters', width: 14, type: 'detail' }] : []),
      ]
      const summaryRows = clients.map((c) => {
        const top = c.equipmentList.find((e) => e.hours > 0)
        return { name: c.name, hours: c.hours, days: c.dayCount, topEq: top ? `${top.name} (${num(top.hours)} س)` : '—', trips: c.trips, meters: c.meters, supCount: c.supply ? c.supply.supplies : 0, supTrips: c.supply ? c.supply.trips : 0, supMeters: c.supplyMeters }
      })
      const summaryTotals = { hours: totals.hours, trips: totals.trips, meters: totals.meters, supCount: totals.supplies.supplies, supTrips: totals.supplies.trips, supMeters: totals.supplies.meters }

      const eqCols = [
        { header: 'العميل', key: 'client', width: 28, type: 'text' },
        { header: 'المعدة', key: 'eq', width: 26, type: 'text' },
        { header: 'أيام الشغل', key: 'days', width: 12, type: 'int' },
        { header: 'الساعات', key: 'hours', width: 14, type: 'detail' },
        ...(hasMeterOps ? [{ header: 'نقلات', key: 'trips', width: 12, type: 'int' }, { header: 'م³', key: 'meters', width: 14, type: 'detail' }] : []),
      ]
      const eqRows = []
      clients.forEach((c) => c.equipmentList.forEach((e) => eqRows.push({ client: c.name, eq: e.name, days: e.dayCount, hours: e.hours, trips: e.trips, meters: e.meters })))

      const subtitle = `من ${fmtDate(from)} إلى ${fmtDate(to)}${filterLines.length ? ' — ' + filterLines.join(' — ') : ''}`
      const extraSheets = [
        { columns: eqCols, rows: eqRows, totals: { hours: totals.hours, trips: totals.trips, meters: totals.meters }, title: 'الساعات حسب المعدة', subtitle, sheetName: 'المعدات' },
      ]

      if (showOpDetails) {
        const dCols = [
          { header: 'العميل', key: 'client', width: 28, type: 'text' },
          { header: 'المعدة', key: 'eq', width: 24, type: 'text' },
          { header: 'التاريخ', key: 'date', width: 14, type: 'text' },
          { header: 'المورد', key: 'supplier', width: 24, type: 'text' },
          { header: 'الساعات', key: 'hours', width: 12, type: 'detail' },
          ...(hasMeterOps ? [{ header: 'نقلات', key: 'trips', width: 12, type: 'int' }, { header: 'م³', key: 'meters', width: 14, type: 'detail' }] : []),
        ]
        const dRows = []
        clients.forEach((c) => c.equipmentList.forEach((e) => e.rows.forEach((r) => dRows.push({ client: c.name, eq: e.name, date: fmtDate(r.date), supplier: r.supplier, hours: r.hours, trips: r.trips, meters: r.meters }))))
        extraSheets.push({ columns: dCols, rows: dRows, totals: { hours: totals.hours, trips: totals.trips, meters: totals.meters }, title: 'تفاصيل التشغيل اليومية', subtitle, sheetName: 'تفاصيل يومية' })
      }

      if (showSupplies && supplies.length > 0) {
        const sCols = [
          { header: 'العميل', key: 'client', width: 28, type: 'text' },
          { header: 'التاريخ', key: 'date', width: 14, type: 'text' },
          { header: 'النوع', key: 'item', width: 22, type: 'text' },
          { header: 'النقلات', key: 'trips', width: 12, type: 'int' },
          { header: 'سعة النقلة', key: 'cap', width: 12, type: 'detail' },
          { header: 'إجمالي م³', key: 'meters', width: 14, type: 'detail' },
          { header: 'ملاحظات', key: 'notes', width: 30, type: 'text' },
        ]
        const sRows = []
        clients.forEach((c) =>
          c.supplyRows.forEach((s) =>
            sRows.push({ client: c.name, date: fmtDate(s.supply_date), item: s.supply_items?.name || '—', trips: Number(s.trip_count || 0), cap: Number(s.cubic_capacity || 0), meters: Number(s.total_meters || 0), notes: s.notes || '' })
          )
        )
        extraSheets.push({ columns: sCols, rows: sRows, totals: { trips: totals.supplies.trips, meters: totals.supplies.meters }, title: 'تفاصيل التوريدات', subtitle, sheetName: 'التوريدات' })
      }

      await exportReportXlsx(summaryCols, summaryRows, summaryTotals, {
        title: 'تقرير الشغل — ملخص العملاء',
        subtitle,
        sheetName: 'الملخص',
        filename: `${buildFileName('ملخص الفترة', periodPart(from, to))}.xlsx`,
        extraSheets,
      })
    } catch (e) {
      showToast(`تعذّر تصدير Excel: ${e.message || e}`, 'error')
    }
  }

  const th = 'px-3 py-2 bg-[var(--bg-light)] border border-[var(--border)] text-center text-xs text-[var(--muted)] font-semibold'
  const td = 'px-3 py-2 border border-[var(--border)] text-center align-middle'
  const empty = totals.hours === 0 && totals.trips === 0 && totals.supplies.supplies === 0
  const checkCls = 'flex items-center gap-2 text-sm text-[var(--text-dark)] cursor-pointer select-none'

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-5">
      <div className="print:hidden">
        <h2 className="text-3xl font-extrabold text-[var(--text-dark)]">ملخص الفترة</h2>
        <p className="text-[var(--muted)] text-sm mt-1.5">الأرقام المهمة للفترة، وكل عميل في سطر واحد — جاهزة للطباعة أو PDF أو Excel.</p>
      </div>

      <div className="print:hidden bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 space-y-4">
        <PeriodPicker keys={['lastWeek']} preset={preset} from={from} to={to} onChange={handlePeriod}>
          <button type="button" onClick={() => window.print()} className="mr-auto px-5 py-1.5 rounded-md bg-[var(--accent)] text-[var(--on-accent)] text-sm font-bold hover:bg-[var(--accent-hover)]">
            🖨 طباعة / PDF
          </button>
          <button type="button" onClick={handleExcel} disabled={loading || empty} className="px-5 py-1.5 rounded-md bg-[var(--surface)] border border-[var(--border)] text-[var(--text-dark)] text-sm font-semibold hover:bg-[var(--bg-light)] disabled:opacity-50">
            Excel
          </button>
        </PeriodPicker>

        <div className="flex flex-wrap gap-3 items-end">
          <div className="min-w-[170px]"><SearchableMultiSelect label="الموقع" options={siteOptions} values={siteIds} onChange={setSiteIds} placeholder="كل المواقع" itemLabel="موقع" /></div>
          <div className="min-w-[170px]">
            <SearchableMultiSelect label="العميل (الشركة)" options={clientOptions.filter((c) => siteIds.length === 0 || siteIds.includes(c.site_id))} values={clientIds} onChange={setClientIds} placeholder="كل العملاء" itemLabel="عميل" />
          </div>
          <div className="min-w-[170px]"><SearchableMultiSelect label="المورد" options={supplierOptions} values={supplierIds} onChange={setSupplierIds} placeholder="كل الموردين" itemLabel="مورد" /></div>
          <div className="min-w-[170px]"><SearchableMultiSelect label="المعدة" options={equipmentOptions} values={equipmentIds} onChange={setEquipmentIds} placeholder="كل المعدات" itemLabel="معدة" /></div>
          {anyFilter && (
            <button type="button" onClick={() => { setSiteIds([]); setClientIds([]); setSupplierIds([]); setEquipmentIds([]) }} className="text-sm text-[var(--accent-text)] font-semibold hover:underline pb-2">
              مسح الفلاتر
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1 border-t border-[var(--border)]">
          <label className={checkCls}><input type="checkbox" checked={showOpDetails} onChange={(e) => setShowOpDetails(e.target.checked)} /> تفاصيل يومية لكل معدة (ملف Excel)</label>
        </div>
      </div>

      {from > to && <p className="text-red-600 text-sm">تاريخ «من» لازم يكون قبل «إلى».</p>}
      {error && <p className="text-red-600 text-sm">تعذّر تحميل التقرير: {error}</p>}
      {!showSupplies && (
        <p className="print:hidden text-xs text-[var(--muted)]">التوريدات مش ظاهرة لأنها مالهاش مورد ولا معدة — شيل فلتر المورد أو المعدة لو عايز تشوفها.</p>
      )}

      <div className="print-area space-y-6">
        {/* عنوان الورقة */}
        <div>
          <h2 className="text-2xl font-extrabold text-[var(--text-dark)] mb-1">ملخص الفترة — الفاتح للمقاولات</h2>
          <p className="text-sm font-semibold text-[var(--text-dark)]">
            الفترة: من {fmtDate(from)} إلى {fmtDate(to)}
            {preset !== 'custom' && presetLabel(preset) ? ` (${presetLabel(preset)})` : ''}
          </p>
          {anyFilter && <p className="text-xs text-[var(--muted)] mt-1">{filterLines.join(' — ')}</p>}
        </div>

        <OwnDataNotice currentUser={currentUser} />

        {loading ? (
          <p className="text-center text-[var(--muted)] py-12">جارٍ التحميل...</p>
        ) : empty ? (
          <p className="text-center text-[var(--muted)] py-12">مفيش شغل ولا توريدات في الفترة دي بالفلتر ده.</p>
        ) : (
          <>
            {/* الملخص العام */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Stat label="ساعات التشغيل" value={num(totals.hours)} />
              <Stat label="عدد المعدات الشغّالة" value={num(totals.equipment, 0)} />
              {hasMeterOps && <Stat label="مياه (متر مكعب)" value={num(totals.meters)} note={`${num(totals.trips, 0)} نقلة`} />}
              {showSupplies && <Stat label="التوريدات (م³)" value={num(totals.supplies.meters)} note={`${num(totals.supplies.supplies, 0)} توريد / ${num(totals.supplies.trips, 0)} نقلة`} />}
            </div>

            {/* الأعلى + جملة التلخيص: أول الصفحة وبتتطبع */}
            <ReportHighlights part="top" ops={ops} supplies={supplies} showSupplies={showSupplies} />

            {/* ملخص العملاء: جدول واحد بسيط — كل عميل في سطر */}
            <div>
              <h3 className="font-bold text-sm text-[var(--text-dark)] mb-2 inline-block">كل عميل إيه اللي اتعمل له <span className="font-normal text-[var(--muted)] text-xs">— دوس «تفصيل» جنب أي عميل تظهر تفاصيله في جداول منظمة تحت صفه مباشرة، والتفصيل المفتوح بيتطبع مع الورقة</span></h3>
                <details className="print:hidden relative inline-block mr-2 align-middle">
                  <summary className="cursor-pointer text-xs font-bold border border-[var(--border)] rounded px-2 py-1 select-none list-none inline-block">الأعمدة ▾</summary>
                  <div className="absolute z-20 mt-1 w-52 bg-[var(--surface)] border border-[var(--border)] rounded-lg shadow-lg p-2 space-y-1" style={{ insetInlineStart: 0 }}>
                    {[['hours', 'الساعات'], ['days', 'أيام الشغل'], ['top', 'أكتر معدة اشتغلت'], ...(hasMeterOps ? [['water', 'مياه (م³)'], ['waterTrips', 'نقلات مياه']] : []), ...(showSupplies ? [['sup', 'توريدات (م³)'], ['supCount', 'عدد التوريدات'], ['supTrips', 'نقلات توريد']] : [])].map(([k, l]) => (
                      <label key={k} className="flex items-center gap-2 text-xs cursor-pointer"><input type="checkbox" checked={colOn(k)} onChange={() => toggleCol(k)} /> {l}</label>
                    ))}
                    {hiddenCols.length > 0 && <button type="button" onClick={() => setHiddenCols([])} className="text-xs font-bold text-[var(--accent-text)] pt-1">إظهار الكل</button>}
                  </div>
                </details>
              <div className="overflow-x-auto rounded-md">
                <table className="w-full text-sm border-collapse bg-[var(--surface)]">
                  <thead>
                    <tr>
                      <th className={`${th} text-right`}>العميل</th>
                      {colOn('hours') && <th className={th}>الساعات</th>}
                      {colOn('days') && <th className={th}>أيام الشغل</th>}
                      {colOn('top') && <th className={th}>أكتر معدة اشتغلت</th>}
                      {hasMeterOps && colOn('water') && <th className={th}>مياه (م³)</th>}
                      {hasMeterOps && colOn('waterTrips') && <th className={th}>نقلات مياه</th>}
                      {showSupplies && colOn('sup') && <th className={th}>توريدات (م³)</th>}
                      {showSupplies && colOn('supCount') && <th className={th}>عدد التوريدات</th>}
                      {showSupplies && colOn('supTrips') && <th className={th}>نقلات توريد</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {clients.map((c) => {
                      const top = c.equipmentList.find((e) => e.hours > 0)
                      const isOpen = !!expandedClients[c.id]
                      const colCount = 1 + ['hours', 'days', 'top'].filter(colOn).length + (hasMeterOps ? ['water', 'waterTrips'].filter(colOn).length : 0) + (showSupplies ? ['sup', 'supCount', 'supTrips'].filter(colOn).length : 0)
                      return (
                        <Fragment key={c.id}>
                          <tr className={`print:break-inside-avoid ${isOpen ? 'border-r-4 border-r-[var(--accent)]' : ''}`}>
                            <td className={`${td} text-right font-medium text-[var(--text-dark)]`}>
                              <button
                                type="button"
                                onClick={() => setExpandedClients((s) => ({ ...s, [c.id]: !s[c.id] }))}
                                className="print:hidden text-[var(--accent-text)] font-bold text-xs ml-1 border border-[var(--border)] rounded px-1.5 py-0.5 hover:bg-[var(--bg-light)]"
                                aria-expanded={isOpen}
                              >
                                {isOpen ? '▾ إخفاء التفصيل' : '▸ تفصيل'}
                              </button>
                              {c.name}
                            </td>
                            {colOn('hours') && <td className={`${td} font-semibold`}>{c.hours ? num(c.hours) : '—'}</td>}
                            {colOn('days') && <td className={`${td} text-[var(--muted)]`}>{c.dayCount || '—'}</td>}
                            {colOn('top') && <td className={`${td} text-[var(--muted)]`}>{top ? `${top.name} (${num(top.hours)} س)` : '—'}</td>}
                            {hasMeterOps && colOn('water') && <td className={`${td} text-[var(--muted)]`}>{c.meters ? num(c.meters) : '—'}</td>}
                            {hasMeterOps && colOn('waterTrips') && <td className={`${td} text-[var(--muted)]`}>{c.trips ? num(c.trips, 0) : '—'}</td>}
                            {showSupplies && colOn('sup') && <td className={`${td} text-[var(--muted)]`}>{c.supplyMeters ? num(c.supplyMeters) : '—'}</td>}
                            {showSupplies && colOn('supCount') && <td className={`${td} text-[var(--muted)]`}>{c.supply ? num(c.supply.supplies, 0) : '—'}</td>}
                            {showSupplies && colOn('supTrips') && <td className={`${td} text-[var(--muted)]`}>{c.supply ? num(c.supply.trips, 0) : '—'}</td>}
                          </tr>
                          {isOpen && (
                            <tr className="border-r-4 border-r-[var(--accent)] border-b-4 border-b-[var(--border)]">
                              <td colSpan={colCount} className="p-3 bg-[var(--bg-light)]/50">
                                <ClientDetail c={c} onClose={() => setExpandedClients((s) => ({ ...s, [c.id]: false }))} />
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      )
                    })}
                    <tr className="bg-[var(--bg-light)] font-bold">
                      <td className={`${td} text-right`}>الإجمالي ({clients.length} عميل)</td>
                      {colOn('hours') && <td className={td}>{num(totals.hours)}</td>}
                      {colOn('days') && <td className={td}></td>}
                      {colOn('top') && <td className={td}></td>}
                      {hasMeterOps && colOn('water') && <td className={td}>{num(totals.meters)}</td>}
                      {hasMeterOps && colOn('waterTrips') && <td className={td}>{num(totals.trips, 0)}</td>}
                      {showSupplies && colOn('sup') && <td className={td}>{num(totals.supplies.meters)}</td>}
                      {showSupplies && colOn('supCount') && <td className={td}>{num(totals.supplies.supplies, 0)}</td>}
                      {showSupplies && colOn('supTrips') && <td className={td}>{num(totals.supplies.trips, 0)}</td>}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* التحليلات التفصيلية: للشاشة بس، مطوية افتراضيًا — الطباعة بتطلع الملخص بس */}
            <details className="print:hidden bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4">
              <summary className="cursor-pointer font-bold text-sm text-[var(--text-dark)] select-none">جدول التوريدات بالتفصيل (عميل × نوع) — للشاشة بس، مش بيتطبع</summary>
              <div className="mt-4">
                <ReportHighlights part="rest" ops={ops} supplies={supplies} showSupplies={showSupplies} />
              </div>
            </details>

            <p className="text-[13px] text-[var(--muted)] leading-relaxed border-t border-[var(--border)] pt-3">
              الساعات = عمليات التشغيل النشطة بس (المحذوف مش داخل). عربيات المياه بتتحسب بالنقلات والمتر المكعب مش بالساعة. إجمالي م³ في التوريدات = النقلات × سعة النقلة.
              طُبع بتاريخ {fmtDate(new Date().toISOString())}.
            </p>
          </>
        )}
      </div>
    </div>
  )
}

function ClientDetail({ c, onClose }) {
  const hourEq = c.equipmentList.filter((e) => e.hours > 0)
  const tripEq = c.equipmentList.filter((e) => e.hours === 0 && (e.trips > 0 || e.meters > 0))
  const supplyItems = c.supply ? Object.values(c.supply.items).sort((a, b) => b.meters - a.meters) : []
  const thD = 'py-2 px-3 font-semibold text-[var(--muted)] text-xs border-b border-[var(--border)] text-center'
  const tdD = 'py-2 px-3 text-center text-sm border-b border-[var(--border)]/50'
  return (
    <div className="print:break-inside-avoid bg-[var(--surface)] border border-[var(--border)] rounded-xl overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 bg-[var(--bg-light)] border-b border-[var(--border)]">
        <h3 className="font-extrabold text-sm text-[var(--text-dark)]">تفاصيل: {c.name}</h3>
        <button type="button" onClick={onClose} className="print:hidden text-xs font-bold text-[var(--muted)] hover:text-[var(--text-dark)]">✕ إغلاق</button>
      </div>
      <div className="p-4 space-y-5">
        {hourEq.length > 0 && (
          <div>
            <h4 className="font-bold text-xs text-[var(--text-dark)] mb-2">المعدات والساعات</h4>
            <table className="w-full border-collapse border border-[var(--border)] rounded-md overflow-hidden">
              <thead className="bg-[var(--bg-light)]">
                <tr>
                  <th className={`${thD} !text-right`}>المعدة</th>
                  <th className={thD}>الساعات</th>
                  <th className={thD}>أيام الشغل</th>
                </tr>
              </thead>
              <tbody>
                {hourEq.map((e) => (
                  <tr key={e.id}>
                    <td className={`${tdD} !text-right text-[var(--text-dark)] font-medium`}>{e.name}</td>
                    <td className={`${tdD} font-semibold`}>{num(e.hours)}</td>
                    <td className={`${tdD} text-[var(--muted)]`}>{e.dayCount}</td>
                  </tr>
                ))}
                <tr className="bg-[var(--bg-light)] font-bold">
                  <td className={`${tdD} !text-right`}>إجمالي المعدات</td>
                  <td className={tdD}>{num(hourEq.reduce((s, e) => s + e.hours, 0))}</td>
                  <td className={tdD}></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        {tripEq.length > 0 && (
          <div>
            <h4 className="font-bold text-xs text-[var(--text-dark)] mb-2">المياه والنقلات</h4>
            <table className="w-full border-collapse border border-[var(--border)] rounded-md overflow-hidden">
              <thead className="bg-[var(--bg-light)]">
                <tr>
                  <th className={`${thD} !text-right`}>العربية</th>
                  <th className={thD}>النقلات</th>
                  <th className={thD}>مياه (م³)</th>
                  <th className={thD}>أيام الشغل</th>
                </tr>
              </thead>
              <tbody>
                {tripEq.map((e) => (
                  <tr key={e.id}>
                    <td className={`${tdD} !text-right text-[var(--text-dark)] font-medium`}>{e.name}</td>
                    <td className={`${tdD} font-semibold`}>{num(e.trips, 0)}</td>
                    <td className={`${tdD} font-semibold`}>{num(e.meters)}</td>
                    <td className={`${tdD} text-[var(--muted)]`}>{e.dayCount}</td>
                  </tr>
                ))}
                <tr className="bg-[var(--bg-light)] font-bold">
                  <td className={`${tdD} !text-right`}>الإجمالي</td>
                  <td className={tdD}>{num(tripEq.reduce((s, e) => s + e.trips, 0), 0)}</td>
                  <td className={tdD}>{num(tripEq.reduce((s, e) => s + e.meters, 0))}</td>
                  <td className={tdD}></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        {supplyItems.length > 0 && (
          <div>
            <h4 className="font-bold text-xs text-[var(--text-dark)] mb-2">التوريدات بالنوع</h4>
            <table className="w-full border-collapse border border-[var(--border)] rounded-md overflow-hidden">
              <thead className="bg-[var(--bg-light)]">
                <tr>
                  <th className={`${thD} !text-right`}>النوع</th>
                  <th className={thD}>عدد التوريدات</th>
                  <th className={thD}>النقلات</th>
                  <th className={thD}>سعة النقلة (م³)</th>
                  <th className={thD}>إجمالي م³</th>
                </tr>
              </thead>
              <tbody>
                {supplyItems.map((it) => (
                  <tr key={it.id}>
                    <td className={`${tdD} !text-right text-[var(--text-dark)] font-medium`}>{it.name}</td>
                    <td className={`${tdD} text-[var(--muted)]`}>{num(it.supplies, 0)}</td>
                    <td className={`${tdD} text-[var(--muted)]`}>{num(it.trips, 0)}</td>
                    <td className={`${tdD} text-[var(--muted)]`}>{capText(it)}</td>
                    <td className={`${tdD} font-semibold`}>{num(it.meters)}</td>
                  </tr>
                ))}
                <tr className="bg-[var(--bg-light)] font-bold">
                  <td className={`${tdD} !text-right`}>الإجمالي</td>
                  <td className={tdD}>{num(supplyItems.reduce((s, it) => s + it.supplies, 0), 0)}</td>
                  <td className={tdD}>{num(supplyItems.reduce((s, it) => s + it.trips, 0), 0)}</td>
                  <td className={tdD}></td>
                  <td className={tdD}>{num(supplyItems.reduce((s, it) => s + it.meters, 0))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

function Stat({ label, value, note }) {
  return (
    <div className="stat-card bg-[var(--surface)] border border-[var(--border)] rounded-xl p-3.5">
      <div className="text-[var(--muted)] text-xs mb-1">{label}</div>
      <div className="text-[var(--text-dark)] text-2xl font-extrabold">{value}</div>
      {note && <div className="text-[var(--muted)] text-[13px] mt-1">{note}</div>}
    </div>
  )
}
