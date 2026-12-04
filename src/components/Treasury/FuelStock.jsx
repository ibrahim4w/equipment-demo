import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { useToast } from '../common/Toast'
import { fmtDate } from '../../utils/dates'
import { num } from '../../utils/format'
import DateField from '../common/DateField'

// مخزون السولار — صفحة للمدير. الرصيد محسوب في القاعدة (fuel_stock_summary):
// افتتاحي + مشتريات ± تسويات − لترات عمليات «سولار» من تاريخ الافتتاحي. تسجيل السولار نفسه ما اتغيّرش.
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Cairo' })
const kinds = { opening: 'افتتاحي', purchase: 'شراء', adjustment: 'تسوية' }
const inputCls = 'w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm text-[var(--text-dark)]'
const btn = 'px-4 py-2 rounded-md bg-[var(--accent)] text-[var(--on-accent)] text-sm font-bold hover:bg-[var(--accent-hover)] disabled:opacity-50'
const btn2 = 'px-3 py-1.5 rounded-md border border-[var(--border)] text-xs font-bold text-[var(--text-dark)] hover:bg-[var(--bg-light)]'

export default function FuelStock() {
  const showToast = useToast()
  const [s, setS] = useState(null)
  const [moves, setMoves] = useState([])
  const [loading, setLoading] = useState(true)
  const [kind, setKind] = useState('purchase')
  const [f, setF] = useState({ liters: '', price: '', date: today(), note: '', alert: '' })
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      supabase.rpc('fuel_stock_summary'),
      supabase.from('fuel_stock_movements').select('id, movement_date, kind, liters, unit_price, note').eq('is_active', true).order('movement_date', { ascending: false }).order('id', { ascending: false }).limit(200),
    ])
    if (a.error) showToast('تعذّر تحميل المخزون: ' + a.error.message, 'error')
    const row = Array.isArray(a.data) ? a.data[0] : a.data
    setS(row || null)
    setMoves(b.data || [])
    setLoading(false)
  }, [showToast])
  useEffect(() => { load() }, [load])

  const hasOpening = !!s?.opening_date
  useEffect(() => { if (!hasOpening) setKind('opening') }, [hasOpening])

  async function add() {
    const liters = Number(f.liters)
    if (!liters || (kind !== 'adjustment' && liters <= 0)) return showToast('اكتب عدد اللترات', 'error')
    setBusy(true)
    const { error } = await supabase.from('fuel_stock_movements').insert({ movement_date: f.date, kind, liters, unit_price: f.price ? Number(f.price) : null, note: f.note || null })
    setBusy(false)
    if (error) return showToast('تعذّر الحفظ: ' + error.message, 'error')
    showToast('تم التسجيل', 'success')
    setF((p) => ({ ...p, liters: '', price: '', note: '' })); load()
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
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <Card l="الافتتاحي" v={num(s.opening_liters)} sub={`من ${fmtDate(s.opening_date)}`} />
            <Card l="مشتريات" v={num(s.purchased)} />
            <Card l="تسويات" v={num(s.adjustments)} />
            <Card l="اتصرف على المعدات" v={num(s.consumed)} sub="لتر، من عمليات السولار" />
            <Card l="الرصيد الحالي (لتر)" v={num(bal)} />
          </div>
        </>
      )}

      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 space-y-3 print:hidden">
        <div className="flex gap-2 flex-wrap">
          {Object.entries(kinds).filter(([k]) => (hasOpening ? k !== 'opening' : k === 'opening')).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setKind(k)} className={`${btn2} ${kind === k ? 'bg-[var(--bg-light)]' : ''}`}>{hasOpening ? (k === 'purchase' ? '+ شراء سولار' : '± تسوية') : 'رصيد افتتاحي'}</button>
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
          <div><label className="block text-xs font-semibold mb-1">{kind === 'adjustment' ? 'لترات (سالب للنقص)' : 'لترات'}</label><input type="number" className={inputCls} value={f.liters} onChange={(e) => set('liters', e.target.value)} /></div>
          <div><label className="block text-xs font-semibold mb-1">التاريخ</label><DateField value={f.date} onChange={(v) => set('date', v)} className="w-full" /></div>
          {kind === 'purchase' && <div><label className="block text-xs font-semibold mb-1">سعر اللتر (اختياري)</label><input type="number" className={inputCls} value={f.price} onChange={(e) => set('price', e.target.value)} /></div>}
          <div><label className="block text-xs font-semibold mb-1">بيان (اختياري)</label><input className={inputCls} value={f.note} onChange={(e) => set('note', e.target.value)} /></div>
          <button type="button" className={btn} disabled={busy} onClick={add}>حفظ</button>
        </div>
        {hasOpening && (
          <div className="flex items-end gap-3 pt-2 border-t border-[var(--border)]">
            <div><label className="block text-xs font-semibold mb-1">حد التنبيه (لتر)، صفر = من غير تنبيه</label><input type="number" className={inputCls} value={f.alert} placeholder={String(s.low_alert_liters ?? 0)} onChange={(e) => set('alert', e.target.value)} /></div>
            <button type="button" className={btn2} onClick={saveAlert}>حفظ الحد</button>
          </div>
        )}
      </div>

      {moves.length > 0 && (
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl overflow-x-auto">
          <table className="w-full"><thead><tr><th className={th}>التاريخ</th><th className={th}>النوع</th><th className={th}>لترات</th><th className={th}>سعر اللتر</th><th className={`${th} text-right`}>بيان</th><th className={th}></th></tr></thead>
            <tbody>{moves.map((m) => (<tr key={m.id}><td className={td}>{fmtDate(m.movement_date)}</td><td className={td}>{kinds[m.kind]}</td><td className={td}>{num(m.liters)}</td><td className={td}>{m.unit_price ?? '—'}</td><td className={`${td} text-right text-[var(--muted)]`}>{m.note || ''}</td><td className={td}><button type="button" className={btn2} onClick={() => remove(m)}>إلغاء</button></td></tr>))}</tbody></table>
        </div>
      )}
    </div>
  )
}
