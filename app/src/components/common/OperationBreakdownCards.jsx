import { useState } from 'react'

/**
 * كروت صغيرة تحت إجماليات السجل:
 *  - حسب المعدة: لما العمليات المعروضة فيها معدتين أو أكتر → كارت لكل معدة (ساعاتها / نقلاتها) + كارت الإجمالي.
 *  - حسب الوجهة: لما النقلات رايحة لأكتر من وجهة → كارت لكل وجهة (نقلاتها وأمتارها) + كارت الإجمالي.
 * بيظهروا بس لما تفلتر (على مورد أو معدة) عشان مايبقاش زحمة، ولو مفيش غير معدة أو وجهة واحدة مبيظهرش حاجة (الإجماليات اللي فوق كفاية).
 */

const card = 'px-4 py-2.5 rounded-md bg-[var(--bg-light)] border border-[var(--border)]'
const totalCard = 'px-4 py-2.5 rounded-md bg-[var(--accent)]/10 border border-[var(--accent)]/30'
const fmt = (n) => Number(n).toLocaleString('en-US')

function Group({ title, items, limit, renderValue, total }) {
  const [open, setOpen] = useState(false)
  const shown = open ? items : items.slice(0, limit)
  return (
    <div className="mt-3">
      <div className="text-[var(--muted)] text-xs font-semibold mb-2">{title}</div>
      <div className="flex flex-wrap gap-3">
        {shown.map((x) => (
          <div key={x.key} className={card}>
            <span className="text-[var(--muted)] text-xs">{x.name}: </span>
            <span className="text-[var(--text-dark)] font-bold text-sm">{renderValue(x)}</span>
          </div>
        ))}
        <div className={totalCard}>
          <span className="text-[var(--accent-text)] text-xs">الإجمالي: </span>
          <span className="text-[var(--text-dark)] font-bold text-sm">{total}</span>
        </div>
      </div>
      {items.length > limit && (
        <button type="button" onClick={() => setOpen((v) => !v)} className="print:hidden mt-2 text-xs font-bold text-[var(--accent-text)] hover:underline">
          {open ? 'عرض أقل' : `+ ${fmt(items.length - limit)} كمان — اضغط لعرض الكل`}
        </button>
      )}
    </div>
  )
}

export default function OperationBreakdownCards({ operations, equipmentName, showEquipment = true, showRoutes = true, limit = 8, className = 'px-6 pb-4' }) {
  const work = operations.filter((op) => op.operation_type === 'تشغيل' && op.is_active !== false)
  const meters = (op) => Number(op.total_meters) || (Number(op.trip_count) || 0) * (Number(op.cubic_capacity_used) || 0)

  // حسب المعدة
  const eqMap = {}
  work.forEach((op) => {
    if (op.equipment_id == null) return
    if (!eqMap[op.equipment_id]) eqMap[op.equipment_id] = { key: op.equipment_id, name: equipmentName(op), hours: 0, trips: 0 }
    eqMap[op.equipment_id].hours += Number(op.hours) || 0
    eqMap[op.equipment_id].trips += Number(op.trip_count) || 0
  })
  const eqList = Object.values(eqMap).sort((a, b) => b.hours - a.hours || b.trips - a.trips)
  const eqValue = (x) => [x.hours > 0 ? `${fmt(x.hours)} ساعة` : '', x.trips > 0 ? `${fmt(x.trips)} نقلة` : ''].filter(Boolean).join(' — ') || '—'
  const eqTotalHours = eqList.reduce((s, x) => s + x.hours, 0)
  const eqTotalTrips = eqList.reduce((s, x) => s + x.trips, 0)
  const eqTotal = eqValue({ hours: eqTotalHours, trips: eqTotalTrips })

  // حسب الوجهة
  const rtMap = {}
  work.forEach((op) => {
    const t = Number(op.trip_count) || 0
    if (t <= 0) return
    const name = op.haul_routes?.name || 'بدون وجهة'
    if (!rtMap[name]) rtMap[name] = { key: name, name, trips: 0, meters: 0 }
    rtMap[name].trips += t
    rtMap[name].meters += meters(op)
  })
  const rtList = Object.values(rtMap).sort((a, b) => b.trips - a.trips)
  const rtValue = (x) => `${fmt(x.trips)} نقلة${x.meters > 0 ? ` — ${fmt(x.meters)} م³` : ''}`
  const rtTotal = rtValue({ trips: rtList.reduce((s, x) => s + x.trips, 0), meters: rtList.reduce((s, x) => s + x.meters, 0) })

  const showEq = showEquipment && eqList.length >= 2
  const showRt = showRoutes && rtList.length >= 2
  if (!showEq && !showRt) return null

  return (
    <div className={`${className} print:break-inside-avoid`}>
      {showEq && <Group title="حسب المعدة" items={eqList} limit={limit} renderValue={eqValue} total={eqTotal} />}
      {showRt && <Group title="حسب الوجهة" items={rtList} limit={limit} renderValue={rtValue} total={rtTotal} />}
    </div>
  )
}
