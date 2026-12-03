import { PERIOD_PRESETS, presetRange } from '../../utils/datePresets'

/**
 * اختيار الفترة (أزرار جاهزة + من/إلى) — نفس الشكل في كل التقارير.
 * onChange({ preset, from, to }) — preset = مفتاح الزرار أو 'custom' لو التاريخ اتغيّر يدوي.
 * children: أزرار بتظهر في آخر الصف (طباعة، Excel ...).
 */
export default function PeriodPicker({ preset, from, to, onChange, keys, children }) {
  const list = keys ? PERIOD_PRESETS.filter(([k]) => keys.includes(k)) : PERIOD_PRESETS
  const dateCls = 'bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-1.5 text-sm'
  return (
    <div className="flex flex-wrap items-center gap-2">
      {list.map(([key, label]) => (
        <button
          key={key}
          type="button"
          onClick={() => {
            const [f, t] = presetRange(key)
            onChange({ preset: key, from: f, to: t })
          }}
          className={`px-4 py-1.5 rounded-full text-sm font-semibold border transition-colors ${
            preset === key ? 'bg-[var(--primary)] text-white border-[var(--primary)]' : 'bg-[var(--surface)] text-[var(--text-dark)] border-[var(--border)] hover:bg-[var(--bg-light)]'
          }`}
        >
          {label}
        </button>
      ))}
      <span className="text-[var(--muted)] text-sm mr-2">أو من</span>
      <input type="date" value={from} onChange={(e) => onChange({ preset: 'custom', from: e.target.value, to })} className={dateCls} />
      <span className="text-[var(--muted)] text-sm">إلى</span>
      <input type="date" value={to} onChange={(e) => onChange({ preset: 'custom', from, to: e.target.value })} className={dateCls} />
      {children}
    </div>
  )
}
