import { useRef, useState } from 'react'
import MasahaIcon from '../Shell/MasahaIcon'
import { fmtDate } from '../../utils/dates'

// حقل تاريخ بشكله الموحّد في النظام: يوم/شهر/سنة (زي الملخص والكشوف).
// القيمة اللي بتتحفظ زي ما هي (YYYY-MM-DD) — ده عرض بس، ومنطق الحفظ ما اتغيرش.
// فوق الزر فيه input أصلي شفاف بيفتح تقويم المتصفح، ولو المتصفح رفض نرجع للحقل الأصلي.
export default function DateField({ value, onChange, className = '', ariaLabel = 'التاريخ' }) {
  const ref = useRef(null)
  const [native, setNative] = useState(false)
  const open = () => {
    const el = ref.current
    if (!el) return
    try { el.showPicker() } catch { setNative(true); el.focus() }
  }
  if (native) {
    return <input type="date" value={value || ''} onChange={(e) => onChange(e.target.value)} aria-label={ariaLabel} className={className} />
  }
  return (
    <span className={'masaha-datefield ' + className}>
      <span className="masaha-datefield-txt">{value ? fmtDate(value) : 'يوم/شهر/سنة'}</span>
      <MasahaIcon name="calendar" />
      <input
        ref={ref}
        type="date"
        className="masaha-datefield-in"
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        onClick={open}
        aria-label={ariaLabel}
      />
    </span>
  )
}
