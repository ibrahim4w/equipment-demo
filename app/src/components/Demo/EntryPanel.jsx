import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import './demo.css'

const fmt = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export default function EntryPanel({ onOpen }) {
  const [item, setItem] = useState(null)
  const [names, setNames] = useState({})
  useEffect(() => {
    supabase.rpc('acc_chart').then(({ data }) => setNames(Object.fromEntries((data || []).map((a) => [a.code, a.name])))).catch(() => {})
  }, [])
  useEffect(() => {
    let t
    const h = (e) => { setItem(e.detail); clearTimeout(t); t = setTimeout(() => setItem(null), e.detail?.error ? 15000 : 20000) }
    window.addEventListener('demo-entry', h)
    return () => { window.removeEventListener('demo-entry', h); clearTimeout(t) }
  }, [])
  if (!item) return null
  if (item.error) return <div className="de-panel de-err" role="alert"><button className="de-x" onClick={() => setItem(null)} aria-label="إغلاق">×</button><b>تعذّر إنشاء القيد المحاسبي</b><p>{item.error}</p></div>
  const { entry, lines, reversal } = item
  return <div className="de-panel" role="status">
    <button className="de-x" onClick={() => setItem(null)} aria-label="إغلاق">×</button>
    <div className="de-title">{reversal ? 'اتعمل قيد عكسي' : 'اتعمل قيد محاسبي'} <span className="de-no">{entry.entry_no}</span></div>
    <p className="de-desc">{entry.description}</p>
    <table className="de-lines"><thead><tr><th>الحساب</th><th>مدين</th><th>دائن</th></tr></thead><tbody>
      {lines.map((l) => <tr key={l.id}><td><span className="de-code">{l.account_code}</span> {names[l.account_code] || ''}</td><td>{Number(l.debit) ? fmt(l.debit) : ''}</td><td>{Number(l.credit) ? fmt(l.credit) : ''}</td></tr>)}
    </tbody></table>
    <div className="de-actions"><button type="button" onClick={() => { setItem(null); onOpen(entry) }}>فتح القيد</button><button type="button" className="de-ghost" onClick={() => setItem(null)}>تمام</button></div>
    <small>ده ظاهر للمدير بس. المستخدم اللي سجّل مش بيشوف القيد ولا الأسعار.</small>
  </div>
}
