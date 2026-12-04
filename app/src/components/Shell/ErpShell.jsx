import { useEffect, useState } from 'react'
import MasahaIcon from './MasahaIcon'
import './erp-shell.css'
import './erp-pages.css'

const labels = {'حسابات الموردين':'الموردين','حسابات العملاء':'العملاء','الخزنة والعُهد':'الخزنة والعُهد'}
const icons = { 'التسجيل':'plus','السجلات':'list','حسابات الموردين':'file','حسابات العملاء':'user','التقارير':'chart','الخزنة والعُهد':'wallet','المخزون':'box','البيانات الأساسية':'database','الإدارة':'gear' }
export default function ErpShell({sections,currentItem,onNavigate,user,roleLabel,onLogout,search,quickItems,bell,theme,children}) {
 const [userOpen,setUserOpen]=useState(false)
 const [quickOpen,setQuickOpen]=useState(false)
 const [moreOpen,setMoreOpen]=useState(false)
 // على الشاشات الأضيق من 1250px القائمة بتتقصّ جنب البحث الظاهر دايمًا،
 // فبنحصر الأقسام الظاهرة في 6 والباقي بيروح لقائمة «المزيد» — كله يفضل متاح من غير ما البحث يختفي
 const calcVisible=()=>{const w=window.innerWidth;return w>=1500?99:w>=1251?7:5}
 const [visibleCount,setVisibleCount]=useState(calcVisible)
 useEffect(()=>{const h=()=>setVisibleCount(calcVisible());window.addEventListener('resize',h);return()=>window.removeEventListener('resize',h)},[])
 const section=sections.find(s=>s.items.some(i=>i.key===currentItem.key))||sections[0]
 useEffect(()=>{const close=e=>{if(e.key==='Escape'){setUserOpen(false);setQuickOpen(false);setMoreOpen(false)}};const away=e=>{if(!e.target.closest('.masaha-user,.masaha-quick,.masaha-more')){setUserOpen(false);setQuickOpen(false);setMoreOpen(false)}};window.addEventListener('keydown',close);document.addEventListener('pointerdown',away);return()=>{window.removeEventListener('keydown',close);document.removeEventListener('pointerdown',away)}},[])
 function go(key){setUserOpen(false);setQuickOpen(false);setMoreOpen(false);onNavigate(key)}
 const isApps=currentItem.key==='apps'
 // صفحة الشرح = الموقع التعريفي اللي في جذر الفولدر (index.html جنب فولدر demo).
 // بنعرض اللينك بس لو الصفحة موجودة فعلًا، وإلا بنرجع لصفحة الشرح الداخلية.
 const [landingHref,setLandingHref]=useState('')
 useEffect(()=>{let dead=false;try{const u=new URL('../index.html',window.location.href).href
  if(u===window.location.href.split('#')[0])return undefined
  fetch(u).then(r=>r.ok?r.text():'').then(h=>{if(!dead&&h&&h.indexOf('./demo/')!==-1)setLandingHref(u)}).catch(()=>{})}catch{/* ignore */}
  return()=>{dead=true}},[])
 const [dense]=useState(false)
 useEffect(()=>{document.documentElement.classList.toggle('masaha-compact-density',dense);try{localStorage.setItem('eq_density',dense?'compact':'normal')}catch{/* ignore */}},[dense])
 // الأقسام الأساسية (الأولى) ظاهرة دايمًا، والأقل استخدامًا في «المزيد» على الشاشات الأضيق، والقسم المفتوح بيفضل ظاهر
 let visibleSections=sections.slice(0,visibleCount)
 if(visibleCount<sections.length&&!visibleSections.includes(section)){visibleSections=[...visibleSections.slice(0,visibleCount-1),section]}
 const moreSections=sections.filter(s=>!visibleSections.includes(s))
 const moreActive=false
 return <div dir="rtl" className="erp-root masaha-root">
  <header className="masaha-topbar">
   <button type="button" className="masaha-brand" onClick={()=>go('apps')} aria-label="التطبيقات"><img className="masaha-brand-mark" src={`${import.meta.env.BASE_URL}icons/brand-mark.svg`} alt=""/><div><b>شركة النموذج</b><small>للمقاولات والمعدات</small></div></button>
   <div className="masaha-sep" aria-hidden="true"/>
   <button type="button" className={'masaha-appsbtn'+(isApps?' is-active':'')} onClick={()=>go('apps')} aria-label="التطبيقات"><span className="dots" aria-hidden="true">{Array.from({length:9},(_,i)=><i key={i}/>)}</span><span>التطبيقات</span></button>
   {!isApps&&<button type="button" className="masaha-backbtn" onClick={()=>window.history.back()} aria-label="رجوع"><MasahaIcon name="arrow"/><span>رجوع</span></button>}
   {!isApps&&<div className="masaha-crumbchip" aria-label="المكان الحالي"><span>{labels[section.section]||section.section||'الرئيسية'}</span><i>›</i><b>{currentItem.label}</b></div>}
   <div className="masaha-grow"/>
   <div className="masaha-utilities">{landingHref?<a className="masaha-sitebtn" href={landingHref} title="صفحة الشرح والموقع التعريفي"><MasahaIcon name="file"/><span>الشرح</span></a>:<button type="button" className="masaha-sitebtn" onClick={()=>onNavigate('welcome')} title="صفحة الشرح"><MasahaIcon name="file"/><span>الشرح</span></button>}<div className="masaha-search">{search}</div>{bell}{theme}<div className="masaha-user"><button type="button" className="masaha-avatar" onClick={()=>setUserOpen(v=>!v)} aria-expanded={userOpen} aria-label="قائمة المستخدم">{(user?.full_name||'م').trim().slice(0,1)}</button>{userOpen&&<div className="masaha-dropdown masaha-user-menu" role="menu"><div className="masaha-user-card"><span className="masaha-user-avatar" aria-hidden="true">{(user?.full_name||'م').trim().slice(0,1)}</span><div className="masaha-user-info"><b>{user?.full_name}</b><span className="masaha-role-chip">{roleLabel}</span></div></div><button type="button" role="menuitem" className="masaha-logout" onClick={onLogout}><MasahaIcon name="logout"/>تسجيل خروج</button></div>}</div></div>
  </header>
  {/* صف التبويبات بيظهر بس لو القسم فيه أكتر من صفحة — قسم بصفحة واحدة ميحتاجش تبويب مكرر */}
  {!isApps&&section.items.length>1&&<nav className="masaha-subnav" aria-label="صفحات القسم">{section.items.map(item=><button key={item.key} type="button" aria-current={item.key===currentItem.key?'page':undefined} className={item.key===currentItem.key?'is-active':''} onClick={()=>go(item.key)}>{item.label}{item.badge>0&&<span className="masaha-count">{Number(item.badge).toLocaleString('en-US')}</span>}</button>)}</nav>}
  <main className={`erp-main ${currentItem.key==='dashboard'?'erp-main-home':'erp-main-module'}`} data-page={currentItem.key}>
   <div className="erp-workspace">
    {currentItem.key!=='dashboard'&&!isApps&&<div className="masaha-page-heading"><div><h1>{currentItem.label}</h1></div>{quickItems.length>0&&<div className="masaha-quick"><button type="button" className="masaha-primary" onClick={()=>setQuickOpen(v=>!v)} aria-expanded={quickOpen}><MasahaIcon name="plus"/>جديد</button>{quickOpen&&<div className="masaha-dropdown" role="menu">{quickItems.map(q=><button type="button" role="menuitem" key={q.key} onClick={()=>go(q.key)}><MasahaIcon name="plus"/>{q.label}</button>)}</div>}</div>}</div>}
    {children}
    <footer className="masaha-footer">شركة النموذج للمقاولات والمعدات</footer>
   </div>
  </main>
 </div>
}
