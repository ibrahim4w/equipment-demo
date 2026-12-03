import { useState, useRef, useEffect } from 'react'

// زي SearchableSelect بس بيسمح باختيار أكتر من قيمة مع البحث بالكتابة
export default function SearchableMultiSelect({ label, options, values, onChange, placeholder, itemLabel }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const wrapRef = useRef(null)

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const filtered = options.filter((opt) =>
    opt.label.toLowerCase().includes(query.toLowerCase())
  )

  const selectedValues = values || []
  const selectedOptions = options.filter((opt) => selectedValues.includes(opt.value))

  function toggle(val) {
    if (selectedValues.includes(val)) {
      onChange(selectedValues.filter((v) => v !== val))
    } else {
      onChange([...selectedValues, val])
    }
  }

  return (
    <div ref={wrapRef} className="relative">
      {label && <label className="block text-[var(--muted)] text-xs font-semibold mb-1">{label}</label>}
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="w-full min-w-[160px] text-right bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 pl-8 text-sm outline-none transition-all duration-200 focus:border-[var(--accent)] flex justify-between items-center gap-2"
        >
          <span className={selectedOptions.length ? 'text-[var(--text-dark)] truncate' : 'text-[var(--muted)]'}>
            {selectedOptions.length
              ? selectedOptions.length === 1
                ? selectedOptions[0].label
                : `${selectedOptions.length} ${itemLabel || 'عنصر'} محددة`
              : placeholder || 'الكل'}
          </span>
          <span className="text-[var(--muted)]">▾</span>
        </button>
        {selectedOptions.length > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onChange([])
              setQuery('')
              setOpen(false)
            }}
            title="مسح الاختيار"
            className="absolute left-2 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--bg-light)] hover:text-[var(--text-dark)] transition-colors"
          >
            ✕
          </button>
        )}
      </div>

      {open && (
        <div className="absolute z-20 mt-1 w-full min-w-[220px] bg-[var(--surface)] border border-[var(--border)] rounded-md shadow-lg overflow-hidden">
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="اكتب للبحث..."
            className="w-full bg-[var(--bg-light)] border-b border-[var(--border)] px-3.5 py-2.5 text-sm text-[var(--text-dark)] outline-none"
          />
          <div className="max-h-56 overflow-y-auto">
            {filtered.length === 0 && (
              <div className="px-3.5 py-2.5 text-sm text-[var(--muted)]">لا يوجد نتائج</div>
            )}
            {filtered.map((opt) => {
              const checked = selectedValues.includes(opt.value)
              return (
                <div
                  key={opt.value}
                  onClick={() => toggle(opt.value)}
                  className={`px-3.5 py-2.5 text-sm cursor-pointer transition-colors flex items-center gap-2 ${
                    checked ? 'bg-[var(--accent)]/10 text-[var(--text-dark)]' : 'text-[var(--text-dark)] hover:bg-[var(--bg-light)]'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded border flex items-center justify-center text-[12px] ${
                      checked ? 'bg-[var(--primary)] border-[var(--primary)] text-white' : 'border-[var(--border)]'
                    }`}
                  >
                    {checked ? '✓' : ''}
                  </span>
                  {opt.label}
                </div>
              )
            })}
          </div>
          {selectedValues.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="w-full text-center text-xs text-[var(--muted)] py-2 border-t border-[var(--border)] hover:bg-[var(--bg-light)]"
            >
              مسح الاختيار
            </button>
          )}
        </div>
      )}
    </div>
  )
}
