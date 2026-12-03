import SearchableMultiSelect from './SearchableMultiSelect'

/**
 * صف فلاتر كشوف الحسابات: كل فلتر اختيار متعدد، والفلاتر بتتجمّع مع بعض.
 * filters = [{ label, options, values, onChange, placeholder, itemLabel }]
 * note: سطر توضيح بيظهر تحت الفلاتر (على الشاشة وفي الطباعة) لما فلتر يكون شغّال.
 */
export default function StatementFilters({ filters, onClear, note }) {
  const active = filters.some((f) => f.values.length > 0)
  return (
    <div className="print:hidden mb-4">
      <div className="flex flex-wrap gap-4 items-end">
        {filters.map((f) => (
          <div key={f.label} className="min-w-[190px]">
            <SearchableMultiSelect
              label={f.label}
              options={f.options}
              values={f.values}
              onChange={f.onChange}
              placeholder={f.placeholder}
              itemLabel={f.itemLabel}
            />
          </div>
        ))}
        {active && (
          <button type="button" onClick={onClear} className="text-sm text-[var(--accent-text)] font-semibold hover:underline pb-2">
            مسح الفلاتر
          </button>
        )}
      </div>
      {active && note && <p className="text-xs text-[var(--muted)] mt-2 leading-relaxed">{note}</p>}
    </div>
  )
}

/** سطر الفلتر المختار — بيظهر في الورقة المطبوعة (والشاشة) عشان اللي بيقرأ الكشف يعرف إنه مفلتر. */
export function ActiveFiltersLine({ parts, note }) {
  const shown = parts.filter((p) => p.values.length > 0)
  if (shown.length === 0) return null
  return (
    <div className="mb-3 text-xs text-[var(--text-dark)] border border-[var(--border)] rounded-md bg-[var(--bg-light)] px-3 py-2 leading-relaxed">
      <b>الكشف مفلتر:</b> {shown.map((p) => `${p.label}: ${p.names.join('، ')}`).join(' — ')}
      {note && <div className="text-[var(--muted)] mt-1">{note}</div>}
    </div>
  )
}
