import { useState, useRef, useEffect, useLayoutEffect } from 'react'

export default function SearchableSelect({ label, options, value, onChange, placeholder }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const wrapRef = useRef(null)
  const triggerRef = useRef(null)
  const listRef = useRef(null)
  // القايمة بتتحط بـ position:fixed من مكان الزرار، عشان ماتتقصش لو الحقل جوه كارت أو جدول عليه overflow
  // (كانت بتتقص في كشوف الحساب لما النتيجة قليلة). بتفتح لتحت، ولو مفيش مكان بتفتح لفوق.
  const [pos, setPos] = useState(null)

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return
    const r = triggerRef.current.getBoundingClientRect()
    const listH = 250
    const below = window.innerHeight - r.bottom
    const openUp = below < listH && r.top > below
    setPos({
      left: r.left,
      width: r.width,
      top: openUp ? undefined : r.bottom + 4,
      bottom: openUp ? window.innerHeight - r.top + 4 : undefined,
    })
  }, [open])

  // أي scroll برّه القايمة أو تغيير حجم الشاشة بيقفلها (عشان ماتفضلش معلّقة في مكان غلط)
  useEffect(() => {
    if (!open) return
    const onScroll = (e) => {
      if (listRef.current && listRef.current.contains(e.target)) return
      setOpen(false)
    }
    const onResize = () => setOpen(false)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  }, [open])

  const filtered = options.filter((opt) =>
    opt.label.toLowerCase().includes(query.toLowerCase())
  )

  const selected = options.find((opt) => opt.value === value)

  return (
    <div ref={wrapRef} className="relative">
      <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">{label}</label>
      <div className="relative" ref={triggerRef}>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="w-full text-right bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-3 pl-9 text-sm outline-none transition-all duration-200 focus:border-[var(--accent)] flex justify-between items-center"
        >
          <span className={selected ? 'text-[var(--text-dark)]' : 'text-[var(--muted)]'}>
            {selected ? selected.label : placeholder || 'اختر...'}
          </span>
          <span className="text-[var(--muted)]">▾</span>
        </button>
        {selected && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onChange('')
              setQuery('')
              setOpen(false)
            }}
            title="مسح الاختيار"
            className="absolute left-2.5 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--bg-light)] hover:text-[var(--text-dark)] transition-colors"
          >
            ✕
          </button>
        )}
      </div>

      {open && pos && (
        <div
          ref={listRef}
          style={{ position: 'fixed', left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, zIndex: 60 }}
          className="bg-[var(--surface)] border border-[var(--border)] rounded-md shadow-lg overflow-hidden"
        >
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="اكتب للبحث..."
            className="w-full bg-[var(--bg-light)] border-b border-[var(--border)] px-3.5 py-2.5 text-sm text-[var(--text-dark)] outline-none"
          />
          <div className="max-h-48 overflow-y-auto">
            {filtered.length === 0 && (
              <div className="px-3.5 py-2.5 text-sm text-[var(--muted)]">لا يوجد نتائج</div>
            )}
            {filtered.map((opt) => (
              <div
                key={opt.value}
                onClick={() => {
                  onChange(opt.value)
                  setOpen(false)
                  setQuery('')
                }}
                className="px-3.5 py-2.5 text-sm text-[var(--text-dark)] hover:bg-[var(--accent)]/10 cursor-pointer transition-colors"
              >
                {opt.label}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}