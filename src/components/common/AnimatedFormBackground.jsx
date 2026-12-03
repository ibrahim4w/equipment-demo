/**
 * غلاف شاشات "التسجيل" (تسجيل عملية / تسجيل توريد).
 *
 * كانت بتحط صورة حفار كخلفية للشاشة كلها. اتشالت عشان باقي النظام بخلفية كحلي سادة (غامق) أو فاتحة (فاتح)
 * بكروت واضحة، فالشاشتين دول دلوقتي بنفس شكل باقي الشاشات: كارت بلون --surface وحدود وظل وانتقال ناعم.
 * شاشة الدخول ليها مشهدها الخاص (Login/LoginScene.jsx) ومابتستخدمش الملف ده.
 *
 * الاسم والـ props (title, children) زي ما هم عشان OperationForm و SupplyForm ما يتغيروش.
 */
export default function AnimatedFormBackground({ title, children }) {
  return (
    <div
      className="masaha-form-panel page-enter relative rounded-2xl border border-[var(--border)] bg-[var(--surface)]"
      style={{ boxShadow: 'var(--card-shadow)' }}
    >
      {title && (
        <div className="masaha-original-title px-8 pt-6 text-lg font-bold" style={{ color: 'var(--text-dark)' }}>
          {title}
        </div>
      )}
      {children}
    </div>
  )
}
