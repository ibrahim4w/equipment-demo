import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { localDate, fmtDate } from '../../utils/dates'
import { fetchAll } from '../../utils/fetchAll'
import { scopeOperationsQuery, scopeSuppliesQuery } from '../../utils/siteScope'
import { dashboardRange } from './dashboardMetrics'
import OwnDataNotice from '../common/OwnDataNotice'
import './role-dash.css'
import DateField from '../common/DateField'

/**
 * كل الأدوار تبدأ بآخر أسبوع تسجيل كامل (السبت–جمعة)، وفي اختيار يوم محدد للعرض لوحده.
 */
export default function TodayDashboard({ currentUser, onNavigate }) {
  const isFuel = currentUser.role === 'fuel'
  const [day, setDay] = useState(localDate())
  const [preset, setPreset] = useState('lastWeek')
  const period = preset === 'day' ? { from: day, to: day } : dashboardRange(preset)
  const { from, to } = period
  const [loading, setLoading] = useState(true)
  const [ops, setOps] = useState([])
  const [supplies, setSupplies] = useState({ count: 0, meters: 0 })
  const [error, setError] = useState('')

  useEffect(() => {
    if (!from || !to) return undefined
    let cancelled = false
    // Clear the previous day while a new data request starts.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true)
    setError('')
    ;(async () => {
      try {
        const opsRows = await fetchAll(() => {
          let q = supabase
            .from('operations')
            .select('id, operation_date, operation_type, hours, trip_count, cubic_capacity_used, fuel_liters, advance_amount, supplier_id, suppliers ( name )')
            .eq('is_active', true)
            .gte('operation_date', from).lte('operation_date', to)
          q = scopeOperationsQuery(q, currentUser)
          return q.order('id', { ascending: true })
        })
        let supRows = []
        if (!isFuel) {
          supRows = await fetchAll(() => {
            let q = supabase.from('supplies').select('id, total_meters').eq('is_active', true).gte('supply_date', from).lte('supply_date', to)
            q = scopeSuppliesQuery(q, currentUser)
            return q.order('id', { ascending: true })
          })
        }
        if (cancelled) return
        setOps(opsRows || [])
        setSupplies({ count: supRows.length, meters: supRows.reduce((s, r) => s + Number(r.total_meters || 0), 0) })
      } catch (err) {
        console.error('Dashboard error:', err)
        if (!cancelled) setError('تعذّر تحميل بيانات الفترة. حدّث الصفحة وحاول تاني، الأرقام غير متاحة حاليًا.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [from, to, currentUser, isFuel])

  const num = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })
  const hours = ops.reduce((s, o) => s + Number(o.hours || 0), 0)
  const liters = ops.reduce((s, o) => s + Number(o.fuel_liters || 0), 0)
  // عربيات المياه (بالمتر): النقلات وإجمالي الأمتار (= النقلات × تكعيب النقلة)
  const trips = ops.reduce((s, o) => s + Number(o.trip_count || 0), 0)
  const meters = ops.reduce((s, o) => s + Number(o.trip_count || 0) * Number(o.cubic_capacity_used || 0), 0)
  const hasMeterOps = trips > 0
  // مستخدم تشغيل صفحته الوحيدة «تسجيل مياه» = مستخدم مياه: بيشوف نقلات وأمتار بس
  const waterOnly =
    currentUser.role === 'operations' &&
    Array.isArray(currentUser.allowed_pages) &&
    currentUser.allowed_pages.includes('waterForm') &&
    !currentUser.allowed_pages.includes('form')
  const showHours = !isFuel && !waterOnly && (hours > 0 || !hasMeterOps)
  const showWater = !isFuel && (waterOnly || hasMeterOps)

  // تجميع حسب المورد
  const grouped = {}
  ops.forEach((o) => {
    if (!o.supplier_id) return
    if (!grouped[o.supplier_id]) grouped[o.supplier_id] = { name: o.suppliers?.name || '—', hours: 0, fuel: 0, pay: 0 }
    grouped[o.supplier_id].hours += Number(o.hours || 0)
    grouped[o.supplier_id].trips = (grouped[o.supplier_id].trips || 0) + Number(o.trip_count || 0)
    grouped[o.supplier_id].meters = (grouped[o.supplier_id].meters || 0) + Number(o.trip_count || 0) * Number(o.cubic_capacity_used || 0)
    grouped[o.supplier_id].fuel += Number(o.fuel_liters || 0)
    grouped[o.supplier_id].pay += Number(o.advance_amount || 0) // للترتيب بس، مش بيتعرض
  })
  const bySupplier = Object.values(grouped).sort((a, b) => b.hours + b.fuel + b.pay - (a.hours + a.fuel + a.pay))
  const isToday = from === localDate() && to === from

  const dayNames = ['أحد', 'اثنين', 'تلات', 'أربع', 'خميس', 'جمعة', 'سبت']
  // حركة التسجيل يوم بيوم (للأسبوع بس): عدد العمليات لكل يوم من تاريخ الشغل
  const supplierFigure = (s) => [
    showHours ? `${num(s.hours)} ساعة` : null,
    showWater ? `${num(s.trips)} نقلة · ${num(s.meters)} م³` : null,
  ].filter(Boolean).join(' · ')
  const dayBars = []
  if (preset !== 'day') {
    const counts = {}
    ops.forEach((o) => { if (o.operation_date) counts[o.operation_date] = (counts[o.operation_date] || 0) + 1 })
    const d = new Date(`${from}T12:00:00`)
    const end = new Date(`${to}T12:00:00`)
    while (d <= end && dayBars.length < 31) {
      const iso = localDate(d)
      dayBars.push({ iso, name: dayNames[d.getDay()], n: counts[iso] || 0 })
      d.setDate(d.getDate() + 1)
    }
  }
  const maxBar = Math.max(1, ...dayBars.map((x) => x.n))
  const maxFuel = Math.max(1, ...bySupplier.map((x) => x.fuel))
  const go = (key) => (typeof onNavigate === 'function' ? onNavigate(key) : undefined)
  const first = (currentUser?.full_name || '').trim().split(/\s+/)[0]

  const ico = {
    list: <path d="M4 6h16M4 12h16M4 18h10" />,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    truck: <><rect x="3" y="9" width="12" height="7" rx="1.5" /><path d="M15 12h4l2 2v2h-6" /></>,
    box: <><path d="M3 7l9-4 9 4v10l-9 4-9-4z" /><path d="M12 11v10M3 7l9 4 9-4" /></>,
    drop: <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />,
    plus: <><circle cx="12" cy="12" r="9" /><path d="M12 7v10M7 12h10" /></>,
  }
  const Ico = ({ name }) => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ico[name]}</svg>

  const cards = isFuel
    ? [
        { t: 'إجمالي السولار', v: num(liters), u: 'لتر', s: 'اللي سجلته في الفترة دي', i: 'drop', c: 'o' },
        { t: 'عدد العمليات', v: ops.length, u: 'عملية', s: 'اللي سجلتها في الفترة دي', i: 'list', c: 'b' },
        { t: 'عدد الموردين', v: bySupplier.length, u: 'مورد', s: 'اللي ليهم عمليات في الفترة', i: 'truck', c: 'g' },
      ]
    : [
        { t: 'عدد العمليات', v: ops.length, u: 'عملية', s: 'اللي سجلتها في الفترة دي', i: 'list', c: 'b' },
        ...(showHours ? [{ t: 'ساعات التشغيل', v: num(hours), u: 'ساعة', s: 'من عمليات التشغيل', i: 'clock', c: 'a' }] : []),
        ...(showWater ? [{ t: 'عدد النقلات', v: num(trips), u: 'نقلة', s: `${num(meters)} م³ إجمالي الأمتار`, i: 'truck', c: 'c' }] : []),
        { t: 'التوريدات', v: num(supplies.meters), u: 'م³', s: `${supplies.count} توريد`, i: 'box', c: 'g' },
      ]
  // أزرار الرأس: بتودّي على صفحات المستخدم نفسها بس (نفس منطق القايمة: allowed_pages ثم أدوار الصفحة)
  const hasList = Array.isArray(currentUser.allowed_pages) && currentUser.allowed_pages.length > 0
  const canGo = (key) => typeof onNavigate === 'function' && (hasList ? currentUser.allowed_pages.includes(key) : !(isFuel && (key === 'waterForm' || key === 'supplyForm')))
  const formKey = ['form', 'waterForm'].find(canGo)
  const visibleShortcuts = [
    formKey ? [formKey, formKey === 'waterForm' ? 'تسجيل مياه' : 'تسجيل عملية', formKey === 'waterForm' ? 'drop' : 'plus'] : null,
    canGo('list') ? ['list', 'سجل العمليات', 'list'] : null,
  ].filter(Boolean)

  return (
    <div className="rd-root">
      <OwnDataNotice currentUser={currentUser} />
      <div className="rd-head">
        <div>
          <div className="rd-eyebrow">{isToday && <span className="live-dot" aria-hidden="true" />}الفاتح للمقاولات / مركز المتابعة · {isFuel ? 'مسؤول السولار' : 'مسؤول التشغيل'}</div>
          <h2>{first ? `أهلاً بيك يا ${first}` : 'أهلاً بيك'} — {isFuel ? (preset === 'day' ? 'سولار اليوم' : 'سولار الأسبوع ده') : (preset === 'day' ? 'شغلك النهارده' : 'شغلك الأسبوع ده')}</h2>
          <p>{preset === 'day' ? 'يوم محدد' : 'أسبوع التسجيل والمراجعة'} · {fmtDate(from)}{to !== from && ` ← ${fmtDate(to)}`}</p>
        </div>
        {visibleShortcuts.length > 0 && (
          <div className="rd-acts">
            {visibleShortcuts.map(([key, label, ic], i) => (
              <button type="button" key={key} className={i === 0 ? 'rd-btn rd-btn-p' : 'rd-btn'} onClick={() => go(key)}><Ico name={ic} />{label}</button>
            ))}
          </div>
        )}
      </div>

      <div className="rd-tools">
        <div className="rd-seg" role="group" aria-label="الفترة">
          <button type="button" aria-pressed={preset === 'lastWeek'} onClick={() => setPreset('lastWeek')}>الأسبوع اللي فات</button>
          <button type="button" aria-pressed={preset === 'day' && isToday} onClick={() => { setDay(localDate()); setPreset('day') }}>النهارده</button>
        </div>
        <label className="rd-day">
          <span>يوم محدد</span>
          <DateField value={day} max={localDate()} onChange={(v) => { if (v) { setDay(v); setPreset('day') } }} />
        </label>
      </div>

      {error ? <div role="alert" className="erp-error">{error}</div> : loading ? (
        <div className="rd-loading" role="status">جارٍ التحميل...</div>
      ) : (
        <>
          <div className="rd-cards" style={{ gridTemplateColumns: `repeat(${cards.length}, minmax(0, 1fr))` }}>
            {cards.map((c) => (
              <div key={c.t} className={`rd-card rd-c-${c.c}`}>
                <div className="rd-card-top"><span>{c.t}</span><span className="rd-ico"><Ico name={c.i} /></span></div>
                <div className="rd-val">{c.v}<small>{c.u}</small></div>
                <div className="rd-sub">{c.s}</div>
              </div>
            ))}
          </div>

          {bySupplier.length > 0 ? (
            !isFuel ? (
              <>
                <div className="rd-grid rd-grid-ops">
                  {dayBars.length > 0 && (
                    <section className="rd-panel">
                      <h3>حركة تسجيلك يوم بيوم</h3>
                      <p className="rd-psub">عدد العمليات اللي سجلتها كل يوم (حسب تاريخ الشغل)</p>
                      <div className="rd-bars" role="img" aria-label={`عدد العمليات يوم بيوم، الإجمالي ${ops.length}`}>
                        {dayBars.map((d) => (
                          <div className="rd-bar" key={d.iso}><b>{d.n || ''}</b><i style={{ height: `${Math.max(4, (d.n / maxBar) * 100)}px` }} /><span>{d.name}</span></div>
                        ))}
                      </div>
                    </section>
                  )}
                  <section className="rd-panel">
                    <h3>أعلى 5 موردين</h3>
                    <p className="rd-psub">{showHours && !showWater ? 'حسب ساعات التشغيل' : 'حسب حجم الشغل في الفترة'}</p>
                    <div className="rd-plain">
                      {bySupplier.slice(0, 5).map((s, i) => (
                        <div className="rd-prow" key={i}><span>{s.name}</span><b>{supplierFigure(s)}</b></div>
                      ))}
                    </div>
                  </section>
                </div>
                <section className="rd-panel rd-all-panel">
                  <h3>{preset === 'day' ? 'شغل اليوم حسب المورد' : 'الشغل حسب المورد'}</h3>
                  <p className="rd-psub">كل الموردين اللي ليهم عمليات في الفترة ({num(bySupplier.length)})</p>
                  <div className="rd-plain rd-plain-cols">
                    {bySupplier.map((s, i) => (
                      <div className="rd-prow" key={i}><span>{s.name}</span><b>{supplierFigure(s)}</b></div>
                    ))}
                  </div>
                </section>
              </>
            ) : (
            <div className="rd-grid">
              {isFuel ? (
                <section className="rd-panel">
                  <h3>السولار حسب المورد</h3>
                  <p className="rd-psub">لتر لكل مورد في الفترة</p>
                  <div className="rd-hbars">
                    {bySupplier.map((s, i) => (
                      <div key={i}>
                        <div className="rd-hl"><span>{s.name}</span><b>{num(s.fuel)} لتر</b></div>
                        <div className="rd-track"><i style={{ width: `${Math.max(3, (s.fuel / maxFuel) * 100)}%` }} /></div>
                      </div>
                    ))}
                  </div>
                </section>
              ) : dayBars.length > 0 ? (
                <section className="rd-panel">
                  <h3>حركة تسجيلك يوم بيوم</h3>
                  <p className="rd-psub">عدد العمليات اللي سجلتها كل يوم (حسب تاريخ الشغل)</p>
                  <div className="rd-bars" role="img" aria-label={`عدد العمليات يوم بيوم، الإجمالي ${ops.length}`}>
                    {dayBars.map((d) => (
                      <div className="rd-bar" key={d.iso}><b>{d.n || ''}</b><i style={{ height: `${Math.max(4, (d.n / maxBar) * 100)}px` }} /><span>{d.name}</span></div>
                    ))}
                  </div>
                </section>
              ) : null}

              <section className="rd-panel rd-table-panel">
                <h3>{preset === 'day' ? 'شغل اليوم حسب المورد' : 'الشغل حسب المورد'}</h3>
                <p className="rd-psub">الموردين اللي ليهم عمليات في الفترة</p>
                <div className="rd-tw">
                  <table>
                    <thead>
                      <tr>
                        <th>المورد</th>
                        {showHours && <th>ساعات</th>}
                        {showWater && <th>نقلات</th>}
                        {showWater && <th>أمتار (م³)</th>}
                        {isFuel && <th>سولار (لتر)</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {bySupplier.map((s, i) => (
                        <tr key={i}>
                          <td>{s.name}</td>
                          {showHours && <td>{num(s.hours)}</td>}
                          {showWater && <td>{num(s.trips)}</td>}
                          {showWater && <td>{num(s.meters)}</td>}
                          {isFuel && <td>{num(s.fuel)}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
            )
          ) : (
            <div className="rd-empty">مفيش عمليات متسجّلة {isToday ? 'النهارده لسه' : 'في الفترة دي'}.</div>
          )}
        </>
      )}
    </div>
  )
}
