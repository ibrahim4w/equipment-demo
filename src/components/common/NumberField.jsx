export default function NumberField({ label, value, onChange, ...rest }) {
  function handleChange(e) {
    const val = e.target.value
    if (val === '' || /^\d*\.?\d*$/.test(val)) {
      onChange(val)
    }
  }

  return (
    <div>
      {label && (
        <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">{label}</label>
      )}
      <input
        type="text"
        inputMode="decimal"
        value={value}
        onChange={handleChange}
        className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-3 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/25"
        {...rest}
      />
    </div>
  )
}