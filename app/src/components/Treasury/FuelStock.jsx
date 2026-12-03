import LiveEntry from '../Demo/LiveEntry'
import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { useToast } from '../common/Toast'
import { fmtDate } from '../../utils/dates'
import { num } from '../../utils/format'

// مخزون السولار — صفحة للمدير. الرصيد محسوب في القاعدة (fuel_stock_summary):
// افتتاحي + مشتريات ± تسويات − لترات عمليات «سولار» من تاريخ الافتتاحي. تسجيل السولار نفسه ما اتغيّرش.
// «صرف لمعدة» حركة اختيارية جديدة (kind = issue): لترات خرجت من الخزان لمعدة معينة.
// بتظهر بس لو دالة fuel_stock_summary2 موجودة (sql/72)، وبتتخصم من الرصيد مع تنبيه ضد الخصم المزدوج.
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Cairo' })
const kinds = { opening: 'افتتاحي', purchase: 'شراء', adjustment: 'تسوية', issue: 'صرف لمعدة' }
const inputCls = 'w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm text-[var(--text-dark)]'
const btn = 'px-4 py-2 rounded-md bg-[var(--accent)] text-[var(--on-accent)] text-sm font-bold hover:bg-[var(--accent-hover)] disabled:opacity-50'
const btn2 = 'px-3 py-1.5 rounded-md border border-[var(--border)] text-xs font-bold text-[var(--text-dark)] hover:bg-[var(--bg-light)]'

