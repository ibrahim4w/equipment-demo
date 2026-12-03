/* عناصر مشتركة لشاشات المحاسبة — نفس شكل باقي البرنامج */
// الأرقام بتتعرض LTR معزولة عشان السالب والفواصل مايتقلبوش جوه نص عربي
export const ltr = (s) => '\u2066' + s + '\u2069'
export const money = (n) => ltr(Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
export const qty = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })

export const KIND_LABEL = { asset: 'أصول', liability: 'خصوم', equity: 'حقوق ملكية', revenue: 'إيرادات', expense: 'مصروفات', system: 'نظامي' }

export function Card({ children, className = '' }) {
  return <div className={`bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-sm ${className}`}>{children}</div>
}

export function CardHead({ title, sub, right }) {
  return (
    <div className="px-5 py-4 border-b border-[var(--border)] flex items-start justify-between gap-3">
      <div>
        <h3 className="text-base font-bold text-[var(--text-dark)]">{title}</h3>
        {sub ? <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">{sub}</p> : null}
      </div>
      {right ? <div className="flex items-center gap-2 shrink-0">{right}</div> : null}
    </div>
  )
}

export function Pill({ tone = 'grey', children }) {
  const map = {
    grey: 'bg-[var(--bg-light)] text-[var(--muted)] border-[var(--border)]',
    navy: 'bg-[var(--primary)]/10 text-[var(--primary)] border-[var(--primary)]/20',
    green: 'bg-green-50 text-green-700 border-green-200',
    gold: 'bg-amber-50 text-amber-700 border-amber-200',
    red: 'bg-red-50 text-red-700 border-red-200',
  }
  return <span className={`inline-flex items-center text-[11px] font-bold px-2.5 py-1 rounded-full border whitespace-nowrap ${map[tone] || map.grey}`}>{children}</span>
}

export function KPI({ label, value, tone = 'dark', hint }) {
  const colors = { dark: 'text-[var(--text-dark)]', blue: 'text-[var(--primary)]', green: 'text-green-700', red: 'text-red-600' }
  return (
    <Card className="p-4">
      <div className="text-xs text-[var(--muted)] font-semibold">{label}</div>
      <div className={`text-xl font-bold mt-2 num ${colors[tone] || colors.dark}`}>{value}</div>
      {hint ? <div className="text-[11px] text-[var(--muted)] mt-1">{hint}</div> : null}
    </Card>
  )
}

export function Field({ label, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-[11.5px] text-[var(--muted)] font-semibold mb-1.5">{label}</span>
      {children}
    </label>
  )
}

export const inputCls = 'w-full bg-[var(--surface)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-dark)]'
