import { useMemo, useState } from 'react'
import { num } from '../../utils/format'
import { aggregateSupplies, capText } from '../../utils/suppliesAggregate'

/**
 * ملخص تقرير الشغل — بيتحسب من نفس العمليات والتوريدات اللي التقرير محمّلها (من غير أي استعلام زيادة).
 *
 *  - ساعات المعدات: العمليات اللي ليها ساعات.
 *  - نقلات المياه والنقلات الأخرى: عمليات «تشغيل» من غير ساعات (بالنقلات والمتر المكعب).
 *  - التوريدات: حسب النوع وحسب العميل (لو مفيش فلتر مورد/معدة).
 */

const TOP = 6

function group(rows, keyFn, nameFn, valFn, extraFn) {
  const map = {}
  rows.forEach((r) => {
    const k = keyFn(r)
    if (!map[k]) map[k] = { key: k, name: nameFn(r), value: 0, trips: 0 }
    map[k].value += valFn(r)
    map[k].trips += extraFn ? extraFn(r) : 0
  })
  return Object.values(map)
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value)
}

function RankCard({ title, sub, rows, unit, note, limit = TOP }) {
  const [open, setOpen] = useState(false)
  if (!rows || rows.length === 0) return null
  const max = rows[0].value || 1
  const rest = rows.length - limit
  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 break-inside-avoid">
      <h4 className="font-bold text-[var(--text-dark)] text-sm">{title}</h4>
      <div className="text-xs text-[var(--muted)] mb-2">{sub}</div>
      {rows.map((r, i) => (
        <div key={r.key} className={`py-2 border-t border-[var(--border)] ${i >= limit ? (open ? 'print:hidden' : 'hidden') : ''}`}>
          <div className="flex justify-between gap-2 text-sm">
            <span className="text-[var(--text-dark)]">{r.name}</span>
            <b className="text-[var(--text-dark)] whitespace-nowrap">{num(r.value)} {unit}</b>
          </div>
          <div className="h-2 rounded-full bg-[var(--bg-light)] mt-1.5">
            <div className="h-2 rounded-full bg-[var(--accent)]" style={{ width: `${Math.max(3, Math.round((r.value / max) * 100))}%` }} />
          </div>
          {note && note(r) && <div className="text-xs text-[var(--muted)] mt-1">{note(r)}</div>}
        </div>
      ))}
      {rest > 0 && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="print:hidden w-full text-xs font-bold text-[var(--accent-text)] pt-2 border-t border-[var(--border)] text-center hover:underline"
        >
          {open ? 'عرض أقل' : `+ ${num(rest, 0)} كمان — اضغط لعرض الكل`}
        </button>
      )}
    </div>
  )
}

function SuppliesClientRows({ c }) {
  const itemRows = Object.values(c.items).sort((a, b) => b.meters - a.meters)
  return (
    <>
      <tr className="bg-[var(--bg-light)]/60">
        <td colSpan={5} className="py-1.5 px-1 text-right font-bold text-[var(--text-dark)]">{c.name}</td>
      </tr>
      {itemRows.map((it) => (
        <tr key={it.id} className="border-b border-[var(--border)]/50">
          <td className="py-1.5 px-1 text-right text-[var(--text-dark)]">{it.name}</td>
          <td className="py-1.5 text-center text-[var(--muted)]">{num(it.supplies)}</td>
          <td className="py-1.5 text-center text-[var(--muted)]">{num(it.trips)}</td>
          <td className="py-1.5 text-center text-[var(--muted)]">{capText(it)}</td>
          <td className="py-1.5 text-center font-semibold text-[var(--text-dark)]">{num(it.meters)}</td>
        </tr>
      ))}
      <tr className="font-bold text-[var(--accent-text)] border-b border-[var(--border)]">
        <td className="py-1.5 px-1 text-right">إجمالي {c.name}</td>
        <td className="py-1.5 text-center">{num(c.supplies)}</td>
        <td className="py-1.5 text-center">{num(c.trips)}</td>
        <td className="py-1.5"></td>
        <td className="py-1.5 text-center">{num(c.meters)}</td>
      </tr>
    </>
  )
}

function Section({ title, sub, children }) {
  return (
    <div className="space-y-2 print:break-inside-avoid">
      <div>
        <h3 className="font-bold text-base text-[var(--text-dark)]">{title}</h3>
        <div className="text-xs text-[var(--muted)]">{sub}</div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 print:grid-cols-3 gap-3 items-start">{children}</div>
    </div>
  )
}

