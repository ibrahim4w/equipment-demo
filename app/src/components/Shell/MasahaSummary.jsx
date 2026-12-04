import MasahaIcon from './MasahaIcon'

// كارت الملخص: بيعرض بس الصفوف اللي ليها قيمة فعلية.
// لو مفيش غير التاريخ (يعني لسه مفيش بيانات)، بيعرض حالة فاضية مفهومة بدل صفوف شرطات (—).
export default function MasahaSummary({ title = 'ملخص الحركة', items = [], note }) {
  const filled = items.filter(([, value]) => {
    const v = value == null ? '' : String(value).trim()
    return v && v !== '—'
  })
  const empty = filled.length <= 1
  return (
    <aside className="masaha-summary">
      <h3><MasahaIcon name="file" />{title}</h3>
      {empty ? (
        <>
          {filled.length === 1 && (
            <dl>{filled.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          )}
          <div className="masaha-summary-empty">
            <MasahaIcon name="list" />
            <b>الملخص لسه فاضي</b>
            <p>كمّل بيانات الحركة (المورد، المعدة، الكمية) وهو هيتبني هنا لوحده.</p>
          </div>
        </>
      ) : (
        <dl>{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl>
      )}
      {note && <p>{note}</p>}
    </aside>
  )
}

export function MasahaStats({ items = [] }) {
  return <div className="masaha-stats">{items.map(([label, value, unit], i) => <article key={label}><span className={'masaha-stat-icon c' + i}><MasahaIcon name={['chart', 'clock', 'drop', 'wallet'][i % 4]} /></span><div><span>{label}</span><strong><bdi>{value}</bdi><small>{unit}</small></strong></div></article>)}</div>
}
