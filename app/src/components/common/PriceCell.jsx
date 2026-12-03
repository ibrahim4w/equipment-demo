import { fmtRate } from '../../utils/rates'

/**
 * عرض سعر العملية. لو السعر اتعدّل بأثر رجعي (price_before_change مختلف عن الحالي)
 * بيظهر القديم مشطوب وجنبه الجديد، مثلاً: ~~16~~ 17 ج/م³
 */
export default function PriceCell({ current, before, unit }) {
  if (current == null) return <>—</>
  const cur = Number(current)
  const changed = before != null && Number.isFinite(Number(before)) && Number(before) !== cur
  return (
    <span className="whitespace-nowrap">
      {changed && (
        <s className="text-[var(--muted)] opacity-70 ml-1.5" title="السعر قبل التعديل بأثر رجعي">
          {fmtRate(before)}
        </s>
      )}
      <span className={changed ? 'font-bold text-[var(--text-dark)]' : ''}>{fmtRate(cur)}</span>
      {unit ? ` ${unit}` : ''}
    </span>
  )
}