export default function ReportHighlights({ ops, supplies, showSupplies, part = 'all' }) {
  const showTop = part !== 'rest'
  const showRest = part !== 'top'
  const L = part === 'top' ? 3 : undefined
  const m = useMemo(() => {
    const hoursOps = ops.filter((o) => Number(o.hours || 0) > 0)
    const tripOps = ops.filter((o) => !(Number(o.hours || 0) > 0) && (Number(o.trip_count || 0) > 0 || Number(o.total_meters || 0) > 0))
    const cName = (o) => o.clients?.name || 'بدون عميل'
    const sName = (o) => o.suppliers?.name || '—'
    const eName = (o) => o.equipment?.type || '—'
    const cKey = (o) => String(o.client_id ?? 'none')
    const sKey = (o) => String(o.supplier_id ?? 'none')
    const eKey = (o) => String(o.equipment_id ?? 'none')
    const hrs = (o) => Number(o.hours || 0)
    const mtr = (o) => Number(o.total_meters || 0)
    const trp = (o) => Number(o.trip_count || 0)

    const agg = showSupplies ? aggregateSupplies(supplies) : null
    const hoursTotal = hoursOps.reduce((s, o) => s + hrs(o), 0)
    const metersTotal = tripOps.reduce((s, o) => s + mtr(o), 0)

    const hoursBySupplier = group(hoursOps, sKey, sName, hrs)
    const metersByClient = group(tripOps, cKey, cName, mtr, trp)

    const notes = []
    if (hoursBySupplier.length > 1 && hoursTotal > 0 && hoursBySupplier[0].value / hoursTotal >= 0.4) {
      notes.push(`مورد «${hoursBySupplier[0].name}» لوحده شغّل حوالي ${Math.round((hoursBySupplier[0].value / hoursTotal) * 100)}% من ساعات المعدات.`)
    }
    if (metersByClient.length > 1 && metersTotal > 0 && metersByClient[0].value / metersTotal >= 0.4) {
      notes.push(`عميل «${metersByClient[0].name}» لوحده حوالي ${Math.round((metersByClient[0].value / metersTotal) * 100)}% من أمتار النقلات.`)
    }

    return {
      opsCount: ops.length,
      clients: new Set(ops.map(cKey)).size,
      suppliers: new Set(ops.map(sKey)).size,
      equipment: new Set(ops.map(eKey)).size,
      hoursByClient: group(hoursOps, cKey, cName, hrs),
      hoursBySupplier,
      hoursByEquipment: group(hoursOps, eKey, eName, hrs),
      metersByClient,
      metersBySupplier: group(tripOps, sKey, sName, mtr, trp),
      metersByEquipment: group(tripOps, eKey, eName, mtr, trp),
      hasTrips: tripOps.length > 0,
      agg,
      notes,
    }
  }, [ops, supplies, showSupplies])

  if (m.opsCount === 0 && !(m.agg && m.agg.grand.supplies > 0)) return null
  const tripNote = (r) => (r.trips > 0 ? `${num(r.trips, 0)} نقلة` : '')

  return (
    <div className="space-y-5">
      {showTop && <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 text-[var(--text-dark)] leading-relaxed">
        الفترة دي اتسجّل <b>{num(m.opsCount, 0)} عملية تشغيل</b> لـ <b>{num(m.clients, 0)} عميل</b> بـ <b>{num(m.equipment, 0)} معدة</b> من <b>{num(m.suppliers, 0)} مورد</b>
        {m.agg && m.agg.grand.supplies > 0 && (
          <>، ومعاهم <b>{num(m.agg.grand.supplies, 0)} توريد</b> لـ <b>{num(m.agg.clientList.length, 0)} عميل</b></>
        )}
        .
      </div>}

      {m.hoursByClient.length > 0 && (
        <Section title="المعدات والساعات" sub="مين اشتغل بالساعات">
          <RankCard limit={L} title="أكتر العملاء شغلًا" sub="بساعات المعدات" rows={m.hoursByClient} unit="ساعة" />
          <RankCard limit={L} title="أكتر الموردين شغلًا" sub="بساعات المعدات" rows={m.hoursBySupplier} unit="ساعة" />
          <RankCard limit={L} title="أكتر المعدات شغلًا" sub="بالساعات" rows={m.hoursByEquipment} unit="ساعة" />
        </Section>
      )}

      {m.agg && m.agg.grand.supplies > 0 && (
        <Section title="التوريدات" sub="الأنواع والعملاء بالتفصيل">
          <RankCard
            limit={L}
            title="التوريدات حسب النوع"
            sub="نقلات وأمتار لكل نوع"
            rows={m.agg.itemList.map((x) => ({ key: x.id, name: x.name, value: x.meters, supplies: x.supplies, trips: x.trips }))}
            unit="م³"
            note={(r) => `${num(r.trips, 0)} نقلة — ${num(r.supplies, 0)} توريد`}
          />
          <RankCard
            limit={L}
            title="التوريدات حسب العميل"
            sub="بالأمتار"
            rows={m.agg.clientList.map((x) => ({ key: x.id, name: x.name, value: x.meters, supplies: x.supplies, trips: x.trips }))}
            unit="م³"
            note={(r) => `${num(r.trips, 0)} نقلة — ${num(r.supplies, 0)} توريد`}
          />
          <div className={`bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 break-inside-avoid ${part === 'top' ? 'hidden' : ''}`}>
            <h4 className="font-bold text-[var(--text-dark)] text-sm mb-2">ملخص التوريدات</h4>
            {[
              ['عدد التوريدات', num(m.agg.grand.supplies, 0)],
              ['عدد النقلات', num(m.agg.grand.trips, 0)],
              ['إجمالي الأمتار', `${num(m.agg.grand.meters)} م³`],
              ['عملاء اتوردلهم', num(m.agg.clientList.length, 0)],
              ['أنواع التوريد', num(m.agg.itemList.length, 0)],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between text-sm py-2 border-t border-[var(--border)]">
                <span>{label}</span>
                <b>{value}</b>
              </div>
            ))}
          </div>
        </Section>
      )}

      {showRest && m.agg && m.agg.grand.supplies > 0 && (
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 overflow-x-auto">
          <h4 className="font-bold text-[var(--text-dark)] text-sm mb-1">جدول التوريدات بالتفصيل (عميل × نوع)</h4>
          <p className="text-[13px] text-[var(--muted)] mb-3">نفس جدول تقرير التوريدات: إجمالي م³ = عدد النقلات × سعة النقلة.</p>
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] text-[var(--muted)] text-xs">
                <th className="py-2 text-right font-semibold">العميل / النوع</th>
                <th className="py-2 font-semibold">عدد التوريدات</th>
                <th className="py-2 font-semibold">النقلات</th>
                <th className="py-2 font-semibold">سعة النقلة (م³)</th>
                <th className="py-2 font-semibold">إجمالي م³</th>
              </tr>
            </thead>
            <tbody>
              {m.agg.clientList.map((c) => (
                <SuppliesClientRows key={c.id} c={c} />
              ))}
              <tr className="border-t-2 border-[var(--border)] font-extrabold bg-[var(--bg-light)]">
                <td className="py-2 text-right">الإجمالي العام</td>
                <td className="py-2 text-center">{num(m.agg.grand.supplies)}</td>
                <td className="py-2 text-center">{num(m.agg.grand.trips)}</td>
                <td className="py-2"></td>
                <td className="py-2 text-center">{num(m.agg.grand.meters)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {m.hasTrips && (
        <Section title="نقلات المياه والنقلات الأخرى" sub="العملاء والموردين والسيارات (بالأمتار)">
          <RankCard limit={L} title="النقلات حسب العميل" sub="بالأمتار" rows={m.metersByClient} unit="م³" note={tripNote} />
          <RankCard limit={L} title="موردين المياه والنقلات" sub="بالأمتار" rows={m.metersBySupplier} unit="م³" note={tripNote} />
          <RankCard limit={L} title="النقلات حسب السيارة" sub="بالأمتار" rows={m.metersByEquipment} unit="م³" note={tripNote} />
        </Section>
      )}

      {showTop && m.notes.length > 0 && (
        <div className="bg-[var(--surface)] border border-[var(--border)] border-r-4 border-r-[var(--accent)] rounded-xl p-4 break-inside-avoid">
          <h4 className="font-bold text-[var(--text-dark)] text-sm mb-1">ملاحظات</h4>
          {m.notes.map((t) => (
            <div key={t} className="text-sm py-1 text-[var(--text-dark)]">{t}</div>
          ))}
        </div>
      )}
    </div>
  )
}
