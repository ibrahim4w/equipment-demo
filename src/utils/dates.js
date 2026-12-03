// تواريخ بالتوقيت المحلي للجهاز (مش UTC).
// toISOString() بترجع تاريخ UTC، ففي مصر بين 12 بالليل و3 الفجر بتدّي تاريخ إمبارح،
// وأول الشهر بيطلع آخر يوم من الشهر اللي فات — عشان كده كل التواريخ لازم تعدّي من هنا.

export function localDate(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// أول يوم في شهر التاريخ ده (بالتوقيت المحلي)
export function monthStart(d = new Date()) {
  return localDate(new Date(d.getFullYear(), d.getMonth(), 1))
}

// نفس اليوم من n شهور فاتت (بالتوقيت المحلي). لو اليوم مش موجود في الشهر ده (31 مثلًا)
// بناخد آخر يوم في الشهر بدل ما يعدّي على الشهر اللي بعده.
export function monthsAgo(n, d = new Date()) {
  const lastDay = new Date(d.getFullYear(), d.getMonth() - n + 1, 0).getDate()
  return localDate(new Date(d.getFullYear(), d.getMonth() - n, Math.min(d.getDate(), lastDay)))
}

export function daysAgo(n, d = new Date()) {
  const x = new Date(d)
  x.setDate(x.getDate() - n)
  return localDate(x)
}

// 2026-08-22 -> 22/08/2026
export function fmtDate(iso) {
  if (!iso) return ''
  const [y, m, d] = String(iso).slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

// تاريخ لحظة معيّنة (ISO من القاعدة) بتوقيت القاهرة، بصيغة 2026-08-22.
// ضروري لأن created_at بيرجع بتوقيت UTC: تعديل اتسجّل بعد 12 بالليل بتوقيت مصر كان بيتحسب على اليوم اللي قبله.
export function dateInCairo(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' })
}

// تاريخ ووقت لحظة معيّنة (ISO من القاعدة) بتوقيت القاهرة، أرقام لاتينية زي باقي النظام: 22/08/2026, 14:35
export function fmtDateTime(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', hour12: false, dateStyle: 'short', timeStyle: 'short' })
}