export default function FuelStock() {
  const showToast = useToast()
  const [s, setS] = useState(null)
  const [moves, setMoves] = useState([])
  const [equipment, setEquipment] = useState([])
  const [sites, setSites] = useState([])
  const [hasIssue, setHasIssue] = useState(false)
  const [loading, setLoading] = useState(true)
  const [kind, setKind] = useState('purchase')
  const [f, setF] = useState({ liters: '', price: '', date: today(), note: '', alert: '', equipment_id: '', cost_center: '' })
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))

  const load = useCallback(async () => {
    const v2 = await supabase.rpc('fuel_stock_summary2')
    const a = v2.error ? await supabase.rpc('fuel_stock_summary') : v2
    setHasIssue(!v2.error)
    const [b, eq, st] = await Promise.all([
      supabase.from('fuel_stock_movements').select('id, movement_date, kind, liters, unit_price, note, equipment_id, cost_center').eq('is_active', true).order('movement_date', { ascending: false }).order('id', { ascending: false }).limit(200),
      supabase.from('equipment').select('id, code, name, type').eq('is_active', true).order('id'),
      supabase.from('sites').select('id, name').eq('is_active', true).order('id'),
    ])
    if (a.error) showToast('تعذّر تحميل المخزون: ' + a.error.message, 'error')
    const row = Array.isArray(a.data) ? a.data[0] : a.data
    setS(row || null)
    setMoves(b.data || [])
    setEquipment(eq.data || [])
    setSites(st.data || [])
    setLoading(false)
  }, [showToast])
  useEffect(() => { load() }, [load])

  const hasOpening = !!s?.opening_date
  useEffect(() => { if (!hasOpening) setKind('opening') }, [hasOpening])

  async function add() {
    const liters = Number(f.liters)
    if (!liters || (kind !== 'adjustment' && liters <= 0)) return showToast('اكتب عدد اللترات', 'error')
    if (kind === 'issue' && !f.equipment_id) return showToast('اختار المعدة اللي اتصرف لها السولار', 'error')
    setBusy(true)
    const payload = { movement_date: f.date, kind, liters, unit_price: f.price ? Number(f.price) : null, note: f.note || null }
    if (kind === 'issue') { payload.equipment_id = /^\d+$/.test(String(f.equipment_id)) ? Number(f.equipment_id) : f.equipment_id; payload.cost_center = f.cost_center || null }
    const { error } = await supabase.from('fuel_stock_movements').insert(payload)
    setBusy(false)
    if (error) return showToast('تعذّر الحفظ: ' + error.message, 'error')
    showToast(kind === 'issue' ? 'تم تسجيل صرف السولار' : 'تم التسجيل', 'success')
    setF((p) => ({ ...p, liters: '', price: '', note: '', equipment_id: '', cost_center: '' })); load()
  }

  async function saveAlert() {
    const { error } = await supabase.from('fuel_tank_settings').update({ low_alert_liters: Number(f.alert || 0) }).eq('id', 1)
    if (error) return showToast('تعذّر الحفظ: ' + error.message, 'error')
    showToast('اتحفظ حد التنبيه', 'success'); load()
  }

  async function remove(m) {
    if (!window.confirm('إلغاء الحركة دي؟')) return
    const { error } = await supabase.from('fuel_stock_movements').update({ is_active: false }).eq('id', m.id)
    if (error) return showToast('تعذّر الإلغاء: ' + error.message, 'error')
    load()
  }

  const bal = Number(s?.balance || 0)
  const low = hasOpening && (bal < 0 || (Number(s?.low_alert_liters) > 0 && bal <= Number(s.low_alert_liters)))
  const eqName = (id) => {
    const e = equipment.find((x) => String(x.id) === String(id))
    return e ? (e.name || e.type || '') : (id ? `#${id}` : '—')
  }
  const th = 'px-3 py-2 text-xs text-[var(--muted)] font-semibold text-center border-b border-[var(--border)]'
  const td = 'px-3 py-2 text-center text-sm border-b border-[var(--border)]'
  const Card = ({ l, v, sub }) => (<div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-3.5"><div className="text-xs text-[var(--muted)] mb-1">{l}</div><div className="text-2xl font-extrabold text-[var(--text-dark)]">{v}</div>{sub && <div className="text-xs text-[var(--muted)] mt-1">{sub}</div>}</div>)

  if (loading) return <p className="text-center text-[var(--muted)] py-10">جارٍ التحميل...</p>
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-extrabold text-[var(--text-dark)]">مخزون السولار</h2>
        <p className="text-sm text-[var(--muted)]">السولار اللي بتسجله على المعدات بيتخصم من رصيد خزان الشركة تلقائيًا، وشراء السولار بيزوّد الرصيد. تسجيل السولار نفسه زي ما هو.</p>
      </div>

      {!hasOpening ? (
        <div className="bg-[var(--surface)] border border-[var(--border)] border-r-4 border-r-[var(--accent)] rounded-xl p-4 text-sm text-[var(--text-dark)]">
          لسه ما اتسجلش رصيد افتتاحي للخزان. سجّله مرة واحدة (اللترات الموجودة فعلًا في تاريخ معين). السولار المسجل من التاريخ ده وبعده هو اللي بيتخصم، وقبله مش بيتحسب.
        </div>
      ) : (
        <>
          {low && <div className="bg-red-50 border border-red-300 text-red-700 rounded-xl p-3 text-sm font-bold">{bal < 0 ? 'الرصيد سالب: السولار المسجل أكبر من الرصيد. راجع المشتريات أو الافتتاحي.' : `رصيد السولار وصل ${num(bal)} لتر، وده تحت أو عند حد التنبيه (${num(s.low_alert_liters)}).`}</div>}
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            <Card l="الافتتاحي" v={num(s.opening_liters)} sub={`من ${fmtDate(s.opening_date)}`} />
            <Card l="مشتريات" v={num(s.purchased)} />
            <Card l="تسويات" v={num(s.adjustments)} />
            <Card l="اتصرف على المعدات" v={num(s.consumed)} sub="لتر، من عمليات السولار" />
            {hasIssue && <Card l="صرف من الخزان" v={num(s.issued)} sub="لتر، حركات «صرف لمعدة»" />}
            <Card l="الرصيد الحالي (لتر)" v={num(bal)} />
          </div>
        </>
      )}

      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 space-y-3 print:hidden">
        <div className="flex gap-2 flex-wrap">
          {Object.entries(kinds)
            .filter(([k]) => (k === 'issue' ? hasIssue && hasOpening : hasOpening ? k !== 'opening' : k === 'opening'))
            .map(([k, l]) => (
              <button key={k} type="button" onClick={() => setKind(k)} className={`${btn2} ${kind === k ? 'bg-[var(--bg-light)]' : ''}`}>
                {hasOpening ? (k === 'purchase' ? '+ شراء سولار' : k === 'adjustment' ? '± تسوية' : '− صرف لمعدة') : 'رصيد افتتاحي'}
              </button>
            ))}
        </div>
        <div className={`grid grid-cols-1 ${kind === 'issue' ? 'md:grid-cols-7' : 'md:grid-cols-5'} gap-3 items-end`}>
          <div><label className="block text-xs font-semibold mb-1">{kind === 'adjustment' ? 'لترات (سالب للنقص)' : 'لترات'}</label><input type="number" className={inputCls} value={f.liters} onChange={(e) => set('liters', e.target.value)} /></div>
          <div><label className="block text-xs font-semibold mb-1">التاريخ</label><input type="date" className={inputCls} value={f.date} onChange={(e) => set('date', e.target.value)} /></div>
          {kind === 'purchase' && <div><label className="block text-xs font-semibold mb-1">سعر اللتر (اختياري)</label><input type="number" className={inputCls} value={f.price} onChange={(e) => set('price', e.target.value)} /></div>}
          {kind === 'issue' && (
            <>
              <div><label className="block text-xs font-semibold mb-1">المعدة</label>
                <select className={inputCls} value={f.equipment_id} onChange={(e) => set('equipment_id', e.target.value)}>
                  <option value="">اختار المعدة</option>
                  {equipment.map((e) => <option key={e.id} value={e.id}>{e.code ? e.code + ' — ' : ''}{e.name || e.type}</option>)}
                </select>
              </div>
              <div><label className="block text-xs font-semibold mb-1">مركز التكلفة</label>
                <input className={inputCls} list="cc-sites" value={f.cost_center} onChange={(e) => set('cost_center', e.target.value)} placeholder="الموقع أو المشروع" />
                <datalist id="cc-sites">{sites.map((x) => <option key={x.id} value={x.name} />)}</datalist>
              </div>
            </>
          )}
          <div><label className="block text-xs font-semibold mb-1">بيان (اختياري)</label><input className={inputCls} value={f.note} onChange={(e) => set('note', e.target.value)} /></div>
          <LiveEntry kind="fuel" user={{ role: 'manager' }} draft={{ kind, movement_date: f.date, liters: Number(f.liters) || 0, unit_price: f.price ? Number(f.price) : null, equipment_id: f.equipment_id, cost_center: f.cost_center }} />
          <button type="button" className={btn} disabled={busy} onClick={add}>حفظ</button>
        </div>
        {kind === 'issue' && (
          <p className="text-xs text-[var(--muted)]">لو بتسجل سولار المعدة من شاشة العمليات (نوع العملية «سولار»)، ما تسجلهوش هنا كمان — التسجيل في المكانين بيخصم اللترات مرتين من الرصيد.</p>
        )}
        {hasOpening && (
          <div className="flex items-end gap-3 pt-2 border-t border-[var(--border)]">
            <div><label className="block text-xs font-semibold mb-1">حد التنبيه (لتر)، صفر = من غير تنبيه</label><input type="number" className={inputCls} value={f.alert} placeholder={String(s.low_alert_liters ?? 0)} onChange={(e) => set('alert', e.target.value)} /></div>
            <button type="button" className={btn2} onClick={saveAlert}>حفظ الحد</button>
          </div>
        )}
      </div>

      {moves.length > 0 && (
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl overflow-x-auto">
          <table className="w-full">
            <thead><tr><th className={th}>التاريخ</th><th className={th}>النوع</th><th className={th}>لترات</th>{hasIssue && <th className={th}>المعدة</th>}{hasIssue && <th className={th}>مركز التكلفة</th>}<th className={th}>سعر اللتر</th><th className={`${th} text-right`}>بيان</th><th className={th}></th></tr></thead>
            <tbody>{moves.map((m) => (
              <tr key={m.id}>
                <td className={td}>{fmtDate(m.movement_date)}</td>
                <td className={td}>{kinds[m.kind] || m.kind}</td>
                <td className={`${td} ${m.kind === 'issue' ? 'text-red-600 font-bold' : ''}`}>{num(m.liters)}</td>
                {hasIssue && <td className={td}>{m.kind === 'issue' ? eqName(m.equipment_id) : '—'}</td>}
                {hasIssue && <td className={td}>{m.cost_center || '—'}</td>}
                <td className={td}>{m.unit_price ?? '—'}</td>
                <td className={`${td} text-right text-[var(--muted)]`}>{m.note || ''}</td>
                <td className={td}><button type="button" className={btn2} onClick={() => remove(m)}>إلغاء</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  )
}
