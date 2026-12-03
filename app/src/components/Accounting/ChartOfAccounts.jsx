import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { Card, CardHead, Pill, KPI, money, KIND_LABEL, inputCls } from './accUi'

const level = (code) => (code.length <= 1 ? 0 : code.length === 2 ? 1 : 2)

export default function ChartOfAccounts() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('')
  const [onlyPostable, setOnlyPostable] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    let alive = true
    ;(async () => {
      const { data, error } = await supabase.rpc('acc_chart')
      if (!alive) return
      if (error) setErr(error.message)
      else setRows(data || [])
      setLoading(false)
    })()
    return () => { alive = false }
  }, [])

  const filtered = useMemo(() => rows.filter((r) => {
    if (q && !r.code.includes(q.trim()) && !r.name.includes(q.trim())) return false
    if (kind && r.kind !== kind) return false
    if (onlyPostable && !r.is_postable) return false
    return true
  }), [rows, q, kind, onlyPostable])

  const postable = rows.filter((r) => r.is_postable).length
  const groups = rows.filter((r) => !r.is_postable).length
  const totalBalance = rows.filter((r) => r.code.length === 1).reduce((s, r) => s + Number(r.balance || 0), 0)

  return (
    <div className="space-y-4">
      <Card>
        <div className="px-4 py-3 flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="block text-[11.5px] text-[var(--muted)] font-semibold mb-1.5">بحث</span>
            <input className={inputCls} style={{ width: 240 }} placeholder="بحث بالكود أو اسم الحساب..." value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <label className="block">
            <span className="block text-[11.5px] text-[var(--muted)] font-semibold mb-1.5">النوع</span>
            <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">كل الأنواع</option>
              {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 mb-2 text-xs font-semibold text-[var(--muted)]">
            <input type="checkbox" checked={onlyPostable} onChange={(e) => setOnlyPostable(e.target.checked)} />
            القابلة للترحيل فقط
          </label>
          <div className="ms-auto text-xs text-[var(--muted)]">عرض {filtered.length} من {rows.length} حساب</div>
        </div>
      </Card>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <KPI label="إجمالي الحسابات" value={rows.length} />
        <KPI label="قابلة للترحيل" value={postable} />
        <KPI label="مجموعات رئيسية" value={groups} />
        <KPI label="صافي الحركة على الدليل" value={money(totalBalance)} tone="blue" hint="مجموع الأصول − الخصوم − حقوق الملكية" />
      </div>

      <Card>
        <CardHead
          title="شجرة الحسابات"
          sub="الكود هو الترتيب: 1 أصول، 2 خصوم، 3 حقوق ملكية، 4 إيرادات، 5 مصروفات. الحساب الرئيسي يجمع الحسابات التي تحته ولا تُسجَّل عليه قيود."
          right={<Pill tone="green">الدليل جاهز</Pill>}
        />
        {err ? <div className="p-5 text-sm text-red-600">{err}</div> : null}
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-[var(--muted)] text-xs">
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 90 }}>الكود</th>
                <th className="text-right px-4 py-3 border-b border-[var(--border)]">اسم الحساب</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 120 }}>النوع</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 110 }}>طبيعة الرصيد</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 100 }}>الترحيل</th>
                <th className="text-center px-4 py-3 border-b border-[var(--border)]" style={{ width: 150 }}>الرصيد الحالي</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="text-center py-8 text-[var(--muted)]">جارٍ التحميل...</td></tr>
              ) : filtered.map((r) => {
                const l = level(r.code)
                return (
                  <tr key={r.code} className={l === 0 ? 'bg-[var(--bg-light)]/60' : ''}>
                    <td className="px-4 py-2.5 text-center num border-b border-[var(--border)]">{r.code}</td>
                    <td className="px-4 py-2.5 border-b border-[var(--border)]" style={{ paddingRight: 16 + l * 18, fontWeight: l < 2 ? 700 : 400 }}>{r.name}</td>
                    <td className="px-4 py-2.5 text-center border-b border-[var(--border)] text-xs text-[var(--muted)]">{KIND_LABEL[r.kind] || r.kind}</td>
                    <td className="px-4 py-2.5 text-center border-b border-[var(--border)] text-xs text-[var(--muted)]">{r.normal_side === 'debit' ? 'مدين' : 'دائن'}</td>
                    <td className="px-4 py-2.5 text-center border-b border-[var(--border)]">
                      {r.is_postable ? <Pill tone="green">يترحّل</Pill> : <Pill>رئيسي</Pill>}
                    </td>
                    <td className="px-4 py-2.5 text-center num border-b border-[var(--border)] font-semibold">{money(r.balance)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
