// علامة صغيرة جنب اسم المعدة: «بالمتر» أو «باليومية» (للمعدات اللي بتشتغل بالطريقتين). عرض بس.
export default function BasisTag({ label }) {
  if (!label) return null
  return (
    <span className="inline-block mx-1.5 align-middle text-[12px] font-semibold px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--bg-light)] text-[var(--muted)] whitespace-nowrap">
      {label}
    </span>
  )
}
