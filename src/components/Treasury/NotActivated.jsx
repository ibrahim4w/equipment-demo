// شاشة هادية بتظهر للمدير لحد ما يشغّل ملف sql/60 (الجداول لسه مش موجودة). مفيش أي قراءة أو كتابة في القاعدة هنا.
export default function NotActivated({ title, what }) {
  return (
    <div style={{ maxWidth: 680, margin: '32px auto', padding: 32, textAlign: 'center', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)' }}>
      <div style={{ display: 'inline-block', padding: '4px 14px', borderRadius: 6, fontWeight: 700, fontSize: 14, background: 'var(--accent-soft, #eef0ff)', color: 'var(--accent)' }}>{title}: لسه ما اتفعّلتش</div>
      <div style={{ marginTop: 18, lineHeight: 2, fontSize: 15 }}>
        {what} هيشتغل بعد ما تاخد نسخة احتياطية وتشغّل ملف <span dir="ltr" style={{ fontWeight: 700 }}>sql/60_treasury_and_fuel_stock.sql</span> وتدخل الأرصدة الافتتاحية.
      </div>
      <div style={{ marginTop: 8, lineHeight: 2, fontSize: 14, opacity: 0.8 }}>لحد وقتها مفيش أي تأثير على تسجيل الدفعات أو السولار أو أي حاجة في شغلك الحالي.</div>
    </div>
  )
}
