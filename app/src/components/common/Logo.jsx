/**
 * لوجو شركة النموذج للمقاولات: سداسي (زي صامولة المعدات) فيه قوس مفتوح (الفاتح = اللي بيفتح الطريق) وشمس طالعة.
 * نفس الرسمة في src/assets/brand/logo-mark.svg و public/favicon.svg — لو غيّرت واحدة غيّر الباقي.
 * ألوانه ثابتة (كحلي + برتقالي + أصفر) وواضحة على الفاتح والغامق.
 *
 * <LogoMark size={40} />                 العلامة بس
 * <LogoLockup subtitle="..." tone="light"/>  العلامة + الاسم (tone="light": النص أبيض للخلفيات الغامقة)
 */
export function LogoMark({ size = 40, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} role="img" aria-label="شركة النموذج للمقاولات">
      <defs>
        <linearGradient id="lg-fb" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#16305A" />
          <stop offset="1" stopColor="#0B1E3D" />
        </linearGradient>
      </defs>
      <polygon points="50,4 91,27 91,73 50,96 9,73 9,27" fill="url(#lg-fb)" stroke="#FF6A28" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M27 69 V46 a23 23 0 0 1 46 0 V69" fill="none" stroke="#FF6A28" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M38 69 V48 a12 12 0 0 1 24 0 V69" fill="none" stroke="#FFC93C" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="50" cy="55" r="5.5" fill="#FFC93C" />
      <path d="M30 84 H70" stroke="#FFC93C" strokeWidth="3" strokeLinecap="round" opacity=".9" />
    </svg>
  )
}

export function LogoLockup({ size = 44, subtitle, tone = 'light', className = '' }) {
  const nameColor = tone === 'light' ? 'text-white' : 'text-[var(--text-dark)]'
  const subColor = tone === 'light' ? 'text-[#B8C2DA]' : 'text-[var(--muted)]'
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <LogoMark size={size} />
      <div className="leading-tight">
        <div className={`font-extrabold text-lg ${nameColor}`}>شركة النموذج للمقاولات</div>
        {subtitle && <div className={`text-xs mt-0.5 ${subColor}`}>{subtitle}</div>}
      </div>
    </div>
  )
}
