/**
 * حسابات مستخلص العميل — دوال صافية (من غير React ولا قاعدة بيانات) عشان تتختبر لوحدها.
 *
 * القواعد (مطابقة للورقتين اللي بتتسلم للشركات):
 *  - كل بند: سابق + حالي = الإجمالي (كميات).
 *      سابق = الكميات اليدوية + كل العمليات قبل بداية الفترة
 *      حالي = عمليات الفترة (من - إلى)
 *  - القيمة = الكمية × الفئة، والفئة بتتحدد بتاريخ كل عملية (تاريخ السريان):
 *      لو السعر اتغيّر من تاريخ قديم، الكميات من التاريخ ده بتتسعّر بالسعر الجديد والأقدم بالقديم.
 *  - المعدات:  المجموع = (رصيد سابق بالفلوس) + قيم البنود
 *              الصافي = المجموع + ض.ق.م − خ.ض   (الاتنين نسبة من المجموع)
 *  - التوريدات: الصافي = المجموع − خصم ضريبي (بدون ض.ق.م)
 *  - نسب الضرائب بتتاخد وقت نهاية الفترة (حسب تاريخ السريان).
 */

export function round2(n) {
  const x = Number(n) || 0
  return Math.round((x + Math.sign(x) * 1e-9) * 100) / 100
}

function roundQty(n) {
  return Math.round((Number(n) || 0) * 10000) / 10000
}

const sum = (arr) => arr.reduce((a, b) => a + b, 0)

/**
 * السعر السارِي في تاريخ معيّن. list مرتبة تصاعديًا بـ effective_from.
 * لو التاريخ أقدم من أول سعر (أو مفيش تاريخ) بنرجّع أقدم سعر بدل ما الكمية تتسعّر بصفر.
 */
export function priceAt(list, date) {
  if (!list || list.length === 0) return null
  let found = null
  if (date) {
    for (const p of list) {
      if (p.effective_from <= date) found = p
      else break
    }
  }
  return Number((found || list[0]).price)
}

/** نسبة الضريبة السارية في تاريخ معيّن (0 لو مفيش). */
export function rateAt(taxRows, taxKey, date) {
  const list = (taxRows || [])
    .filter((t) => t.tax_key === taxKey)
    .sort((a, b) => (a.effective_from < b.effective_from ? -1 : 1))
  if (list.length === 0) return 0
  let found = null
  for (const t of list) {
    if (t.effective_from <= date) found = t
    else break
  }
  return Number((found || list[0]).rate)
}

/**
 * بيبني صفوف المستخلص.
 * @param ops        [{ key, qty, date }]                 عمليات/توريدات العميل (كل التاريخ)
 * @param openings   [{ key, quantity, as_of_date }]       كميات سابقة يدوية
 * @param prices     Map<key, [{effective_from, price}]>   أسعار العميل مرتبة تصاعديًا
 * @param lines      Map<key, { label, unit }>             بيانات عرض كل بند
 */
export function buildRows({ ops, openings, prices, lines, fromDate, toDate, priced, includePricedEmpty }) {
  const map = new Map()

  function ensure(key) {
    if (!map.has(key)) {
      const meta = lines.get(key) || { label: String(key), unit: '' }
      map.set(key, {
        key,
        label: meta.label,
        unit: meta.unit,
        previous: 0,
        current: 0,
        valuePrev: 0,
        valueCur: 0,
        usedPrices: new Set(),
      })
    }
    return map.get(key)
  }

  for (const o of ops) {
    if (o.date > toDate) continue
    const qty = Number(o.qty) || 0
    if (qty === 0) continue
    const r = ensure(o.key)
    const price = priced ? priceAt(prices.get(o.key), o.date) : null
    if (o.date < fromDate) {
      r.previous += qty
      if (priced) r.valuePrev += qty * (price ?? 0)
    } else {
      r.current += qty
      if (priced) r.valueCur += qty * (price ?? 0)
    }
    if (priced && price != null) r.usedPrices.add(price)
  }

  for (const o of openings) {
    const qty = Number(o.quantity) || 0
    if (qty === 0) continue
    const r = ensure(o.key)
    r.previous += qty
    if (priced) {
      const price = priceAt(prices.get(o.key), o.as_of_date || null)
      r.valuePrev += qty * (price ?? 0)
      if (price != null) r.usedPrices.add(price)
    }
  }

  if (priced && includePricedEmpty) {
    for (const key of prices.keys()) {
      if (lines.has(key)) ensure(key)
    }
  }

  const rows = []
  for (const r of map.values()) {
    const list = prices.get(r.key)
    const previous = roundQty(r.previous)
    const current = roundQty(r.current)
    const total = roundQty(previous + current)
    const hasPrice = !!(list && list.length)
    if (total === 0 && !(priced && includePricedEmpty && hasPrice)) continue
    rows.push({
      key: r.key,
      label: r.label,
      unit: r.unit,
      previous,
      current,
      total,
      price: priced && hasPrice ? priceAt(list, toDate) : null,
      valueCurrent: priced ? round2(r.valueCur) : null,
      valueTotal: priced ? round2(r.valuePrev + r.valueCur) : null,
      missingPrice: priced && !hasPrice && total !== 0,
      mixedPrices: r.usedPrices.size > 1,
      history: list || [],
    })
  }

  rows.sort((a, b) => a.label.localeCompare(b.label, 'ar'))
  return rows
}

/**
 * الإجماليات والضرائب بالتفصيل.
 * @param kind          'equipment' | 'supply'
 * @param openingMoney  الرصيد السابق بالفلوس (بيدخل في عمود الإجمالي بس)
 * @param rates         { vat, withholding } نسب مئوية
 */
export function computeTotals({ kind, rows, openingMoney, rates }) {
  const money = round2(openingMoney || 0)
  const subCur = round2(sum(rows.map((r) => r.valueCurrent || 0)))
  const subTot = round2(sum(rows.map((r) => r.valueTotal || 0)) + money)

  const vatRate = kind === 'equipment' ? Number(rates.vat) || 0 : 0
  const whRate = Number(rates.withholding) || 0

  const vat = kind === 'equipment' ? { rate: vatRate, current: round2((subCur * vatRate) / 100), total: round2((subTot * vatRate) / 100) } : null
  const wh = { rate: whRate, current: round2((subCur * whRate) / 100), total: round2((subTot * whRate) / 100) }

  return {
    openingMoney: money,
    subtotal: { current: subCur, total: subTot },
    vat,
    withholding: wh,
    net: {
      current: round2(subCur + (vat ? vat.current : 0) - wh.current),
      total: round2(subTot + (vat ? vat.total : 0) - wh.total),
    },
  }
}
