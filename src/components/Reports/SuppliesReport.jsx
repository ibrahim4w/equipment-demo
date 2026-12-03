import { useState, useEffect, useMemo, Fragment } from 'react'
import { supabase } from '../../lib/supabaseClient'
import SearchableMultiSelect from '../common/SearchableMultiSelect'
import PeriodPicker from '../common/PeriodPicker'
import OwnDataNotice from '../common/OwnDataNotice'
import SuppliesByItemChart from '../common/SuppliesByItemChart'
import { useSiteOptions } from '../../utils/useSiteOptions'
import { usePersistentState } from '../../utils/usePersistentState'
import { usePrintName, periodPart, buildFileName } from '../../utils/printName'
import { fetchAll } from '../../utils/fetchAll'
import { scopeSuppliesQuery } from '../../utils/siteScope'
import { fmtDate } from '../../utils/dates'
import { num } from '../../utils/format'
import { presetRange, presetLabel } from '../../utils/datePresets'
import { aggregateSupplies, capText } from '../../utils/suppliesAggregate'

/**
 * تقرير التوريدات — شاشة لوحدها: نفس استعلام التوريدات ونفس دالة التجميع بتاعة «ملخص الفترة» (aggregateSupplies)،
 * شكل وترتيب بس: كروت الإجمالي، التوريدات حسب النوع، جدول عميل × نوع، وتفاصيل التوريدات (سطر لكل توريد).
 */
