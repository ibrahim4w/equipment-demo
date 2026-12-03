import { fmtDate } from '../../../utils/dates'

const nf = (min, max) => new Intl.NumberFormat('en-US', { minimumFractionDigits: min, maximumFractionDigits: max })
const money = nf(2, 2)
const qtyFmt = nf(0, 2)
const priceFmt = nf(2, 4)

export const fmtMoney = (n) => money.format(Number(n) || 0)
export const fmtQty = (n) => qtyFmt.format(Number(n) || 0)
export const fmtPrice = (n) => priceFmt.format(Number(n) || 0)

/**
 * ورقة المستخلص (للطباعة A4 عرضي). بتتعرض في الشاشة كمعاينة وبتتطبع زي ما هي.
 * كل الأرقام جاية جاهزة من extractCalc — الملف ده عرض بس.
 */
export default function ExtractSheet({
  kind, // 'equipment' | 'supply'
  clientName,
  priced,
  rows,
  totals,
  openingMoneyLabel,
  fromDate,
  toDate,
  number,
  note,
  companyName,
  ownerName,
  logoUrl,
}) {
  const isEquipment = kind === 'equipment'
  const kindLabel = isEquipment ? 'معدات' : 'توريدات'
  const colCount = priced ? 9 : 6
  const mixedRows = rows.filter((r) => r.mixedPrices)

  return (
    <div className="print-area xs-page" dir="rtl">
      <style>{CSS}</style>

      <div className="xs-top">
        <div className="xs-brand">
          {logoUrl ? (
            <div className="xs-brand-logo">
              <img src={logoUrl} alt="" className="xs-logo" />
              {ownerName ? <div className="xs-owner">{ownerName}</div> : null}
            </div>
          ) : (
            <>
              <svg viewBox="0 0 48 48" width="46" height="46" aria-hidden="true">
                <rect x="6" y="14" width="12" height="28" fill="#374151" />
                <rect x="20" y="4" width="12" height="38" fill="#64748B" />
                <rect x="34" y="20" width="9" height="22" fill="#B59F6B" />
                <rect x="4" y="42" width="40" height="3" fill="#374151" />
              </svg>
              <div className="xs-brand-text">
                <div className="xs-company">{companyName || 'شركة النموذج للمقاولات'}</div>
                {ownerName ? <div className="xs-owner">{ownerName}</div> : null}
              </div>
            </>
          )}
        </div>

        <div className="xs-title">
          <div className="xs-title-main">
            {priced ? 'مستخلص جاري' : 'مستخلص كميات'}
            {number ? ` رقم (${number})` : ''} — {kindLabel}
          </div>
          <div className="xs-title-sub">
            عن الفترة من <b>{fmtDate(fromDate)}</b> إلى <b>{fmtDate(toDate)}</b>
          </div>
        </div>
      </div>

      <div className="xs-to">
        <div>
          السادة / <b>{clientName}</b>
        </div>
        <div className="xs-greet">تحية طيبة وبعد ،،،</div>
      </div>

      {note ? <div className="xs-note">{note}</div> : null}

      <table className="xs-table">
        <thead>
          <tr>
            <th style={{ width: '4%' }}>م</th>
            <th style={{ width: priced ? '24%' : '38%' }}>بيان الأعمال</th>
            <th style={{ width: '8%' }}>الوحدة</th>
            <th>سابق</th>
            <th>حالي</th>
            <th>الإجمالي</th>
            {priced && <th>الفئة</th>}
            {priced && <th>قيمة الحالي</th>}
            {priced && <th>قيمة الإجمالي</th>}
          </tr>
        </thead>
        <tbody>
          {priced && totals && totals.openingMoney !== 0 && (
            <tr className="xs-open">
              <td>—</td>
              <td className="xs-name">{openingMoneyLabel || 'رصيد سابق'}</td>
              <td colSpan={5} />
              <td className="xs-num">—</td>
              <td className="xs-num xs-strong">{fmtMoney(totals.openingMoney)}</td>
            </tr>
          )}

          {rows.length === 0 && (
            <tr>
              <td colSpan={colCount} className="xs-empty">
                لا توجد بنود في هذه الفترة
              </td>
            </tr>
          )}

          {rows.map((r, i) => (
            <tr key={r.key}>
              <td>{i + 1}</td>
              <td className="xs-name">
                {r.label}
                {r.mixedPrices ? ' *' : ''}
              </td>
              <td>{r.unit}</td>
              <td className="xs-num">{fmtQty(r.previous)}</td>
              <td className="xs-num xs-strong">{fmtQty(r.current)}</td>
              <td className="xs-num">{fmtQty(r.total)}</td>
              {priced && <td className="xs-num">{r.price == null ? '—' : fmtPrice(r.price)}</td>}
              {priced && <td className="xs-num">{fmtMoney(r.valueCurrent)}</td>}
              {priced && <td className="xs-num">{fmtMoney(r.valueTotal)}</td>}
            </tr>
          ))}
        </tbody>
      </table>

      {mixedRows.length > 0 && (
        <div className="xs-foot">
          * بنود اتحسبت بأكتر من فئة حسب تاريخ سريان السعر:{' '}
          {mixedRows
            .map((r) => `${r.label} (${r.history.map((h) => `${fmtPrice(h.price)} من ${fmtDate(h.effective_from)}`).join('، ')})`)
            .join(' — ')}
        </div>
      )}

      <div className="xs-bottom">
      {priced && totals && (
        <div className="xs-totals-wrap">
          <table className="xs-totals">
            <thead>
              <tr>
                <th>البيان</th>
                <th>قيمة الحالي</th>
                <th>قيمة الإجمالي</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="xs-name">
                  إجمالي المستحق (قبل الضرائب)
                  {totals.openingMoney !== 0 && <small>يشمل {openingMoneyLabel || 'الرصيد السابق'} في عمود الإجمالي</small>}
                </td>
                <td className="xs-num">{fmtMoney(totals.subtotal.current)}</td>
                <td className="xs-num">{fmtMoney(totals.subtotal.total)}</td>
              </tr>

              {totals.vat && (
                <tr>
                  <td className="xs-name">
                    (+) ض.ق.م — ضريبة القيمة المضافة {fmtQty(totals.vat.rate)}%
                    <small>
                      {fmtQty(totals.vat.rate)}% × {fmtMoney(totals.subtotal.current)} | {fmtQty(totals.vat.rate)}% ×{' '}
                      {fmtMoney(totals.subtotal.total)}
                    </small>
                  </td>
                  <td className="xs-num">+ {fmtMoney(totals.vat.current)}</td>
                  <td className="xs-num">+ {fmtMoney(totals.vat.total)}</td>
                </tr>
              )}

              <tr>
                <td className="xs-name">
                  (−) خ.ض — خصم ضريبي {fmtQty(totals.withholding.rate)}%
                  <small>
                    {fmtQty(totals.withholding.rate)}% × {fmtMoney(totals.subtotal.current)} | {fmtQty(totals.withholding.rate)}% ×{' '}
                    {fmtMoney(totals.subtotal.total)}
                  </small>
                </td>
                <td className="xs-num">− {fmtMoney(totals.withholding.current)}</td>
                <td className="xs-num">− {fmtMoney(totals.withholding.total)}</td>
              </tr>

              <tr className="xs-net">
                <td className="xs-name">صافي المستحق</td>
                <td className="xs-num">{fmtMoney(totals.net.current)}</td>
                <td className="xs-num">{fmtMoney(totals.net.total)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <div className="xs-sign">
        <div>
          <div className="xs-sign-role">المحاسب</div>
          <div className="xs-sign-line" />
        </div>
        <div>
          <div className="xs-sign-role">المدير</div>
          <div className="xs-sign-line" />
        </div>
        <div>
          <div className="xs-sign-role">اعتماد الشركة</div>
          <div className="xs-sign-line" />
        </div>
      </div>
      </div>
    </div>
  )
}

const CSS = `
.xs-page { background:#fff; color:#1F2937; padding:32px 36px; border:1px solid #D1D5DB; border-radius:12px; font-size:13px; line-height:1.8; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
.xs-top { display:flex; justify-content:space-between; align-items:center; gap:24px; border-bottom:2px solid #4B5563; padding-bottom:20px; }
.xs-brand { display:flex; align-items:center; gap:12px; min-width:200px; }
.xs-brand-text { display:flex; flex-direction:column; align-items:center; text-align:center; line-height:1.35; }
.xs-brand-logo { display:flex; flex-direction:column; align-items:center; gap:2px; text-align:center; }
.xs-logo { height:64px; width:auto; object-fit:contain; }
.xs-company { font-size:22px; font-weight:800; color:#1F2937; }
.xs-owner { font-size:14px; font-weight:600; color:#4B5563; }
.xs-title { text-align:left; }
.xs-title-main { font-size:19px; font-weight:800; color:#1F2937; }
.xs-title-sub { margin-top:8px; color:#4B5563; }
.xs-to { display:flex; justify-content:space-between; margin:22px 0 16px; font-size:14px; }
.xs-greet { color:#4B5563; }
.xs-note { background:#F3F4F6; border:1px solid #D1D5DB; padding:10px 14px; margin:0 0 16px; font-weight:600; text-align:center; color:#374151; }
.xs-table { width:100%; border-collapse:collapse; table-layout:fixed; margin-top:10px; }
.xs-table th { background:#E5E7EB; color:#1F2937; font-weight:700; padding:11px 8px; border:1px solid #6B7280; text-align:center; }
.xs-table td { border:1px solid #9CA3AF; padding:10px 10px; text-align:center; }
.xs-table tbody tr:nth-child(even) td { background:#F9FAFB; }
.xs-table .xs-name { text-align:center; font-weight:600; }
.xs-num { font-variant-numeric:tabular-nums; direction:ltr; unicode-bidi:isolate; }
.xs-strong { font-weight:800; }
.xs-open td { background:#F3F1EA !important; font-weight:700; }
.xs-empty { color:#6B7280; padding:28px !important; }
.xs-foot { margin-top:14px; font-size:11px; color:#4B5563; }
.xs-bottom { margin-top:30px; break-inside:avoid; }
.xs-totals-wrap { display:flex; justify-content:center; }
.xs-totals { width:64%; border-collapse:collapse; }
.xs-totals th { background:#E5E7EB; color:#1F2937; padding:10px 12px; border:1px solid #6B7280; }
.xs-totals td { border:1px solid #9CA3AF; padding:11px 14px; background:#fff; }
.xs-totals .xs-name { text-align:center; font-weight:700; }
.xs-totals small { display:block; margin-top:4px; font-weight:400; font-size:10.5px; color:#6B7280; direction:ltr; text-align:center; }
.xs-totals .xs-num { text-align:center; font-weight:700; }
.xs-net td { background:#E5E7EB; color:#111827; font-size:15px; font-weight:800; border-top:3px double #4B5563; }
.xs-sign { display:grid; grid-template-columns:repeat(3,1fr); gap:48px; margin-top:48px; text-align:center; }
.xs-sign-role { font-weight:700; margin-bottom:8px; }
.xs-sign-line { border-bottom:1px solid #4B5563; height:48px; }
@media print {
  @page { size: A4 landscape; margin: 6mm; }
  .xs-page { border:none; border-radius:0; padding:0; font-size:10.5px; line-height:1.4; }
  .xs-top { padding-bottom:8px; }
  .xs-company { font-size:19px; }
  .xs-owner { font-size:12.5px; }
  .xs-title-main { font-size:16px; }
  .xs-to { margin:9px 0 7px; font-size:12px; }
  .xs-note { padding:4px 10px; margin-bottom:8px; }
  .xs-table th { padding:5px 4px; }
  .xs-table td { padding:2.5px 6px; }
  .xs-foot { margin-top:6px; font-size:10px; }
  .xs-totals th { padding:4px 8px; }
  .xs-totals td { padding:4px 8px; }
  .xs-totals small { font-size:9.5px; line-height:1.3; margin-top:2px; }
  .xs-net td { font-size:13px; }
  .xs-bottom { margin-top:14px; }
  .xs-sign { margin-top:20px; gap:40px; }
  .xs-sign-line { height:24px; }
  .xs-table tr { break-inside:avoid; }
  .xs-table thead { display:table-header-group; }
}
`
