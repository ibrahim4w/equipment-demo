import { localDate, daysAgo, monthStart } from './dates'

// أزرار الفترات الجاهزة — نفس القايمة ونفس الحساب في كل التقارير.
// «الأسبوع اللي فات» = من السبت للجمعة اللي قبل الأسبوع الحالي.
export const PERIOD_PRESETS = [
  ['today', 'النهارده'],
  ['week', 'آخر 7 أيام'],
  ['lastWeek', 'الأسبوع اللي فات'],
  ['month', 'الشهر ده'],
  ['lastMonth', 'الشهر اللي فات'],
  ['year', 'السنة دي'],
]

export function presetLabel(key) {
  return PERIOD_PRESETS.find((p) => p[0] === key)?.[1] || ''
}

export function presetRange(key) {
  const today = localDate()
  if (key === 'today') return [today, today]
  if (key === 'week') return [daysAgo(6), today]
  if (key === 'lastWeek') {
    const d = new Date()
    const sinceSaturday = (d.getDay() + 1) % 7 // السبت = 0
    const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - sinceSaturday - 7)
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6)
    return [localDate(start), localDate(end)]
  }
  if (key === 'month') return [monthStart(), today]
  if (key === 'lastMonth') {
    const d = new Date()
    return [localDate(new Date(d.getFullYear(), d.getMonth() - 1, 1)), localDate(new Date(d.getFullYear(), d.getMonth(), 0))]
  }
  return [`${new Date().getFullYear()}-01-01`, today]
}
