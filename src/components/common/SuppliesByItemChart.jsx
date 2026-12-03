import { num } from '../../utils/format'

/**
 * أعمدة «التوريدات حسب النوع» — كانت مكررة في لوحة الإدارة وتقرير التوريدات.
 * items: [{ id, name, meters, supplies, trips }]
 */
export default function SuppliesByItemChart({ items }) {
  const max = Math.max(1, ...items.map((i) => Number(i.meters)))
  return (
    <div className="space-y-2">
      {items.map((i) => (
        <div key={i.id} className="flex flex-wrap sm:flex-nowrap items-center gap-3 text-sm">
          <span className="w-28 sm:w-40 shrink-0 text-[var(--text-dark)] font-medium">{i.name}</span>
          <span className="flex-1 h-3 rounded bg-[var(--bg-light)] overflow-hidden">
            <span className="block h-3 rounded bg-[var(--primary)]" style={{ width: `${(Number(i.meters) / max) * 100}%` }} />
          </span>
          <span className="w-full sm:w-48 shrink-0 text-[var(--muted)] text-xs text-left">
            {num(i.meters)} م³ — {num(i.supplies, 0)} توريد / {num(i.trips, 0)} نقلة
          </span>
        </div>
      ))}
    </div>
  )
}
