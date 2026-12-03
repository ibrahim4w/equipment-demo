import MasahaIcon from '../Shell/MasahaIcon'
import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { fetchAll } from '../../utils/fetchAll'
import { runBackup, downloadBackupFile } from '../../utils/balances'
import { fmtDate, fmtDateTime } from '../../utils/dates'
import { DASHBOARD_PRESETS, dashboardRange, summarize, changeLabel, dailySeries, lastDays, changePct } from './dashboardMetrics'
import { Spark, LineArea, Donut, useCountUp } from './DashCharts'
import TodayDashboard from './TodayDashboard'
import './dashboard.css'

const num = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })
const money = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const labels = DASHBOARD_PRESETS

// ألوان الخط الصغير جوه كل كارت (متغيّرات اللوحة، بتتغيّر مع الدارك مود)
const SPARK_COLORS = { net: 'var(--d7-green)', hours: 'var(--d7-blue)', fuel: 'var(--d7-amber)', payments: 'var(--d7-indigo)' }
// ألوان دونات أنواع العمليات
const TYPE_COLORS = { 'تشغيل': 'var(--d7-blue)', 'سولار': 'var(--d7-amber)', 'سلفة': 'var(--d7-green)' }

export default function Dashboard(props) {
  const manager = props.currentUser.role === 'manager'
  if (!manager) return <TodayDashboard {...props} />
  return <div className="erp-home"><ManagementDashboard {...props} /></div>
}

// كارت مؤشر واحد: أيقونة + اسم، رقم بعدّاد، خط صغير، ونسبة التغيّر.
function KpiCard({ metric, value, previous, spark, index, canOpen, onOpen }) {
  const shown = useCountUp(value)
  const pct = changePct(value, previous)
  const down = pct != null && pct < 0
  const pill = pct == null ? (Number(value || 0) ? 'نشاط جديد' : 'لا تغيير') : `${pct > 0 ? '+' : ''}${pct.toLocaleString('en-US', { maximumFractionDigits: 1 })}%`
  return <article className="dash-kpi d7-fade" style={{ animationDelay: `${0.1 + index * 0.1}s` }}>
    <Spark values={spark} color={SPARK_COLORS[metric.key]} />
    <div className="dash-kpi-top"><span className="d7-kpi-ic" aria-hidden="true"><MasahaIcon name={metric.icon} /></span><span>{metric.title}</span></div>
    <div className="dash-value"><strong dir="ltr">{metric.unit === 'ج.م' ? money(shown) : num(shown)}</strong><span>{metric.unit}</span></div>
    <div className="dash-kpi-bottom">
      {canOpen ? <button type="button" onClick={onOpen} aria-label={`تفاصيل ${metric.title}`}>التفاصيل ←</button> : <span />}
      <span className={`d7-trend ${pct == null ? 'n' : down ? 'd' : 'u'}`} title={changeLabel(value, previous)} aria-label={changeLabel(value, previous)}>{pct != null && <i aria-hidden="true">{down ? '▼' : '▲'}</i>}{pill}</span>
    </div>
  </article>
}