export default function SuppliesReport({ currentUser }) {
  const [defFrom, defTo] = presetRange('lastWeek')
  const [rawPreset, setPreset] = usePersistentState('eq_supplies_report_preset', 'lastWeek')
  const preset = rawPreset === 'custom' ? 'custom' : 'lastWeek'
  const [from, setFrom] = usePersistentState('eq_supplies_report_from', defFrom)
  const [to, setTo] = usePersistentState('eq_supplies_report_to', defTo)
  const [siteIds, setSiteIds] = usePersistentState('eq_supplies_report_sites', [])
  const [clientIds, setClientIds] = usePersistentState('eq_supplies_report_clients', [])
  usePrintName('تقرير التوريدات', periodPart(from, to))
  const siteOptions = useSiteOptions()
  const [clientOptions, setClientOptions] = useState([])
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showList, setShowList] = useState(true)

  useEffect(() => {
    supabase.from('clients').select('id, name, site_id').neq('status', 'محذوف').order('name').then((c) => {
      setClientOptions((c.data || []).map((x) => ({ value: x.id, label: x.name, site_id: x.site_id })))
    })
  }, [])

  useEffect(() => {
    if (!from || !to || from > to) return undefined
    let cancelled = false
    setLoading(true)
    setError('')
    ;(async () => {
      try {
        const supRows = await fetchAll(() => {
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
        if (!cancelled) setRows(supRows || [])
      } catch (e) {
        if (!cancelled) setError(e.message || String(e))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [from, to, siteIds, clientIds, currentUser])

  const agg = useMemo(() => aggregateSupplies(rows), [rows])
  const list = useMemo(() => [...rows].sort((a, b) => (a.supply_date < b.supply_date ? -1 : a.supply_date > b.supply_date ? 1 : a.id - b.id)), [rows])
  const { grand, clientList, itemList } = agg

  const names = (opts, ids) => ids.map((id) => opts.find((o) => o.value === id)?.label || '—').join('، ')
  const filterLines = [
    siteIds.length > 0 && `الموقع: ${names(siteOptions, siteIds)}`,
    clientIds.length > 0 && `العميل: ${names(clientOptions, clientIds)}`,
  ].filter(Boolean)
  const anyFilter = filterLines.length > 0

  const th = 'px-3 py-2 bg-[var(--bg-light)] border border-[var(--border)] text-center text-xs text-[var(--muted)] font-semibold'
  const td = 'px-3 py-2 border border-[var(--border)] text-center align-middle'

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
          {anyFilter && (
            <button type="button" onClick={() => { setSiteIds([]); setClientIds([]) }} className="text-sm text-[var(--accent-text)] font-semibold hover:underline pb-2">مسح الفلاتر</button>
          )}
          <label className="flex items-center gap-2 text-sm text-[var(--text-dark)] cursor-pointer select-none pb-2 mr-auto">
            <input type="checkbox" checked={showList} onChange={(e) => setShowList(e.target.checked)} /> قايمة تفاصيل التوريدات
          </label>
        </div>
      </div>

      {from > to && <p className="text-red-600 text-sm">تاريخ «من» لازم يكون قبل «إلى».</p>}
      {error && <p className="text-red-600 text-sm">تعذّر تحميل التقرير: {error}</p>}

      <div className="print-area space-y-6">
        <div>
          <h2 className="text-2xl font-extrabold text-[var(--text-dark)] mb-1">تقرير التوريدات — الفاتح للمقاولات</h2>
          <p className="text-sm font-semibold text-[var(--text-dark)]">
            الفترة: من {fmtDate(from)} إلى {fmtDate(to)}
            {preset !== 'custom' && presetLabel(preset) ? ` (${presetLabel(preset)})` : ''}
          </p>
          {anyFilter && <p className="text-xs text-[var(--muted)] mt-1">{filterLines.join(' — ')}</p>}
        </div>

        <OwnDataNotice currentUser={currentUser} />

        {loading ? (
          <p className="text-center text-[var(--muted)] py-12">جارٍ التحميل...</p>
        ) : grand.supplies === 0 ? (
          <p className="text-center text-[var(--muted)] py-12">مفيش توريدات في الفترة دي بالفلتر ده.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Stat label="إجمالي التوريدات (م³)" value={num(grand.meters)} />
              <Stat label="عدد التوريدات" value={num(grand.supplies, 0)} />
              <Stat label="عدد النقلات" value={num(grand.trips, 0)} />
              <Stat label="عملاء اتوردلهم" value={num(clientList.length, 0)} note={`${num(itemList.length, 0)} نوع`} />
            </div>

            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 break-inside-avoid">
              <h3 className="font-bold text-sm text-[var(--text-dark)] mb-3 print:break-after-avoid">التوريدات حسب النوع</h3>
              <SuppliesByItemChart items={itemList} />
            </div>

            <div>
              <h3 className="font-bold text-sm text-[var(--text-dark)] mb-2 print:break-after-avoid">كل عميل إيه اتورّدله (عميل × نوع)</h3>
              <div className="overflow-x-auto rounded-md">
                <table className="w-full text-sm border-collapse bg-[var(--surface)]">
                  <thead>
                    <tr>
                      <th className={`${th} text-right`}>العميل / النوع</th>
                      <th className={th}>عدد التوريدات</th>
                      <th className={th}>النقلات</th>
                      <th className={th}>سعة النقلة (م³)</th>
                      <th className={th}>إجمالي م³</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clientList.map((c) => (
                      <Fragment key={c.id}>
                        <tr className="bg-[var(--bg-light)] font-bold print:break-inside-avoid">
                          <td className={`${td} text-right`}>{c.name}</td>
                          <td className={td}>{num(c.supplies, 0)}</td>
                          <td className={td}>{num(c.trips, 0)}</td>
                          <td className={td}></td>
                          <td className={td}>{num(c.meters)}</td>
                        </tr>
                        {Object.values(c.items).sort((a, b) => b.meters - a.meters).map((it) => (
                          <tr key={it.id} className="print:break-inside-avoid">
                            <td className={`${td} text-right text-[var(--text-dark)] pr-8`}>{it.name}</td>
                            <td className={`${td} text-[var(--muted)]`}>{num(it.supplies, 0)}</td>
                            <td className={`${td} text-[var(--muted)]`}>{num(it.trips, 0)}</td>
                            <td className={`${td} text-[var(--muted)]`}>{capText(it)}</td>
                            <td className={`${td} font-semibold`}>{num(it.meters)}</td>
                          </tr>
                        ))}
                      </Fragment>
                    ))}
                    <tr className="bg-[var(--bg-light)] font-extrabold">
                      <td className={`${td} text-right`}>الإجمالي العام</td>
                      <td className={td}>{num(grand.supplies, 0)}</td>
                      <td className={td}>{num(grand.trips, 0)}</td>
                      <td className={td}></td>
                      <td className={td}>{num(grand.meters)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {showList && (
              <div>
                <h3 className="font-bold text-sm text-[var(--text-dark)] mb-2 print:break-after-avoid">التوريدات واحدة واحدة</h3>
                <div className="overflow-x-auto rounded-md">
                  <table className="w-full text-sm border-collapse bg-[var(--surface)]">
                    <thead>
                      <tr>
                        <th className={th}>التاريخ</th>
                        <th className={`${th} text-right`}>العميل</th>
                        <th className={th}>النوع</th>
                        <th className={th}>النقلات</th>
                        <th className={th}>سعة النقلة</th>
                        <th className={th}>إجمالي م³</th>
                        <th className={`${th} text-right`}>ملاحظات</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((s) => (
                        <tr key={s.id} className="print:break-inside-avoid">
                          <td className={`${td} whitespace-nowrap`}>{fmtDate(s.supply_date)}</td>
                          <td className={`${td} text-right`}>{s.clients?.name || '—'}</td>
                          <td className={td}>{s.supply_items?.name || '—'}</td>
                          <td className={td}>{num(Number(s.trip_count || 0), 0)}</td>
                          <td className={`${td} text-[var(--muted)]`}>{Number(s.cubic_capacity || 0) ? num(Number(s.cubic_capacity)) : '—'}</td>
                          <td className={`${td} font-semibold`}>{num(Number(s.total_meters || 0))}</td>
                          <td className={`${td} text-right text-[var(--muted)]`}>{s.notes || ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <p className="text-[13px] text-[var(--muted)] leading-relaxed border-t border-[var(--border)] pt-3">
              إجمالي م³ = عدد النقلات × سعة النقلة. التوريدات النشطة بس (المحذوف مش داخل). طُبع بتاريخ {fmtDate(new Date().toISOString())}.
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
