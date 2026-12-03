import { num } from './format'

/**
 * تجميع صفوف التوريدات: عميل ← نوع، وإجمالي حسب النوع، وإجمالي عام.
 * rows: صفوف من جدول supplies (client_id, item_id, trip_count, cubic_capacity, total_meters, clients{name}, supply_items{name})
 * بيرجّع { clientList, itemList, grand } — نفس الحساب في تقرير التوريدات وتقرير الشغل.
 */
export function aggregateSupplies(rows) {
  const clients = {}
  const items = {}
  let grand = { supplies: 0, trips: 0, meters: 0 }
  rows.forEach((s) => {
    const cid = s.client_id
    const iid = s.item_id
    const trips = Number(s.trip_count || 0)
    const meters = Number(s.total_meters || 0)
    const cap = Number(s.cubic_capacity || 0)
    if (!clients[cid]) clients[cid] = { id: cid, name: s.clients?.name || '—', items: {}, supplies: 0, trips: 0, meters: 0 }
    const c = clients[cid]
    if (!c.items[iid]) c.items[iid] = { id: iid, name: s.supply_items?.name || '—', supplies: 0, trips: 0, meters: 0, capMin: Infinity, capMax: 0 }
    const it = c.items[iid]
    it.supplies += 1
    it.trips += trips
    it.meters += meters
    if (cap > 0) {
      it.capMin = Math.min(it.capMin, cap)
      it.capMax = Math.max(it.capMax, cap)
    }
    c.supplies += 1
    c.trips += trips
    c.meters += meters
    if (!items[iid]) items[iid] = { id: iid, name: s.supply_items?.name || '—', supplies: 0, trips: 0, meters: 0 }
    items[iid].supplies += 1
    items[iid].trips += trips
    items[iid].meters += meters
    grand = { supplies: grand.supplies + 1, trips: grand.trips + trips, meters: grand.meters + meters }
  })
  return {
    clientList: Object.values(clients).sort((a, b) => b.meters - a.meters),
    itemList: Object.values(items).sort((a, b) => b.meters - a.meters),
    grand,
  }
}

// سعة النقلة: رقم واحد لو كل النقلات بنفس السعة، أو «من – إلى» لو مختلفة
export const capText = (it) => (it.capMax === 0 ? '—' : it.capMin === it.capMax ? num(it.capMax) : `${num(it.capMin)} – ${num(it.capMax)}`)
