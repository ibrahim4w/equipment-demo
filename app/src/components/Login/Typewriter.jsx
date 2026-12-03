import { useEffect, useState } from 'react'

// يكتب النص حرف حرف ثم يمسحه ويعيد (تأثير الآلة الكاتبة). بيحجز مكان النص كامل من الأول عشان الصفحة ما تتحركش،
// ولو المستخدم مفعّل «تقليل الحركة» في الجهاز النص بيظهر كامل وثابت.
export default function Typewriter({ text, typeMs = 90, eraseMs = 45, holdMs = 2200, pauseMs = 600, className = '' }) {
  const reduced = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const [n, setN] = useState(reduced ? text.length : 0)
  const [dir, setDir] = useState(1)

  useEffect(() => {
    if (reduced) return undefined
    let t
    if (dir === 1) {
      t = n < text.length ? setTimeout(() => setN(n + 1), typeMs) : setTimeout(() => setDir(-1), holdMs)
    } else {
      t = n > 0 ? setTimeout(() => setN(n - 1), eraseMs) : setTimeout(() => setDir(1), pauseMs)
    }
    return () => clearTimeout(t)
  }, [n, dir, text, reduced, typeMs, eraseMs, holdMs, pauseMs])

  return (
    <span className={`typewriter ${className}`} role="text" aria-label={text}>
      <span className="typewriter-ghost" aria-hidden="true">{text}</span>
      <span className="typewriter-live" aria-hidden="true">{text.slice(0, n)}{!reduced && <i className="typewriter-caret" />}</span>
    </span>
  )
}