function ManagementDashboard({ currentUser, onNavigate }) {
  const [preset, setPreset] = useState('lastWeek')
  const [refresh, setRefresh] = useState(0)
  const [backupBusy, setBackupBusy] = useState(false)
  async function handleBackup() {
    setBackupBusy(true)
    try { downloadBackupFile(await runBackup()) } catch (e) { alert('فشل عمل النسخة الاحتياطية: ' + e.message) } finally { setBackupBusy(false) }
  }
  const [state, setState] = useState({ loading: true })
  const range = dashboardRange(preset)
  // رسم الحركة المالية بيغطي آخر 30 يوم مهما كانت الفترة المختارة، فبنوسّع القراءة لأقدم تاريخ فيهم.
  const chartRange = lastDays(30)
  const fetchFrom = chartRange.from < range.previousFrom ? chartRange.from : range.previousFrom
  const fetchTo = chartRange.to > range.to ? chartRange.to : range.to
  const allowed = key => !Array.isArray(currentUser.allowed_pages) || !currentUser.allowed_pages.length || currentUser.allowed_pages.includes(key)
  const firstName = String(currentUser.full_name || '').trim().split(/\s+/)[0]

  useEffect(() => {
    let cancelled = false
    // A fresh request must hide the previous period while loading.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState({ loading: true })
    ;(async () => {
      try {
        // Bounded dates and narrow columns. Read-only, no new RPC, schema or SQL required.
        const [operations, supplies] = await Promise.all([
          fetchAll(() => supabase.from('operations')
            .select('id, operation_date, operation_type, hours, trip_count, cubic_capacity_used, fuel_liters, advance_amount, supplier_id, client_id, hourly_rate_used, meter_price_used, net_amount, equipment(type,code), suppliers(name)')
            .eq('is_active', true).gte('operation_date', fetchFrom).lte('operation_date', fetchTo).order('id')),
          fetchAll(() => supabase.from('supplies').select('id, supply_date, total_meters')
            .eq('is_active', true).gte('supply_date', range.previousFrom).lte('supply_date', range.to).order('id')),
        ])
        const inPeriod = o => o.operation_date >= range.from && o.operation_date <= range.to
        // سلاسل يومية للعرض بس (خط المؤشرات + الحركة المالية) — نفس الصفوف المقروءة، بدون أي استعلام جديد.
        const sparks = {
          net: dailySeries(operations, range.from, range.to, 'net_amount'),
          hours: dailySeries(operations, range.from, range.to, 'hours'),
          fuel: dailySeries(operations, range.from, range.to, 'fuel_liters'),
          payments: dailySeries(operations, range.from, range.to, 'advance_amount'),
        }
        if (!cancelled) setState({ loading: false, current: summarize(operations, supplies, range.from, range.to), previous: summarize(operations, supplies, range.previousFrom, range.previousTo), recent: operations.filter(inPeriod).sort((a,b)=>b.operation_date.localeCompare(a.operation_date)||b.id-a.id).slice(0,4), attentionOps: { noPrice: operations.filter(o => inPeriod(o) && o.operation_type === 'تشغيل' && o.hourly_rate_used == null && o.meter_price_used == null).length, noClient: operations.filter(o => inPeriod(o) && o.operation_type === 'تشغيل' && o.client_id == null).length }, sparks, finance: dailySeries(operations, chartRange.from, chartRange.to, 'net_amount'), updated: new Date().toISOString() })
      } catch (error) {
        if (!cancelled) setState({ loading: false, error: error.message || 'تعذّر تحميل البيانات' })
      }
    })()
    return () => { cancelled = true }
  }, [range.from, range.to, range.previousFrom, range.previousTo, fetchFrom, fetchTo, chartRange.from, chartRange.to, refresh, currentUser.id])

  const current = state.current
  // «محتاج انتباهك»: مؤشرات من بيانات النظام الفعلية — فرق الاعتمادات، دفعات بعد الاعتماد، نواقص المخزون
  const [attention, setAttention] = useState(null)
  const [events, setEvents] = useState([]) // [] فارغة = مفيش أحداث فعلًا، {error:true} = التحميل فشل
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [driftRes, reviewsRes] = await Promise.all([
          supabase.rpc('supplier_review_drift'),
          supabase.from('supplier_balance_reviews').select('supplier_id, as_of_date, created_at').order('as_of_date', { ascending: false }),
        ])
        if (cancelled) return
        if (driftRes.error || reviewsRes.error) { setAttention({ error: true }); return }
        const driftCount = (driftRes.data || []).filter((r) => Number(r.drift) !== 0).length
        const lastReview = new Map()
        ;(reviewsRes.data || []).forEach((r) => { if (!lastReview.has(r.supplier_id)) lastReview.set(r.supplier_id, r) })
        let latePayments = 0
        if (lastReview.size > 0) {
          const { data: pays, error: paysError } = await supabase.from('operations').select('id, supplier_id, operation_date').eq('is_active', true).eq('operation_type', 'سلفة').in('supplier_id', [...lastReview.keys()])
          if (paysError) { if (!cancelled) setAttention({ error: true }); return }
          if (!cancelled && pays) {
            const sids = new Set()
            pays.forEach((p) => { const rev = lastReview.get(p.supplier_id); if (rev && p.operation_date > rev.as_of_date) sids.add(p.supplier_id) })
            latePayments = sids.size
          }
        }
        if (!cancelled) setAttention({ drift: driftCount, latePayments })
      } catch { if (!cancelled) setAttention({ error: true }) }
    })()
    return () => { cancelled = true }
  }, [refresh])
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [auditRes, revRes] = await Promise.all([
          supabase.from('operations_audit').select('id, operation_id, action, changed_at, old_data, new_data').order('changed_at', { ascending: false }).limit(4),
          supabase.from('supplier_balance_reviews').select('supplier_id, as_of_date, created_at').order('created_at', { ascending: false }).limit(2),
        ])
        if (cancelled) return
        if (auditRes.error || revRes.error) { setEvents({ error: true }); return }
        const items = []
        ;(auditRes.data || []).forEach((a) => {
          const kind = a.action === 'insert' ? 'insert' : a.action === 'update' ? 'update' : 'delete'
          items.push({ ts: a.changed_at, kind, text: a.action === 'insert' ? `عملية جديدة #${a.operation_id}` : a.action === 'update' ? `تعديل عملية #${a.operation_id}` : `حذف عملية #${a.operation_id}` })
        })
        ;(revRes.data || []).forEach((r) => items.push({ ts: r.created_at, kind: 'review', text: `اعتماد رصيد مورد لحد ${fmtDate(r.as_of_date)}` }))
        items.sort((a, b) => String(b.ts).localeCompare(String(a.ts)))
        setEvents(items.slice(0, 5))
      } catch { if (!cancelled) setEvents({ error: true }) }
    })()
    return () => { cancelled = true }
  }, [refresh])
  const metrics = [
    { key: 'net', title: 'صافي العمليات', unit: 'ج.م', icon: 'chart', page: 'list' },
    { key: 'hours', title: 'ساعات التشغيل', unit: 'ساعة', icon: 'clock', page: 'workReport' },
    { key: 'fuel', title: 'استهلاك السولار', unit: 'لتر', icon: 'drop', page: 'list', type: 'سولار' },
    { key: 'payments', title: 'الدفعات المسجلة', unit: 'ج.م', icon: 'wallet', page: 'list', type: 'سلفة' },
  ]
  const workflows = [
    ['statement', '01', 'كشف حساب المورد', 'راجع ساعات التشغيل والسولار مع كل مورد.'],
    ['balanceCheck', '02', 'اعتماد رصيد المورد', 'اعتمد الرصيد بعد المراجعة من شاشة الاعتماد الحالية.'],
    ['supplierBalances', '03', 'متابعة الأرصدة', 'افتح الأرصدة والتقارير المالية التفصيلية.'],
  ]
  const eventIcon = { insert: 'plus', update: 'edit', delete: 'close', review: 'check' }
  const donutItems = (current?.types || []).map(t => ({ key: t.type, label: t.type === 'سلفة' ? 'دفعة' : t.type, value: t.count, color: TYPE_COLORS[t.type] || 'var(--d7-indigo)' }))
  return <section className="erp-dashboard print-area" aria-busy={state.loading}>
    <div className="dash-heading d7-fade">
      <div><span className="dash-eyebrow">شركة النموذج للمقاولات / مركز المتابعة</span><h1>الرئيسية</h1><p className="d7-welcome">أهلاً بيك{firstName ? ` يا ${firstName}` : ''} — {preset === 'lastWeek' ? 'أسبوع التسجيل والمراجعة: السبت للجمعة اللي فاتوا.' : 'التشغيل والتوريدات ومراجعة الموردين، في لوحة واحدة.'}</p></div>
      <div className="dash-heading-actions"><span className="dash-role">لوحة مدير النظام</span><button type="button" className="dash-outline" disabled={backupBusy} onClick={handleBackup}>{backupBusy ? 'جارٍ تجهيز النسخة...' : '💾 نسخة احتياطية'}</button><button type="button" className="dash-outline" onClick={() => window.print()}>🖨 طباعة</button><button type="button" className="dash-outline d7-primary" disabled={state.loading} onClick={() => setRefresh(n => n + 1)}>↻ تحديث البيانات</button></div>
    </div>
    <div className="dash-period d7-fade" style={{ animationDelay: '.06s' }}>
      <div className="dash-segments" aria-label="فترة لوحة الإدارة">{Object.entries(labels).map(([key, label]) => <button type="button" key={key} aria-pressed={preset === key} onClick={() => setPreset(key)}>{label}</button>)}</div>
      <span>{fmtDate(range.from)} <span aria-hidden="true">←</span> {fmtDate(range.to)}</span>
      <small>مقارنة مع {fmtDate(range.previousFrom)} ← {fmtDate(range.previousTo)}، نفس المدة</small>
    </div>
    {state.error ? <div className="erp-error" role="alert"><b>البيانات غير متاحة</b><p>{state.error}</p><button type="button" className="dash-outline" onClick={() => setRefresh(n => n + 1)}>إعادة المحاولة</button></div> : state.loading ? <div className="dash-loading" role="status">جارٍ تحميل بيانات الفترة...</div> : <>
      <div className="dash-kpis">{metrics.map((metric, i) => <KpiCard key={metric.key} metric={metric} index={i} value={current[metric.key]} previous={state.previous[metric.key]} spark={(state.sparks?.[metric.key] || []).map(p => p.value)} canOpen={allowed(metric.page)} onOpen={() => onNavigate(metric.page, { from: range.from, to: range.to, preset: 'custom', source: 'dashboard', type: metric.type || 'all' })} />)}</div>
      <div className="dash-grid d7-rowx">
        <article className="dash-attention d7-fade" style={{ animationDelay: '.5s' }}><h2><MasahaIcon name="alert"/>محتاج انتباهك</h2>
          {(() => {
            const items = []
            if (state.attentionOps?.noPrice > 0 && allowed('list')) items.push({ key: 'np', count: state.attentionOps.noPrice, label: 'عمليات تشغيل بدون سعر محدد في الفترة', btn: 'افتح', act: () => onNavigate('list', { from: range.from, to: range.to, preset: 'custom', type: 'تشغيل', source: 'dashboard' }) })
            if (attention?.drift > 0 && allowed('balanceCheck')) items.push({ key: 'dr', count: attention.drift, label: 'أرصدة موردين معتمدة اتغيّرت بعد الاعتماد', btn: 'راجع', act: () => onNavigate('balanceCheck') })
            if (attention?.latePayments > 0 && allowed('balanceCheck')) items.push({ key: 'lp', count: attention.latePayments, label: 'موردين عليهم دفعات بعد آخر اعتماد', btn: 'راجع', act: () => onNavigate('balanceCheck') })
            if (state.attentionOps?.noClient > 0 && allowed('list')) items.push({ key: 'nc', count: state.attentionOps.noClient, label: 'عمليات تشغيل بدون عميل في الفترة', btn: 'افتح', act: () => onNavigate('list', { from: range.from, to: range.to, preset: 'custom', type: 'تشغيل', source: 'dashboard' }) })
            return <>
              {items.length ? <div className="dash-att-list">{items.map((it) => <div className="dash-att-item" key={it.key}><MasahaIcon name="alert" className="d7-att-warn"/><span className="lbl">{it.label}</span><button type="button" onClick={it.act}><b className="cnt">{it.count}</b> · {it.btn}</button></div>)}</div> : <p className="dash-att-ok"><MasahaIcon name="check"/>مفيش حاجة محتاجة انتباهك في الفترة دي.</p>}
              {attention?.error && <p className="dash-att-note">مؤشرات الاعتماد والدفعات غير متاحة حاليًا بسبب صلاحية قراءة. ده مش معناه إنها صفر، والباقي شغال.</p>}
            </>
          })()}
        </article>
        <article className="dash-events d7-fade" style={{ animationDelay: '.58s' }}><h2>آخر الأحداث</h2>
          {events?.error ? <p className="dash-att-note">الأحداث غير متاحة حاليًا. مش معناه إن مفيش أحداث.</p> : events.length ? <ul className="d7-feed">{events.map((ev, i) => <li key={i}><span className={`d7-ev-ic ${ev.kind}`} aria-hidden="true"><MasahaIcon name={eventIcon[ev.kind] || 'file'}/></span><span className="d7-ev-t">{ev.text}</span><small><bdi>{fmtDateTime(ev.ts)}</bdi></small></li>)}</ul> : <p className="dash-att-ok">مفيش أحداث مسجّلة لسه.</p>}
        </article>
      </div>
      <div className="dash-grid d7-charts">
        <article className="dash-panel d7-fade" style={{ animationDelay: '.66s' }}>
          <div className="dash-panel-head"><div><h2>الحركة المالية<span className="d7-new">جديد</span></h2><p>صافي العمليات يوم بيوم</p></div><span className="d7-tag">آخر 30 يوم</span></div>
          <LineArea points={state.finance || []} />
        </article>
        <article className="dash-panel d7-fade" style={{ animationDelay: '.74s' }}>
          <div className="dash-panel-head"><div><h2>العمليات حسب النوع<span className="d7-new">جديد</span></h2><p>{labels[preset]}</p></div></div>
          <Donut items={donutItems} unit="عملية" />
        </article>
        <article className="dash-panel dash-trend d7-fade" style={{ animationDelay: '.82s' }}>
          <div className="dash-panel-head"><div><h2>حركة الشغل</h2><p>عدد العمليات حسب تاريخ الشغل، مش تاريخ إدخالها</p></div><span className="dash-legend"><i /> العمليات</span></div>
          {current.count ? <div className="dash-chart" role="img" aria-label={`حركة التسجيل، إجمالي ${num(current.count)} عملية. تفاصيل كل يوم في الجدول التالي.`}>
            {current.days.map((d, i) => <div className="dash-bar-column" key={d.date} title={`${fmtDate(d.date)}: ${num(d.count)} عملية`}>
              <span className="dash-bar-value">{current.days.length <= 7 ? num(d.count) : ''}</span>
              <div className="dash-bar-track"><div className="dash-bar" style={{ height: `${d.count / Math.max(1, ...current.days.map(x => x.count)) * 100}%`, animationDelay: `${0.5 + i * 0.09}s` }} /></div>
              <span className="dash-bar-label">{current.days.length <= 7 || i % 5 === 0 || i === current.days.length - 1 ? `${d.date.slice(8)}/${d.date.slice(5, 7)}` : ''}</span>
            </div>)}
          </div> : <div className="dash-empty">لا توجد عمليات في الفترة المختارة.</div>}
          <details className="dash-data"><summary>عرض أرقام الرسم</summary><div className="dash-table-scroll"><table><caption className="sr-only">عدد العمليات اليومي</caption><thead><tr><th scope="col">التاريخ</th><th scope="col">العمليات</th></tr></thead><tbody>{current.days.map(d => <tr key={d.date}><td>{fmtDate(d.date)}</td><td>{num(d.count)}</td></tr>)}</tbody></table></div></details>
        </article>
      </div>
      <div className="dash-grid d7-rowx">
        <article className="dash-panel masaha-shortcuts d7-fade" style={{ animationDelay: '.9s' }}><div className="dash-panel-head"><h2>اختصارات العمل</h2></div>{[['form','plus','تسجيل عملية'],['statement','file','كشف حساب مورد'],['workReport','chart','ملخص الفترة'],['supplierBalances','wallet','أرصدة الموردين']].filter(([key])=>allowed(key)).map(([key,icon,label])=><button type="button" key={key} onClick={()=>onNavigate(key)}><MasahaIcon name={icon}/><span>{label}</span><MasahaIcon name="arrow"/></button>)}</article>
        <article className="dash-panel masaha-recent d7-fade" style={{ animationDelay: '.98s' }}><div className="dash-panel-head"><h2>آخر العمليات</h2>{allowed('list')&&<button type="button" className="dash-link" onClick={()=>onNavigate('list',{from:range.from,to:range.to,source:'dashboard'})}>كل العمليات ←</button>}</div><div className="dash-table-scroll"><table><thead><tr><th>التاريخ</th><th>النوع</th><th>المورد</th><th>المعدة</th><th>الكمية</th><th>الصافي</th></tr></thead><tbody>{(state.recent||[]).map(op=><tr key={op.id}><td>{fmtDate(op.operation_date)}</td><td><span className={`d7-pill ${op.operation_type==='سلفة'?'g':op.operation_type==='سولار'?'a':'b'}`}><i aria-hidden="true"/>{op.operation_type==='سلفة'?'دفعة':op.operation_type}</span></td><td>{op.suppliers?.name||'—'}</td><td>{op.equipment?.type||'—'}</td><td>{op.hours!=null?num(op.hours)+' ساعة':op.trip_count!=null?num(op.trip_count)+' نقلة':op.fuel_liters!=null?num(op.fuel_liters)+' لتر':'—'}</td><td><bdi>{num(op.net_amount)}</bdi></td></tr>)}{!state.recent?.length&&<tr><td colSpan="6">لا توجد عمليات في الفترة المختارة.</td></tr>}</tbody></table></div></article>
      </div>
      <article className="dash-panel masaha-by-supplier d7-fade" style={{ animationDelay: '1.06s' }}><div className="dash-panel-head"><div><h2>الشغل حسب المورد</h2><p>كل الموردين اللي ليهم عمليات في الفترة المختارة</p></div>{allowed('workReport') && <button type="button" className="dash-link" onClick={() => onNavigate('workReport', { from: range.from, to: range.to, preset: 'custom' })}>تقرير الشغل ←</button>}</div>
        <div className="dash-table-scroll"><table><thead><tr><th scope="col">المورد</th><th scope="col">العمليات</th><th scope="col">الساعات</th><th scope="col">السولار / لتر</th><th scope="col">الدفعات</th></tr></thead><tbody>{current.suppliers.map((s) => <tr key={s.id}><td>{s.name}</td><td>{num(s.count)}</td><td>{num(s.hours)}</td><td>{num(s.fuel)}</td><td>{money(s.payments)}</td></tr>)}{!current.suppliers.length && <tr><td colSpan="5">لا توجد عمليات موردين في الفترة.</td></tr>}</tbody></table></div>
      </article>
      <details className="masaha-dashboard-extra"><summary>تفاصيل النشاط والموردين ودورة المراجعة</summary>

      <div className="dash-secondary">
        <div><span className="dash-small-icon" aria-hidden="true">▣</span><div><small>توريدات الفترة</small><b>{num(current.supplies)} <em>م³</em></b><small>{num(current.supplyCount)} توريد</small></div>{allowed('workReport') && <button type="button" onClick={() => onNavigate('workReport', { from: range.from, to: range.to, preset: 'custom' })}>التقرير ←</button>}</div>
        <div><span className="dash-small-icon" aria-hidden="true">◇</span><div><small>تشغيل المياه</small><b>{num(current.water)} <em>م³</em></b><small>{num(current.trips)} نقلة</small></div>{allowed('workReport') && <button type="button" onClick={() => onNavigate('workReport', { from: range.from, to: range.to, preset: 'custom' })}>التقرير ←</button>}</div>
        <div><span className="dash-small-icon" aria-hidden="true">♧</span><div><small>موردون لهم عمليات</small><b>{num(current.suppliers.length)} <em>مورد</em></b><small>خلال الفترة المختارة فقط</small></div></div>
      </div>
      <div className="dash-grid dash-bottom-grid">
        <article className="dash-panel dash-workflow"><div className="dash-panel-head"><div><h2>دورة مراجعة المورد</h2><p>مسار واحد للمراجعة والاعتماد، بدون حالات إضافية</p></div></div>
          {workflows.filter(([key]) => allowed(key)).map(([key, number, title, description]) => <button type="button" key={key} onClick={() => onNavigate(key)}><span>{number}</span><div><b>{title}</b><small>{description}</small></div><i aria-hidden="true">←</i></button>)}
          <p className="dash-workflow-note">الاعتماد وقفل الفترة من الشاشات الحالية فقط. لا يتم أي اعتماد تلقائي من اللوحة.</p>
        </article>
      </div>
      </details>
      <footer className="dash-footer"><span>آخر تحميل: {fmtDateTime(state.updated)}</span><span>الدفعات تخص الفترة وليست رصيدًا مستحقًا. المقارنة لقياس النشاط وليست حكمًا على الأداء.</span></footer>
    </>}
  </section>
}
