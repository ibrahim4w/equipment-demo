import { useState } from 'react'
import { getMode, setMode, getRules, setRules } from '../../lib/demoMode'
import { HELP } from './helpTexts'
import './demo.css'

const SCREENS = [['chart', 'chart'], ['journals', 'journals'], ['journalEntry', 'journalEntry'], ['ledger', 'ledger'], ['trialBalance', 'trialBalance'], ['statements', 'statements'], ['bankRecon', 'bankRecon'], ['fiscalPeriods', 'fiscalPeriods']]
const apply = (fn) => { fn(); window.location.reload() }

export default function Guide({ onNavigate, user }) {
  const [mode] = useState(getMode)
  const [rules] = useState(getRules)
  const mgr = user?.role === 'manager'
  return <div className="guide">
    <div className="guide-card guide-hero"><h2>دليل المحاسب</h2><p>ده نموذج تجريبي ببيانات وهمية. الهدف إنك تجرّب بنفسك طريقة تسجيل جديدة: كل تسجيل في النظام بيعمل قيد محاسبي حقيقي. بعد التجربة تقول رأيك: نكمل بالقيود، ولا نفضل على الطريقة القديمة.</p></div>

    <div className="guide-card"><h2>1. إزاي تجرّب (5 دقايق)</h2>
      <ol>
        <li>من الشريط الأسود تحت الشاشة اختار الدور «مدير النظام». المدير بس هو اللي بيشوف المحاسبة والقيود.</li>
        <li>افتح «التسجيل» ثم «تسجيل عملية». وانت بتملا الحقول (المورد، المعدة، الساعات) هيظهر تحت «القيد المحاسبي» بيتبني قدامك لحظيًا: الحسابات المدينة والدائنة والإجمالي. الشاشات الباقية (سولار، دفعة، مياه، توريد، الخزنة، مخزون السولار) نفس الفكرة. وسجّل العملية.</li>
        <li>بعد الحفظ هتظهر لوحة خضرا فيها رقم القيد النهائي. دوس «فتح القيد».</li>
        <li>افتح «المحاسبة» ثم «ميزان المراجعة»: الأرقام اتغيرت، والميزان فاضل متوازن.</li>
        <li>افتح «السجلات» وألغي العملية اللي سجلتها. هيتعمل قيد عكسي، والقيد الأصلي مبيتمسحش.</li>
        <li>غيّر الدور لـ «مسؤول التشغيل»: هتلاحظ إنه مبيشوفش أي سعر ولا قيد ولا المحاسبة.</li>
      </ol></div>

    <div className="guide-card"><h2>2. الطريقة الجديدة والقديمة</h2>
      <p>الطريقة الجديدة: كل تسجيل بيعمل قيد. القديمة: التسجيل بيتحفظ بس، من غير قيود. اختار وجرّب (الصفحة بتتحدّث بعد الاختيار):</p>
      <button type="button" className={'guide-btn'+(mode==='entries'?' on':'')} onClick={() => apply(() => setMode('entries'))}>التسجيل بقيد محاسبي (الجديد)</button>
      <button type="button" className={'guide-btn'+(mode==='old'?' on':'')} onClick={() => apply(() => setMode('old'))}>التسجيل القديم (بدون قيود)</button>
      <table className="guide-tbl"><thead><tr><th>نوع التسجيل</th><th>القيد اللي بيتعمل</th></tr></thead><tbody>
        <tr><td>عملية تشغيل أو مياه</td><td>مدين مصروف التشغيل 5101 / دائن المورد 2101 (والضريبة المخصومة 2201 لو القاعدة شغالة). ولو قاعدة الإيراد شغالة: مدين العميل 1301 / دائن إيراد التشغيل 4101.</td></tr>
        <tr><td>سولار على المعدة</td><td>مدين المورد 2101 / دائن مخزون السولار 1201 (السولار اتصرف من الخزان واتحمّل على المورد).</td></tr>
        <tr><td>سلفة</td><td>مدين المورد 2101 / دائن الخزنة الرئيسية 1401 (الدفعة خرجت من الخزنة).</td></tr>
        <tr><td>توريد</td><td>مدين عملاء التوريدات 1302 / دائن إيراد توريدات 4104.</td></tr>
        <tr><td>شراء سولار للخزان</td><td>مدين مخزون السولار 1201 / دائن مورد السولار 2102.</td></tr>
        <tr><td>صرف سولار من الخزان</td><td>مدين تكلفة السولار 5102 / دائن مخزون السولار 1201.</td></tr>
        <tr><td>قبض أو دفع نقدية</td><td>بين حساب الخزنة أو البنك وحساب وسيط 6101.</td></tr>
        <tr><td>تحويل بين الخزن</td><td>مدين الخزنة المستلمة / دائن الخزنة المحوِّلة.</td></tr>
        <tr><td>إلغاء أي تسجيل</td><td>قيد عكسي بنفس المبالغ. القيد الأصلي يفضل موجود.</td></tr>
      </tbody></table>
      <p><small>الأكواد والقواعد دي افتراضات للتجربة. لو لازم تتغير، قولنا.</small></p></div>

    <div className="guide-card"><h2>3. القرارات المفتوحة (محتاجين رأيك)</h2>
      <p>خمس نقط محتاجة قرار محاسبي. القاعدتين الأولى والثالثة تقدر تجرّبهم هنا. الباقي مش متطبق في النموذج وبنسألك عنه.</p>
      <div className="guide-rule"><div><b>1. ضريبة الخصم والإضافة على المورد</b><span>لو شغّالة: بنخصم نسبة ضريبة من مستحق المورد ونحطها في 2201.</span></div>
        <div><button type="button" className={'guide-btn'+(rules.withholding?' on':'')} onClick={() => apply(() => setRules({ withholding: true }))}>شغّالة</button><button type="button" className={'guide-btn'+(!rules.withholding?' on':'')} onClick={() => apply(() => setRules({ withholding: false }))}>مقفولة</button></div></div>
      <div className="guide-rule"><div><b>2. إيراد العملية وقت التسجيل</b><span>لو شغّالة: العملية تثبت الإيراد على العميل فورًا. لو مقفولة: الإيراد يتثبت بالمستخلص.</span></div>
        <div><button type="button" className={'guide-btn'+(rules.revenueOnOperation?' on':'')} onClick={() => apply(() => setRules({ revenueOnOperation: true }))}>شغّالة</button><button type="button" className={'guide-btn'+(!rules.revenueOnOperation?' on':'')} onClick={() => apply(() => setRules({ revenueOnOperation: false }))}>مقفولة</button></div></div>
      <div className="guide-rule"><div><b>3. تقييم السولار</b><span>تكلفة اللتر المصروف: متوسط أسعار الشراء، أو آخر سعر شراء.</span></div>
        <div><button type="button" className={'guide-btn'+(rules.fuelValuation==='avg'?' on':'')} onClick={() => apply(() => setRules({ fuelValuation: 'avg' }))}>المتوسط</button><button type="button" className={'guide-btn'+(rules.fuelValuation==='last'?' on':'')} onClick={() => apply(() => setRules({ fuelValuation: 'last' }))}>آخر سعر</button></div></div>
      <div className="guide-rule"><div><b>4. إهلاك المعدات</b><span>هل نحسب إهلاك شهري على المعدات؟ بأي طريقة ومعدل؟ (غير متطبق في النموذج)</span></div></div>
      <div className="guide-rule"><div><b>5. المستخلصات الجارية والمحتجز</b><span>هل نسجل مستخلصات جارية، وهل فيه نسبة محتجزة عند العميل؟ (غير متطبق في النموذج)</span></div></div>
      <p><small>أي تغيير بيعمل إعادة تحميل، والبيانات التجريبية بترجع من الأول وبتتحسب بالقاعدة الجديدة. وعلشان كده أي تسجيل جربته بيختفي لما الصفحة تتحدّث (F5): ده طبيعي في النموذج.</small></p></div>

    <div className="guide-card"><h2>4. شرح الشاشات</h2>
      <table className="guide-tbl"><tbody>
        {SCREENS.map(([k, route]) => <tr key={k}><td><b>{HELP[k][0]}</b></td><td>{HELP[k][1]}</td><td>{mgr ? <button type="button" className="guide-btn" onClick={() => onNavigate(route)}>فتح</button> : null}</td></tr>)}
      </tbody></table>
      {!mgr && <p><small>اختار دور «مدير النظام» عشان تفتح شاشات المحاسبة.</small></p>}
    </div>

    <div className="guide-card"><h2>5. بعد التجربة</h2>
      <p>لو التسجيل بقيد عجبك، بنطبقه في النظام الحقيقي على مراحل وبعد نسخة احتياطية. لو لأ، النظام الحقيقي لسه على الطريقة القديمة ومفيش حاجة اتغيرت فيه.</p>
      <button type="button" className="guide-btn" onClick={() => { try { Object.keys(localStorage).filter((k) => k.startsWith('demo') || k.startsWith('eq_')).forEach((k) => localStorage.removeItem(k)) } catch { /* ignore */ } window.location.reload() }}>تفريغ بيانات التجربة والبدء من جديد</button></div>
  </div>
}
