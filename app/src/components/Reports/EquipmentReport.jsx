import { useState, useEffect, useMemo, Fragment } from 'react'
import { supabase } from '../../lib/supabaseClient'
import SearchableMultiSelect from '../common/SearchableMultiSelect'
import PeriodPicker from '../common/PeriodPicker'
import OwnDataNotice from '../common/OwnDataNotice'
import { useSiteOptions } from '../../utils/useSiteOptions'
import { usePersistentState } from '../../utils/usePersistentState'
import { usePrintName, periodPart, buildFileName } from '../../utils/printName'
import { fetchAll } from '../../utils/fetchAll'
import { scopeOperationsQuery } from '../../utils/siteScope'
import { fmtDate } from '../../utils/dates'
import { num } from '../../utils/format'
import { presetRange, presetLabel } from '../../utils/datePresets'

/**
 * تقرير المعدات — شاشة لوحدها: نفس استعلام عمليات «تشغيل» النشطة ونفس طريقة الجمع بتاعة «ملخص الفترة»،
 * بس مرتبة حسب المعدة: كل معدة اشتغلت كام ساعة وكام يوم ولمين. عربيات المياه في جدول لوحدها بالنقلات والمتر المكعب.
 */
export default function EquipmentReport({ currentUser }) {
  const [defFrom, defTo] = presetRange('lastWeek')
  const [rawPreset, setPreset] = usePersistentState('eq_equipment_report_preset', 'lastWeek')
  const preset = rawPreset === 'custom' ? 'custom' : 'lastWeek'
  const [from, setFrom] = usePersistentState('eq_equipment_report_from', defFrom)
  const [to, setTo] = usePersistentState('eq_equipment_report_to', defTo)
  const [siteIds, setSiteIds] = usePersistentState('eq_equipment_report_sites', [])
  const [clientIds, setClientIds] = usePersistentState('eq_equipment_report_clients', [])
  const [supplierIds, setSupplierIds] = usePersistentState('eq_equipment_report_suppliers', [])
  const [equipmentIds, setEquipmentIds] = usePersistentState('eq_equipment_report_equipment', [])
  const [showClients, setShowClients] = usePersistentState('eq_equipment_report_clients_rows', true)
  usePrintName('تقرير المعدات', periodPart(from, to))
  const siteOptions = useSiteOptions()
  const [clientOptions, setClientOptions] = useState([])
  const [supplierOptions, setSupplierOptions] = useState([])
  const [equipmentOptions, setEquipmentOptions] = useState([])
  const [ops, setOps] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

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
        if (!cancelled) setOps(opRows || [])
      } catch (e) {
        if (!cancelled) setError(e.message || String(e))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [from, to, siteIds, clientIds, supplierIds, equipmentIds, currentUser])

  // معدة ← (ساعات، أيام، نقلات، م³) وتحتها عملاءها
  const model = useMemo(() => {
    const byEq = {}
    const typeKeys = {}
    ops.forEach((o) => {
      const ekey = o.equipment_id == null ? 'none' : String(o.equipment_id)
      const type = o.equipment?.type || 'بدون معدة'
      typeKeys[ekey] = type
      if (!byEq[ekey]) byEq[ekey] = { id: ekey, type, code: o.equipment?.code || '', hours: 0, trips: 0, meters: 0, days: new Set(), clients: {} }
      const e = byEq[ekey]
      const hours = Number(o.hours || 0)
      const trips = Number(o.trip_count || 0)
      const meters = Number(o.total_meters || 0)
      e.hours += hours
      e.trips += trips
      e.meters += meters
      e.days.add(o.operation_date)
      const ckey = o.client_id == null ? 'none' : String(o.client_id)
      if (!e.clients[ckey]) e.clients[ckey] = { id: ckey, name: o.clients?.name || (o.client_id == null ? 'بدون عميل' : '—'), hours: 0, trips: 0, meters: 0, days: new Set() }
      const c = e.clients[ckey]
      c.hours += hours
      c.trips += trips
      c.meters += meters
      c.days.add(o.operation_date)
    })
    const typeCount = {}
    Object.values(typeKeys).forEach((t) => { typeCount[t] = (typeCount[t] || 0) + 1 })
    const list = Object.values(byEq).map((e) => ({
      ...e,
      name: typeCount[e.type] > 1 && e.code ? `${e.type} (${e.code})` : e.type,
      dayCount: e.days.size,
      clientList: Object.values(e.clients).map((c) => ({ ...c, dayCount: c.days.size })).sort((a, b) => b.hours - a.hours || b.meters - a.meters),
    }))
    const hourEq = list.filter((e) => e.hours > 0).sort((a, b) => b.hours - a.hours || b.meters - a.meters)
    const tripEq = list.filter((e) => e.hours === 0 && (e.trips > 0 || e.meters > 0)).sort((a, b) => b.meters - a.meters)
    const allDays = new Set(ops.map((o) => o.operation_date))
    return {
      hourEq,
      tripEq,
      totals: {
        equipment: list.length,
        hours: list.reduce((s, e) => s + e.hours, 0),
        trips: list.reduce((s, e) => s + e.trips, 0),
        meters: list.reduce((s, e) => s + e.meters, 0),
        days: allDays.size,
      },
    }
  }, [ops])
  const { hourEq, tripEq, totals } = model

  const names = (opts, ids) => ids.map((id) => opts.find((o) => o.value === id)?.label || '—').join('، ')
  const filterLines = [
    siteIds.length > 0 && `الموقع: ${names(siteOptions, siteIds)}`,
    clientIds.length > 0 && `العميل: ${names(clientOptions, clientIds)}`,
    supplierIds.length > 0 && `المورد: ${names(supplierOptions, supplierIds)}`,
    equipmentIds.length > 0 && `المعدة: ${names(equipmentOptions, equipmentIds)}`,
  ].filter(Boolean)
  const anyFilter = filterLines.length > 0
  const empty = hourEq.length === 0 && tripEq.length === 0

  const th = 'px-3 py-2 bg-[var(--bg-light)] border border-[var(--border)] text-center text-xs text-[var(--muted)] font-semibold'
  const td = 'px-3 py-2 border border-[var(--border)] text-center align-middle'

  const Table = ({ title, rows, water }) => (
    <div>
      <h3 className="font-bold text-sm text-[var(--text-dark)] mb-2 print:break-after-avoid">{title}</h3>
      <div className="overflow-x-auto rounded-md">
        <table className="w-full text-sm border-collapse bg-[var(--surface)]">
          <thead>
            <tr>
              <th className={`${th} text-right`}>{water ? 'العربية / العميل' : 'المعدة / العميل'}</th>
              {water ? (
                <>
                  <th className={th}>النقلات</th>
                  <th className={th}>مياه (م³)</th>
                </>
              ) : (
                <th className={th}>الساعات</th>
              )}
              <th className={th}>أيام الشغل</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <Fragment key={e.id}>
                <tr className={`print:break-inside-avoid ${showClients ? 'bg-[var(--bg-light)] font-bold' : ''}`}>
                  <td className={`${td} text-right text-[var(--text-dark)] font-medium`}>{e.name}</td>
                  {water ? (
                    <>
                      <td className={`${td} font-semibold`}>{num(e.trips, 0)}</td>
                      <td className={`${td} font-semibold`}>{num(e.meters)}</td>
                    </>
                  ) : (
                    <td className={`${td} font-semibold`}>{num(e.hours)}</td>
                  )}
                  <td className={`${td} text-[var(--muted)]`}>{e.dayCount}</td>
                </tr>
                {showClients && e.clientList.map((c) => (
                  <tr key={c.id} className="print:break-inside-avoid">
                    <td className={`${td} text-right text-[var(--text-dark)] pr-8`}>{c.name}</td>
                    {water ? (
                      <>
                        <td className={`${td} text-[var(--muted)]`}>{num(c.trips, 0)}</td>
                        <td className={`${td} text-[var(--muted)]`}>{num(c.meters)}</td>
                      </>
                    ) : (
                      <td className={`${td} text-[var(--muted)]`}>{num(c.hours)}</td>
                    )}
                    <td className={`${td} text-[var(--muted)]`}>{c.dayCount}</td>
                  </tr>
                ))}
              </Fragment>
            ))}
            <tr className="bg-[var(--bg-light)] font-extrabold">
              <td className={`${td} text-right`}>الإجمالي ({rows.length})</td>
              {water ? (
                <>
                  <td className={td}>{num(rows.reduce((s, e) => s + e.trips, 0), 0)}</td>
                  <td className={td}>{num(rows.reduce((s, e) => s + e.meters, 0))}</td>
                </>
              ) : (
                <td className={td}>{num(rows.reduce((s, e) => s + e.hours, 0))}</td>
              )}
              <td className={td}></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-5">
      <div className="print:hidden bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 space-y-4">
        <PeriodPicker keys={['lastWeek']} preset={preset} from={from} to={to} onChange={({ preset: p, from: f, to: t }) => { setPreset(p); setFrom(f); setTo(t) }}>
          <button type="button" onClick={() => window.print()} className="mr-auto px-5 py-1.5 rounded-md bg-[var(--accent)] text-[var(--on-accent)] text-sm font-bold hover:bg-[var(--accent-hover)]">
            🖨 طباعة / PDF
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
            <button type="button" onClick={() => { setSiteIds([]); setClientIds([]); setSupplierIds([]); setEquipmentIds([]) }} className="text-sm text-[var(--accent-text)] font-semibold hover:underline pb-2">مسح الفلاتر</button>
          )}
          <label className="flex items-center gap-2 text-sm text-[var(--text-dark)] cursor-pointer select-none pb-2 mr-auto">
            <input type="checkbox" checked={showClients} onChange={(e) => setShowClients(e.target.checked)} /> عملاء كل معدة تحتها
          </label>
        </div>
      </div>

      {from > to && <p className="text-red-600 text-sm">تاريخ «من» لازم يكون قبل «إلى».</p>}
      {error && <p className="text-red-600 text-sm">تعذّر تحميل التقرير: {error}</p>}

      <div className="print-area space-y-6">
        <div>
          <h2 className="text-2xl font-extrabold text-[var(--text-dark)] mb-1">تقرير المعدات — شركة النموذج للمقاولات</h2>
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
          <p className="text-center text-[var(--muted)] py-12">مفيش شغل معدات في الفترة دي بالفلتر ده.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Stat label="ساعات التشغيل" value={num(totals.hours)} />
              <Stat label="عدد المعدات الشغّالة" value={num(totals.equipment, 0)} />
              <Stat label="أيام فيها شغل" value={num(totals.days, 0)} />
              {totals.trips > 0 && <Stat label="مياه (متر مكعب)" value={num(totals.meters)} note={`${num(totals.trips, 0)} نقلة`} />}
            </div>
            {hourEq.length > 0 && <Table title="المعدات والساعات" rows={hourEq} />}
            {tripEq.length > 0 && <Table title="المياه والنقلات" rows={tripEq} water />}
            <p className="text-[13px] text-[var(--muted)] leading-relaxed border-t border-[var(--border)] pt-3">
              الساعات = عمليات التشغيل النشطة بس (المحذوف مش داخل). عربيات المياه بتتحسب بالنقلات والمتر المكعب مش بالساعة. طُبع بتاريخ {fmtDate(new Date().toISOString())}.
            </p>
          </>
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
