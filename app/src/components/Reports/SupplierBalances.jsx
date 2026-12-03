import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { useToast } from '../common/Toast'
import { fetchAll } from '../../utils/fetchAll'
import { localDate, fmtDate } from '../../utils/dates'
import { exportReportXlsx } from '../../utils/exportReportXlsx'
import { usePersistentState } from '../../utils/usePersistentState'
import { usePrintName, periodPart, buildFileName } from '../../utils/printName'
import { useHiddenSuppliers, HiddenSuppliersCard, HideButton } from '../../utils/hiddenSuppliers.jsx'

/**
 * أرصدة الموردين — شاشة لوحدها وبسيطة (للمدير): كام لكل مورد عندنا لحد التاريخ اللي تختاره.
 * - لو اخترت تاريخ قديم: الدفعات اللي اتسجّلت بعده بتتخصم تلقائيًا (وبيظهر سطر صغير تحت الرقم).
 * - «تفاصيل الحركة» مقفولة، بتفتحها لو عايز تشوف الرصيد السابق والتشغيل والسولار والضريبة والدفعات والتعديلات لفترة.
 */
export default function SupplierBalances() {
  const showToast = useToast()
  const hs = useHiddenSuppliers(showToast)
  const [toDate, setToDate] = usePersistentState('eq_balances_to', localDate())
  const [fromDate, setFromDate] = usePersistentState('eq_balances_from', localDate())
  const [showDetails, setShowDetails] = usePersistentState('eq_balances_details', false)
  const [search, setSearch] = useState('')
  const [rows, setRows] = useState([])
  const [lastPay, setLastPay] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  usePrintName('أرصدة الموردين', periodPart(null, toDate))
  const from = showDetails && fromDate && fromDate <= toDate ? fromDate : toDate

  useEffect(() => {
    if (!toDate) return undefined
    let cancelled = false
    setLoading(true)
    setError('')
    ;(async () => {
      try {
        const { data, error: e } = await supabase.rpc('supplier_period_report', { p_from: from, p_to: toDate, p_supplier_ids: null })
        if (e) throw e
        // آخر دفعة لكل مورد (لحد التاريخ المختار)
        const pays = await fetchAll(() =>
          supabase
            .from('operations')
            .select('id, supplier_id, operation_date, advance_amount')
            .eq('is_active', true)
            .eq('operation_type', 'سلفة')
            .lte('operation_date', toDate)
            .order('operation_date', { ascending: false })
            .order('id', { ascending: false })
        )
        const map = {}
        ;(pays || []).forEach((p) => {
          if (!map[p.supplier_id]) map[p.supplier_id] = p
        })
        if (cancelled) return
        setRows(data || [])
        setLastPay(map)
      } catch (err) {
        if (!cancelled) setError(err.message || String(err))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [from, toDate])

  // الرصيد بعد خصم الدفعات اللي اتسجّلت بعد التاريخ
  const balanceOf = (r) => Number(r.end_balance) + Number(r.later_payments || 0)
  const active = rows.filter((r) => r.status === 'نشط' && !hs.isHidden(r.supplier_id))
  const deleted = rows.filter((r) => r.status === 'محذوف' && !hs.isHidden(r.supplier_id) && Math.abs(balanceOf(r)) > 0.005)
  const q = search.trim().toLowerCase()
  const shown = active
    .filter((r) => !q || r.name.toLowerCase().includes(q) || String(r.code).toLowerCase().includes(q))
    .filter((r) => Math.abs(balanceOf(r)) > 0.005 || Number(r.period_net) !== 0 || q)
    .sort((a, b) => balanceOf(b) - balanceOf(a))
  const total = shown.reduce((s, r) => s + balanceOf(r), 0)
  const money = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const isPast = toDate < localDate()

  async function handleExcel() {
    try {
      const columns = [
        { header: 'المورد', key: 'name', width: 30, type: 'text' },
        { header: 'الرصيد المستحق', key: 'balance', width: 18, type: 'money' },
        { header: 'آخر دفعة', key: 'last', width: 24, type: 'text' },
      ]
      const data = shown.map((r) => ({
        name: r.name,
        balance: balanceOf(r),
        last: lastPay[r.supplier_id] ? `${Number(lastPay[r.supplier_id].advance_amount).toLocaleString('en-US')} — ${fmtDate(lastPay[r.supplier_id].operation_date)}` : '—',
      }))
      await exportReportXlsx(columns, data, { balance: total }, {
        title: 'أرصدة الموردين',
        subtitle: `لحد ${fmtDate(toDate)}`,
        sheetName: 'الأرصدة',
        filename: `${buildFileName('أرصدة الموردين', periodPart(null, toDate))}.xlsx`,
      })
    } catch (e) {
      showToast(`تعذّر تصدير Excel: ${e.message || e}`, 'error')
    }
  }

  const th = 'px-3 py-2.5 bg-[var(--bg-light)] border border-[var(--border)] text-center text-xs text-[var(--muted)] font-semibold'
  const td = 'px-3 py-2.5 border border-[var(--border)] text-center align-middle'

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-5">
      <div className="print:hidden">
        <h2 className="masaha-original-title text-3xl font-extrabold text-[var(--text-dark)]">أرصدة الموردين</h2>
        <p className="text-[var(--muted)] text-sm mt-1.5">كام لكل مورد عندنا لحد التاريخ اللي تختاره.</p>
      </div>

      <div className="print:hidden bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">لحد تاريخ</span>
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm outline-none focus:border-[var(--accent)]" />
          </label>
          <label className="block flex-1 min-w-[180px]">
            <span className="block text-[var(--text-dark)] text-sm font-semibold mb-1.5">بحث</span>
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="اسم المورد أو كوده" className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm outline-none focus:border-[var(--accent)]" />
          </label>
          <button type="button" onClick={() => window.print()} className="px-5 min-h-[40px] rounded-md bg-[var(--accent)] text-[var(--on-accent)] text-sm font-bold hover:bg-[var(--accent-hover)]">🖨 طباعة</button>
          <button type="button" onClick={handleExcel} disabled={shown.length === 0} className="px-5 min-h-[40px] rounded-md bg-[var(--surface)] border border-[var(--border)] text-[var(--text-dark)] text-sm font-semibold hover:bg-[var(--bg-light)] disabled:opacity-50">Excel</button>
        </div>
        <button type="button" onClick={() => setShowDetails(!showDetails)} className="text-sm text-[var(--accent-text)] font-semibold hover:underline">
          {showDetails ? 'قفل تفاصيل الحركة ▴' : 'تفاصيل الحركة (رصيد سابق، تشغيل، سولار، ضريبة، دفعات) ▾'}
        </button>
        {showDetails && (
          <label className="flex items-center gap-2 text-sm text-[var(--text-dark)]">
            <span className="font-semibold">الحركة من تاريخ</span>
            <input type="date" value={fromDate} max={toDate} onChange={(e) => setFromDate(e.target.value)} className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-1.5 text-sm" />
            <span className="text-[var(--muted)] text-xs">(لحد التاريخ فوق)</span>
          </label>
        )}
      </div>

      {error && <p className="text-red-600 text-sm">تعذّر تحميل الأرصدة: {error}</p>}

      <div className="print-area space-y-4">
        <div>
          <h2 className="hidden print:block text-2xl font-extrabold mb-1">أرصدة الموردين — الفاتح للمقاولات</h2>
          <p className="text-sm font-semibold text-[var(--text-dark)]">
            الأرصدة لحد {fmtDate(toDate)}
            {isPast && ' (بعد خصم الدفعات اللي اتسجّلت بعده)'}
            {showDetails && from < toDate ? ` — الحركة من ${fmtDate(from)}` : ''}
          </p>
        </div>

        {loading ? (
          <p className="text-center text-[var(--muted)] py-12">جارٍ التحميل...</p>
        ) : (
          <div className="overflow-x-auto rounded-md">
            <table className="w-full text-sm border-collapse bg-[var(--surface)]">
              <thead>
                <tr>
                  <th className={`${th} text-right`}>المورد</th>
                  {showDetails && (
                    <>
                      <th className={th}>الرصيد قبل الفترة</th>
                      <th className={th}>تشغيل</th>
                      <th className={th}>سولار</th>
                      <th className={th}>ضريبة</th>
                      <th className={th}>دفعات</th>
                      <th className={th}>تعديلات</th>
                    </>
                  )}
                  <th className={th}>الرصيد المستحق</th>
                  <th className={th}>تاريخ آخر دفعة</th>
                  <th className={th}>قيمة آخر دفعة</th>
                  <th className={`${th} print:hidden`}>إخفاء</th>
                </tr>
              </thead>
              <tbody>
                {shown.length === 0 && (
                  <tr><td colSpan={showDetails ? 11 : 5} className="text-center py-8 text-[var(--muted)] border border-[var(--border)]">مفيش موردين برصيد.</td></tr>
                )}
                {shown.map((r) => {
                  const bal = balanceOf(r)
                  const lp = lastPay[r.supplier_id]
                  return (
                    <tr key={r.supplier_id}>
                      <td className={`${td} text-right font-medium text-[var(--text-dark)]`}>{r.name}</td>
                      {showDetails && (
                        <>
                          <td className={`${td} text-[var(--muted)]`}>{money(r.prev_balance)}</td>
                          <td className={`${td} text-[var(--muted)]`}>{money(r.op_value)}</td>
                          <td className={`${td} text-[var(--muted)]`}>{money(r.fuel_value)}</td>
                          <td className={`${td} text-[var(--muted)]`}>{money(r.tax_value)}</td>
                          <td className={`${td} text-[var(--muted)]`}>{money(r.advances)}</td>
                          <td className={`${td} text-[var(--muted)]`}>{money(r.adjustments)}</td>
                        </>
                      )}
                      <td className={`${td} font-bold ${bal < 0 ? 'text-red-600' : 'text-[var(--text-dark)]'}`}>
                        {money(bal)}
                        {bal < 0 && <div className="text-[12px] font-normal text-red-600">مستحق للشركة</div>}
                        {Number(r.later_payments || 0) !== 0 && (
                          <div className="text-[12px] font-normal text-[var(--muted)]">بعد خصم دفعات لاحقة ({r.later_payments_count}): {money(r.later_payments)}</div>
                        )}
                      </td>
                      <td className={`${td} text-xs text-[var(--muted)] whitespace-nowrap`}>{lp ? fmtDate(lp.operation_date) : '—'}</td>
                      <td className={`${td} text-xs text-[var(--muted)] whitespace-nowrap`}>{lp ? Number(lp.advance_amount).toLocaleString('en-US') : '—'}</td>
                      <td className={`${td} print:hidden`}><HideButton disabled={hs.busyId === r.supplier_id} onClick={() => hs.hide(r.supplier_id, r.name)} /></td>
                    </tr>
                  )
                })}
                {shown.length > 0 && (
                  <tr className="bg-[var(--bg-light)] font-bold">
                    <td className={`${td} text-right`}>الإجمالي ({shown.length} مورد)</td>
                    {showDetails && <td className={td} colSpan={6}></td>}
                    <td className={td}>{money(total)}</td>
                    <td className={td}></td>
                    <td className={td}></td>
                    <td className={`${td} print:hidden`}></td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        <HiddenSuppliersCard hidden={hs.hidden} restore={hs.restore} busyId={hs.busyId} />

        {deleted.length > 0 && (
          <div className="rounded-md border border-amber-300 bg-amber-50 text-amber-900 text-xs leading-relaxed p-3">
            ⚠️ فيه {deleted.length} مورد محذوف ليهم رصيد مش صفر (إجماليهم {money(deleted.reduce((s, r) => s + balanceOf(r), 0))}) ومش داخلين في الجدول فوق:{' '}
            {deleted.map((r) => `${r.name} (${money(balanceOf(r))})`).join('، ')}. لو لسه ليهم حساب، افتح «الموردين والعملاء والمعدات» وفعّل «إظهار المحذوف» واسترجعهم.
          </div>
        )}
      </div>
    </div>
  )
}
