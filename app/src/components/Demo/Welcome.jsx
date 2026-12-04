import { useEffect, useState } from 'react'
import MasahaIcon from '../Shell/MasahaIcon'

// صفحة البداية: الشرح الأول اللي كان بيظهر قبل الدخول للديمو.
// زرار «الدخول للديمو» بينقل على صفحة التطبيقات (الشاشات نفسها)، وزرار «دليل المحاسب» على الشرح التفصيلي.
const CARDS = [
  ['rows', 'الشكل الجديد', 'صفحة تطبيقات بدل القايمة العلوية. كل قسم بيفتح لوحده، والتبويبات جوه القسم زي ما هي.'],
  ['edit', 'التسجيل بقيد', 'كل تسجيل (عملية، سولار، توريد، سلفة) بيعمل قيد محاسبي حقيقي، والمدير بيشوف سطوره قبل الحفظ.'],
  ['user', 'الأدوار', 'من الشريط الأسود تحت الشاشة: مدير النظام، مسؤول التشغيل، مسؤول السولار. كل دور بيشوف اللي يخصه.'],
  ['check', 'دليل المحاسب', 'شرح خطوة بخطوة للتجربة، والقرارات الخمسة المفتوحة، ومفاتيح تجربة ضريبة الخصم وإيراد العملية.'],
]

export default function Welcome({ onNavigate }) {
  const [siteHref, setSiteHref] = useState('')

  // الموقع التعريفي (الشرح الكامل) بيفضل جنب فولدر الديمو. بنعرض اللينك بس لو الصفحة موجودة فعلًا
  // عشان ما يبقاش فيه لينك بيفتح صفحة مش موجودة.
  useEffect(() => {
    let dead = false
    try {
      const url = new URL('../index.html', window.location.href).href
      if (url === window.location.href.split('#')[0]) return undefined
      fetch(url).then((r) => (r.ok ? r.text() : '')).then((html) => {
        if (dead || !html) return
        if (html.indexOf('./demo/') !== -1) setSiteHref(url)
      }).catch(() => {})
    } catch { /* ignore */ }
    return () => { dead = true }
  }, [])

  return (
    <div dir="rtl" className="welcome">
      <div className="welcome-in">
        <div className="welcome-top">
          <span className="welcome-mark"><img src={`${import.meta.env.BASE_URL}icons/brand-mark.svg`} alt="" /></span>
          <div>
            <b>شركة النموذج للمقاولات والمعدات</b>
            <small>نظام إدارة المعدات والتوريدات والحسابات</small>
          </div>
          <span className="welcome-chip">نسخة تجريبية — بيانات وهمية</span>
        </div>

        <div className="welcome-hero">
          <h1>جرّب النظام قبل ما نغيّر نظامك الحقيقي</h1>
          <p>
            ده نموذج تجريبي كامل الشاشات، ببيانات وهمية، ومفيهوش أي اتصال بنظامك الحقيقي ولا قاعدة بياناتك.
            تقدر تسجّل عمليات وتوريدات وتشوف القيود والكشوف والتقارير زي ما هتشتغل بالظبط.
          </p>
          <div className="welcome-note">
            <MasahaIcon name="alert" />
            <span>التسجيلات اللي بتعملها هنا بتختفي أول ما تحدّث الصفحة. ده مقصود في الديمو، ومش هيحصل في النظام الحقيقي.</span>
          </div>

          <div className="welcome-grid">
            {CARDS.map(([ic, title, text]) => (
              <div className="welcome-card" key={title}>
                <span className="welcome-card-ic"><MasahaIcon name={ic} /></span>
                <div>
                  <b>{title}</b>
                  <p>{text}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="welcome-cta">
            <button type="button" className="welcome-go" onClick={() => onNavigate('apps')}>
              الدخول للديمو
              <MasahaIcon name="arrow" />
            </button>
            <button type="button" className="welcome-alt" onClick={() => onNavigate('guide')}>
              <MasahaIcon name="file" />
              دليل المحاسب
            </button>
            {siteHref && (
              <a className="welcome-alt" href={siteHref} target="_blank" rel="noopener noreferrer">
                <MasahaIcon name="link" />
                الموقع التعريفي
              </a>
            )}
          </div>
        </div>

        <div className="welcome-foot">
          شغّل الأدوار من الشريط الأسود تحت الشاشة. أي ملاحظة على الشكل أو الأرقام، ابعتها وهنظبطها.
        </div>
      </div>
    </div>
  )
}
