import { useState } from 'react'

const PHRASE = 'حذف نهائي'

/**
 * تأكيد الحذف النهائي: لازم تكتب «حذف نهائي» بإيدك قبل ما الزرار يشتغل.
 * (الحذف النهائي مالوش رجوع — عشان كده مش ضغطة واحدة.)
 */
export default function PurgeConfirm({ title, children, busy, onConfirm, onClose }) {
  const [typed, setTyped] = useState('')
  const ok = typed.trim() === PHRASE

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-label={title}>
      <div className="w-full max-w-md bg-[var(--surface)] rounded-2xl shadow-xl overflow-hidden">
        <div
          className="h-1.5 w-full"
          style={{ background: 'repeating-linear-gradient(-45deg, #DC2626, #DC2626 12px, var(--surface) 12px, var(--surface) 24px)' }}
        ></div>
        <div className="p-6 space-y-4">
          <h2 className="text-lg font-bold text-red-600">⛔ {title}</h2>
          <div className="text-sm text-[var(--text-dark)] leading-relaxed space-y-2">{children}</div>
          <p className="text-sm font-semibold text-red-600">الحذف النهائي مالوش رجوع.</p>
          <label className="block">
            <span className="block text-sm text-[var(--muted)] mb-1.5">
              اكتب <span className="font-bold text-[var(--text-dark)]">{PHRASE}</span> عشان تأكد:
            </span>
            <input
              type="text"
              autoFocus
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && ok && !busy) onConfirm()
              }}
              className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2.5 text-sm outline-none focus:border-red-500"
            />
          </label>
          <div className="flex gap-2">
            <button
              onClick={onConfirm}
              disabled={!ok || busy}
              className="flex-1 min-h-[44px] rounded-md bg-red-600 text-white font-bold text-sm hover:bg-red-700 disabled:opacity-40 transition-colors"
            >
              {busy ? 'جارٍ الحذف...' : '⛔ احذف نهائيًا'}
            </button>
            <button
              onClick={onClose}
              disabled={busy}
              className="px-5 min-h-[44px] rounded-md bg-[var(--surface)] border border-[var(--border)] text-[var(--text-dark)] font-semibold text-sm hover:bg-[var(--bg-light)]"
            >
              إلغاء
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
