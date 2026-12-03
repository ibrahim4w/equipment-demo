import { localDate } from '../../utils/dates.js'

export const DASHBOARD_PRESETS = { lastWeek: 'الأسبوع اللي فات', today: 'اليوم', week: 'آخر 7 أيام', month: 'الشهر ده' }

export function dashboardRange(preset, today = localDate()) {
  const end = new Date(`${today}T12:00:00`)
  const start = new Date(end)
  if (preset === 'lastWeek') {
    // Saturday starts the recording week. Always show the last complete work week.
    start.setDate(start.getDate() - (start.getDay() + 1) % 7 - 7)
    end.setTime(start.getTime())
    end.setDate(end.getDate() + 6)
  }
  if (preset === 'week') start.setDate(start.getDate() - 6)
  if (preset === 'month') start.setDate(1)
  const days = Math.round((end - start) / 86400000) + 1
  const previousEnd = new Date(start)
  previousEnd.setDate(previousEnd.getDate() - 1)
  const previousStart = new Date(previousEnd)
  previousStart.setDate(previousStart.getDate() - days + 1)
  return { from: localDate(start), to: localDate(end), previousFrom: localDate(previousStart), previousTo: localDate(previousEnd), days }
}

export function summarize(operations, supplies, from, to) {
  const ops = operations.filter(o => o.operation_date >= from && o.operation_date <= to)
  const deliveries = supplies.filter(s => s.supply_date >= from && s.supply_date <= to)
  const sum = key => ops.reduce((total, row) => total + Number(row[key] || 0), 0)
  const groups = new Map()
  const daily = new Map()
  for (let date = new Date(`${from}T12:00:00`); localDate(date) <= to; date.setDate(date.getDate() + 1)) daily.set(localDate(date), 0)
  ops.forEach(o => {
    daily.set(o.operation_date, (daily.get(o.operation_date) || 0) + 1)
    if (o.supplier_id == null) return
    const group = groups.get(o.supplier_id) || { id: o.supplier_id, name: o.suppliers?.name || 'مورد بدون اسم', count: 0, hours: 0, fuel: 0, payments: 0 }
    group.count += 1
    group.hours += Number(o.hours || 0)
    group.fuel += Number(o.fuel_liters || 0)
    group.payments += Number(o.advance_amount || 0)
    groups.set(o.supplier_id, group)
  })
  return {
    count: ops.length, net: sum('net_amount'), hours: sum('hours'), fuel: sum('fuel_liters'), payments: sum('advance_amount'),
    trips: sum('trip_count'), water: ops.reduce((n, o) => n + Number(o.trip_count || 0) * Number(o.cubic_capacity_used || 0), 0),
    supplies: deliveries.reduce((n, s) => n + Number(s.total_meters || 0), 0), supplyCount: deliveries.length,
    suppliers: [...groups.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ar')),
    days: [...daily].map(([date, count]) => ({ date, count })),
    types: ['تشغيل', 'سولار', 'سلفة'].map(type => ({ type, count: ops.filter(o => o.operation_type === type).length })),
  }
}

export function changeLabel(current, previous) {
  if (!previous) return current ? 'نشاط جديد في الفترة' : 'لا تغيير'
  const change = (current - previous) / previous * 100
  return `${change > 0 ? '+' : ''}${change.toLocaleString('en-US', { maximumFractionDigits: 1 })}% عن الفترة السابقة`
}

// سلسلة يومية لمؤشر واحد: [{date, value}] لكل أيام الفترة، واليوم الفاضي = 0.
// دالة عرض فقط (للخط الصغير والحركة المالية) — مابتغيّرش أي رقم من summarize.
export function dailySeries(rows, from, to, key, dateKey = 'operation_date') {
  const daily = new Map()
  for (let date = new Date(`${from}T12:00:00`); localDate(date) <= to; date.setDate(date.getDate() + 1)) daily.set(localDate(date), 0)
  rows.forEach(row => {
    const day = row[dateKey]
    if (!daily.has(day)) return
    daily.set(day, daily.get(day) + Number(row[key] || 0))
  })
  return [...daily].map(([date, value]) => ({ date, value }))
}

// آخر n يوم لحد النهارده (شامل النهارده) — لرسم الحركة المالية.
export function lastDays(n, today = localDate()) {
  const end = new Date(`${today}T12:00:00`)
  const start = new Date(end)
  start.setDate(start.getDate() - (n - 1))
  return { from: localDate(start), to: localDate(end) }
}

// نسبة التغيّر عن الفترة السابقة كرقم (null لو مفيش فترة سابقة).
export function changePct(current, previous) {
  if (!previous) return null
  return (current - previous) / previous * 100
}
