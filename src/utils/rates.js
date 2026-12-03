// أسعار الساعة: السعر الفعلي عادةً «سعر اليوم ÷ 7 ساعات» (زي 6100/7 = 871.428571…)، فلازم يتخزّن بدقة مش بقرشين.
// parseRate: بيقبل رقم عادي (871.43) أو قسمة زي الإكسيل (6100/7 أو =6100/7) وبيرجّع رقم بدقة 8 خانات عشرية، أو NaN لو الكتابة مش مفهومة.
export function parseRate(input) {
  if (input === null || input === undefined) return NaN
  const s = String(input)
    .trim()
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/٫/g, '.')
    .replace(/,/g, '.')
    .replace(/^=/, '')
    .replace(/\s+/g, '')
  if (s === '') return NaN
  let v
  const frac = s.match(/^(\d+(?:\.\d+)?)[/÷](\d+(?:\.\d+)?)$/)
  if (frac) {
    const d = Number(frac[2])
    if (!d) return NaN
    v = Number(frac[1]) / d
  } else if (/^\d+(?:\.\d+)?$/.test(s)) {
    v = Number(s)
  } else {
    return NaN
  }
  return Math.round(v * 1e8) / 1e8
}

// عرض السعر للمستخدم: لحد قرشين (السعر الدقيق مخزّن، بس العرض بيبقى مقروء — 871.42857143 بيظهر 871.43)
export function fmtRate(n) {
  if (n === null || n === undefined || n === '') return '—'
  const x = Number(n)
  return Number.isFinite(x) ? String(Math.round(x * 100) / 100) : '—'
}
