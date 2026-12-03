import { useEffect, useState } from 'react'
import MasahaIcon from './MasahaIcon'
import './apps-home.css'

// وصف مختصر لكل قسم + لونه. الصفحات والصلاحيات جاية من القايمة الأصلية زي ما هي.
const META = {
  'الرئيسية': { ic: 'home', c: 'i1', d: 'لوحة المتابعة والملخصات' },
  'التسجيل': { ic: 'plus', c: 'i1', d: 'تسجيل العمليات والمياه والتوريد' },
  'السجلات': { ic: 'list', c: 'i5', d: 'سجل العمليات والتوريدات والتعديلات' },
  'حسابات الموردين': { ic: 'file', c: 'i3', d: 'كشوف الحساب والمدفوعات' },
  'حسابات العملاء': { ic: 'user', c: 'i4', d: 'مستخلصات العملاء والتحصيل' },
  'المحاسبة': { ic: 'shield', c: 'i2', d: 'الدليل والقيود والميزان والقوائم' },
  'التقارير': { ic: 'chart', c: 'i6', d: 'تقارير الأداء والتكلفة' },
  'الخزنة والعُهد': { ic: 'wallet', c: 'i3', d: 'الخزنة والبنك والتحويلات' },
  'المخزون': { ic: 'box', c: 'i2', d: 'مخزون السولار والحركات' },
  'البيانات الأساسية': { ic: 'database', c: 'i5', d: 'المعدات والموردين والعملاء والمواقع' },
  'الإدارة': { ic: 'gear', c: 'i4', d: 'المستخدمون والإعدادات' },
  'دليل المحاسب': { ic: 'alert', c: 'i2', d: 'شرح التجربة والقرارات المفتوحة' },
}
export const RECENT_KEY = 'demoRecentPages'
export function pushRecent(key) {
  if (!key || key === 'apps') return
  try { const a = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').filter((k) => k !== key); a.unshift(key); localStorage.setItem(RECENT_KEY, JSON.stringify(a.slice(0, 8))) } catch { /* ignore */ }
}
export default function AppsHome({ sections, onNavigate, user }) {
  const [recent, setRecent] = useState([])
  useEffect(() => { try { setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')) } catch { setRecent([]) } }, [])
  const items = sections.flatMap((s) => s.items)
  const byKey = Object.fromEntries(items.map((i) => [i.key, i]))
  let chips = recent.map((k) => byKey[k]).filter(Boolean).slice(0, 5)
  if (chips.length < 3) chips = [...chips, ...['form', 'list', 'supplyForm', 'statement', 'journals', 'trialBalance'].map((k) => byKey[k]).filter(Boolean)].filter((v, i, a) => a.indexOf(v) === i).slice(0, 5)
  const cards = sections.map((s) => {
    const name = s.section || 'الرئيسية'
    return { name, first: s.items[0], count: s.items.length, meta: META[name] || { ic: 'file', c: 'i1', d: '' } }
  })
  return <div className="apps-home">
    <div className="apps-head"><div><h1>التطبيقات</h1><p>اختر القسم اللي عايز تفتحه. الأقسام المتاحة ليك حسب صلاحيتك{user?.full_name ? ` (${user.full_name})` : ''}.</p></div></div>
    <div className="apps-cards">
      {cards.map((c) => <button type="button" key={c.name} className={'apps-card'+(c.name==='المحاسبة'||c.name==='دليل المحاسب'?' is-primary':'')} onClick={() => onNavigate(c.first.key)}>
        <span className={'apps-ic '+c.meta.c}><MasahaIcon name={c.meta.ic} /></span>
        <span className="apps-tx"><b>{c.name}</b><small>{c.meta.d}</small><em>{c.count > 1 ? `${c.count.toLocaleString('ar-EG')} صفحات` : 'صفحة واحدة'}</em></span>
        <span className="apps-chev" aria-hidden="true">‹</span>
      </button>)}
    </div>
    {chips.length > 0 && <div className="apps-recent"><span>الأكثر استخداماً</span>{chips.map((i) => <button type="button" key={i.key} className="apps-chip" onClick={() => onNavigate(i.key)}>{i.label}</button>)}</div>}
  </div>
}
