import { createPortal } from 'react-dom'
import { STATUS } from '../../utils/approvalRequests'

export function StatusChip({ status }) {
  const s = STATUS[status] || STATUS.pending
  return <span style={{ display: 'inline-block', padding: '4px 12px', borderRadius: 999, fontSize: 12.5, fontWeight: 800, background: s.bg, color: s.fg, border: `1px solid ${s.bd}`, whiteSpace: 'nowrap' }}>{s.label}</span>
}

// نافذة وسط الشاشة (بتتعرض فوق كل حاجة عن طريق portal)
export function Modal({ children, width = 440, onClose }) {
  return createPortal(
    <div role="dialog" aria-modal="true" dir="rtl" onMouseDown={(e) => { if (e.target === e.currentTarget && onClose) onClose() }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16 }}>
      <div style={{ width, maxWidth: '100%', background: 'var(--surface)', color: 'var(--text-dark)', borderRadius: 16, padding: '24px 28px 22px', boxShadow: '0 20px 50px rgba(0,0,0,.25)' }}>{children}</div>
    </div>,
    document.body
  )
}

export function Banner({ tone = 'green', children, onDismiss, dismissLabel }) {
  const c = tone === 'green' ? ['#ECFDF5', '#6EE7B7', '#065F46'] : ['#FEF2F2', '#FCA5A5', '#991B1B']
  return (
    <div style={{ marginBottom: 12, padding: '12px 18px', borderRadius: 12, background: c[0], border: `1px solid ${c[1]}`, color: c[2], fontWeight: 700, fontSize: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
      <span>{children}</span>
      {onDismiss && <button type="button" onClick={onDismiss} style={{ fontWeight: 600, fontSize: 13, background: 'none', border: 0, color: 'inherit', cursor: 'pointer' }}>{dismissLabel}</button>}
    </div>
  )
}
