// خانة إدخال مبلغ بتعرض فواصل آلاف أثناء الكتابة (زي 12,000) عشان يبقى سهل تتابع
// كام رقم كتبت، لكن القيمة المخزّنة (value/onChange) بتفضل رقم نضيف من غير فواصل
// عشان الحفظ والحسابات تشتغل عادي.
export default function CurrencyField({ label, value, onChange, ...rest }) {
  function handleChange(e) {
    const raw = e.target.value.replace(/,/g, '')
    if (raw === '' || /^\d*\.?\d*$/.test(raw)) {
      onChange(raw)
    }
  }

  function displayValue() {
    if (value === '' || value === null || value === undefined) return ''
    const [intPart, decPart] = String(value).split('.')
    const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    return decPart !== undefined ? `${formattedInt}.${decPart}` : formattedInt
  }

  return (
    <div>
      {label && (
        <label className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">{label}</label>
      )}
      <input
        type="text"
        inputMode="decimal"
        value={displayValue()}
        onChange={handleChange}
        className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-3 text-[var(--text-dark)] text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/25"
        {...rest}
      />
    </div>
  )
}
