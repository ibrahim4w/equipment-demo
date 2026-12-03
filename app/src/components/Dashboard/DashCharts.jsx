// رسومات لوحة الرئيسية (خط/مساحة، دونات، سبارك لاين) + عدّاد الأرقام.
// كلها SVG بسيط بدون مكتبات جديدة، وبتقرأ أرقام جاهزة من الداشبورد — مفيش أي حساب أعمال هنا.
import { useEffect, useId, useRef, useState } from 'react'

const reducedMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

// عدّاد: بيرفع الرقم من قيمته القديمة للقيمة الجديدة. لو المستخدم طالب تقليل الحركة بيظهر فورًا.
export function useCountUp(value, duration = 900) {
  const target = Number(value || 0)
  const [shown, setShown] = useState(() => (reducedMotion() ? target : 0))
  const fromRef = useRef(reducedMotion() ? target : 0)
  useEffect(() => {
    if (reducedMotion()) { fromRef.current = target; setShown(target); return }
    const from = fromRef.current
    if (from === target) { setShown(target); return }
    let raf = 0
    const start = performance.now()
    const tick = now => {
      const progress = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      setShown(from + (target - from) * eased)
      if (progress < 1) raf = requestAnimationFrame(tick)
      else { fromRef.current = target; setShown(target) }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, duration])
  return shown
}

// خط صغير جوه كارت المؤشر. اتجاهه من اليمين (أقدم) للشمال (أحدث) زي باقي اللوحة.
export function Spark({ values, color }) {
  const points = (values || []).map(Number)
  if (points.length < 2) return null
  const min = Math.min(...points)
  const max = Math.max(...points)
  const span = max - min || 1
  const width = 78
  const height = 26
  const pad = 3
  const poly = points.map((v, i) => `${(width - (i / (points.length - 1)) * width).toFixed(2)},${(pad + (1 - (v - min) / span) * (height - pad * 2)).toFixed(2)}`).join(' ')
  return <svg className="d7-spark" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
    <polyline points={poly} pathLength="1" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
  </svg>
}

const dayLabel = iso => `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}`

// رسم الحركة المالية: مساحة + خط، بيتسمّى فوق خط الصفر لو فيه أيام بالسالب (سلف/دفعات).
export function LineArea({ points }) {
  const gradientId = useId().replace(/:/g, '')
  const rows = (points || []).filter(p => p && p.date)
  if (rows.length < 2) return <div className="d7-chart-empty">مفيش حركة مالية كفاية في آخر 30 يوم.</div>
  const values = rows.map(p => Number(p.value) || 0)
  const width = 600
  const height = 150
  const padTop = 8
  const padBottom = 6
  const min = Math.min(0, ...values)
  const max = Math.max(0, ...values)
  const span = (max - min) || 1
  const y = v => padTop + (1 - (v - min) / span) * (height - padTop - padBottom)
  const x = i => width - (i / (rows.length - 1)) * width // RTL: أقدم يوم على اليمين
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const base = y(0).toFixed(1)
  const area = `${line} L${x(values.length - 1).toFixed(1)},${base} L${x(0).toFixed(1)},${base} Z`
  const last = values[values.length - 1]
  const first = values[0]
  const marks = [0, Math.round((rows.length - 1) / 3), Math.round(((rows.length - 1) * 2) / 3), rows.length - 1].filter((v, i, arr) => arr.indexOf(v) === i)
  return <div className="d7-linewrap">
    <svg className="d7-line" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={`صافي العمليات اليومي من ${dayLabel(rows[0].date)} إلى ${dayLabel(rows[rows.length - 1].date)}، بيبدأ من ${first} وبينتهي عند ${last}.`}>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--d7-blue)" stopOpacity=".22" />
          <stop offset="1" stopColor="var(--d7-blue)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {min < 0 && <line x1="0" x2={width} y1={base} y2={base} stroke="var(--d7-track)" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
      <path className="d7-area" d={area} fill={`url(#${gradientId})`} />
      <path className="d7-stroke" d={line} pathLength="1" fill="none" stroke="var(--d7-blue)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
    <div className="d7-xlabels">{marks.map(i => <span key={i}>{dayLabel(rows[i].date)}</span>)}</div>
  </div>
}

// دونات: نسبة كل نوع من إجمالي عمليات الفترة. القطاعات بتتعبّى بالحركة.
export function Donut({ items, unit = 'عملية' }) {
  const rows = (items || []).filter(it => it && it.value > 0)
  const total = rows.reduce((n, it) => n + it.value, 0)
  const shown = useCountUp(total)
  if (!total) return <div className="d7-chart-empty">مفيش عمليات في الفترة المختارة.</div>
  let offset = 0
  return <div className="d7-donutw">
    <svg viewBox="0 0 130 130" className="d7-donut" role="img" aria-label={rows.map(it => `${it.label} ${Math.round(it.value / total * 100)}%`).join('، ')}>
      <circle cx="65" cy="65" r="52" fill="none" stroke="var(--d7-track)" strokeWidth="16" />
      {rows.map((it, i) => {
        const pct = it.value / total * 100
        const seg = <circle key={it.key} className="d7-seg" cx="65" cy="65" r="52" fill="none" stroke={it.color} strokeWidth="16" pathLength="100"
          transform="rotate(-90 65 65)" strokeDasharray="0 100" strokeDashoffset={-offset}
          style={{ '--seg': `${pct.toFixed(2)}`, animationDelay: `${0.5 + i * 0.18}s` }} />
        offset += pct
        return seg
      })}
      <text x="65" y="61" textAnchor="middle" fontSize="20" fontWeight="800" fill="var(--text-dark)">{Math.round(shown).toLocaleString('en-US')}</text>
      <text x="65" y="78" textAnchor="middle" fontSize="9.5" fill="var(--muted)">{unit}</text>
    </svg>
    <div className="d7-dleg">{rows.map(it => <div className="d7-li" key={it.key}>
      <span className="d7-dot" style={{ background: it.color }} />
      <span>{it.label}</span>
      <span className="d7-pc">{Math.round(it.value / total * 100)}%</span>
    </div>)}</div>
  </div>
}
