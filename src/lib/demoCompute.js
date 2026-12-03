// في النظام الحقيقي القاعدة بتحسب القيم (قيمة التشغيل، الضريبة، الصافي...). في النموذج بنحسبها هنا بنفس المنطق المبسّط.
const n = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0)
const r2 = (x) => Math.round(x * 100) / 100

export function computeOperationValues(it) {
  const t = it.operation_type
  let opv = 0
  if (t === 'تشغيل' || t === 'مياه') opv = it.hours ? n(it.hours) * n(it.hourly_rate_used) : n(it.trip_count) * n(it.cubic_capacity_used || 1) * n(it.meter_price_used)
  const fv = n(it.fuel_liters) * n(it.fuel_price_used)
  const tax = (t === 'تشغيل' || t === 'مياه') && !it.tax_exempt ? r2(opv * 0.01) : 0
  return {
    operation_value: r2(opv), fuel_value: r2(fv), tax_value: tax,
    net_amount: t === 'سولار' ? -r2(fv) : t === 'سلفة' ? -n(it.advance_amount) : r2(opv - tax - fv),
    client_value: (t === 'تشغيل' || t === 'مياه') ? r2(opv * 1.18) : 0,
  }
}

export function computeSupplyValues(it, items) {
  const item = (items || []).find((x) => String(x.id) === String(it.item_id)) || {}
  const price = n(it.price) || n(item.default_price)
  const meters = n(it.trip_count) * n(it.cubic_capacity)
  return { price, total_meters: meters, total_value: r2(meters * price) }
}
