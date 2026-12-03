import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { fetchAll } from '../../utils/fetchAll'
import SearchableSelect from '../common/SearchableSelect'
import StatementFilters, { ActiveFiltersLine } from '../common/StatementFilters'
import OwnDataNotice from '../common/OwnDataNotice'
import { usePersistentState } from '../../utils/usePersistentState'
import { scopeClientsQuery, scopeSuppliesQuery } from '../../utils/siteScope'
import { usePrintName, periodPart } from '../../utils/printName'

export default function SupplyClientStatement({ currentUser, initialClientId }) {
  const [clients, setClients] = useState([])
  const [clientId, setClientId] = usePersistentState('eq_supply_client_statement_client', '')
  useEffect(() => {
    if (initialClientId) setClientId(initialClientId)
  }, [initialClientId])
  const [fromDate, setFromDate] = usePersistentState('eq_supply_client_statement_from', '')
  const [toDate, setToDate] = usePersistentState('eq_supply_client_statement_to', '')
  usePrintName('كشف حساب توريدات عميل', (clients.find((x) => String(x.value) === String(clientId))?.label || '').replace(/\s*\([^)]*\)\s*$/, ''), periodPart(fromDate, toDate))
  // فلتر نوع التوريد (اختيار متعدد)
  const [itemIds, setItemIds] = usePersistentState('eq_supply_client_statement_items', [])
  const [itemOptions, setItemOptions] = useState([])
  const [supplies, setSupplies] = useState([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    loadClients()
    supabase
      .from('supply_items')
      .select('id, name')
      .neq('status', 'محذوف')
      .order('name')
      .then(({ data }) => setItemOptions((data || []).map((x) => ({ value: x.id, label: x.name }))))
  }, [])

  useEffect(() => {
    if (clientId) loadStatement()
    else setSupplies([])
  }, [clientId, fromDate, toDate, itemIds])

  async function loadClients() {
    let q = supabase.from('clients').select('id, name, code').eq('status', 'نشط')
    q = scopeClientsQuery(q, currentUser)
    const { data } = await q
    setClients((data || []).map((c) => ({ value: c.id, label: `${c.name} (${c.code})` })))
  }

  async function loadStatement() {
    setLoading(true)

    // الاستعلام كدالة عشان fetchAll يجيب كل الصفحات (Supabase بترجّع 1000 صف بس في المرة)
    const buildQuery = () => {
      let query = supabase
        .from('supplies')
        .select(`
          id, supply_date, trip_count, cubic_capacity, total_meters, notes,
          supply_items ( name )
        `)
        .eq('client_id', clientId)
        .eq('is_active', true)
        .order('supply_date', { ascending: true })

      if (fromDate) query = query.gte('supply_date', fromDate)
      if (toDate) query = query.lte('supply_date', toDate)
      if (itemIds.length > 0) query = query.in('item_id', itemIds)
      query = scopeSuppliesQuery(query, currentUser)
      return query.order('id', { ascending: true })
    }

    try {
      setSupplies(await fetchAll(buildQuery))
    } catch (err) {
      console.error('Error loading supplies:', err)
    }
    setLoading(false)
  }

  const totalMeters = supplies.reduce((sum, s) => sum + (s.total_meters || 0), 0)

  return (
    <div className="max-w-6xl mx-auto p-6">
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm">
        <div
          className="h-1 w-full"
          style={{
            background: 'var(--accent)',
          }}
        ></div>

        <div className="p-6">
          <h2 className="masaha-original-title text-xl font-bold text-[var(--text-dark)] mb-6">كشف حساب عميل التوريدات</h2>
          <OwnDataNotice currentUser={currentUser} className="mb-4" />

          <div className="flex flex-wrap gap-4 items-end mb-6">
            <div className="min-w-[220px]">
              <SearchableSelect
                label="العميل"
                options={clients}
                value={clientId}
                onChange={setClientId}
                placeholder="اختر العميل"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] text-xs font-semibold mb-1">من تاريخ</label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm text-[var(--text-dark)] outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] text-xs font-semibold mb-1">إلى تاريخ</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm text-[var(--text-dark)] outline-none focus:border-[var(--accent)]"
              />
            </div>
            <button
              onClick={() => window.print()}
              disabled={!clientId}
              className="text-sm px-4 py-2 rounded-md bg-[var(--bg-light)] border border-[var(--border)] text-[var(--text-dark)] font-semibold hover:bg-[var(--border)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              طباعة
            </button>
          </div>

          <StatementFilters
            filters={[{ label: 'نوع التوريد', options: itemOptions, values: itemIds, onChange: setItemIds, placeholder: 'كل الأنواع', itemLabel: 'نوع' }]}
            onClear={() => setItemIds([])}
            note="الإجماليات تحت للأنواع المختارة بس."
          />

          {!clientId && (
            <div className="text-center py-12 text-[var(--muted)] text-sm">اختر عميلًا لعرض كشف حساب التوريدات</div>
          )}

          {clientId && (
            <div className="print-area">
              <ActiveFiltersLine parts={[{ label: 'النوع', values: itemIds, names: itemIds.map((id) => itemOptions.find((o) => o.value === id)?.label || '—') }]} />
              <div className="overflow-x-auto rounded-md border border-[var(--border)] mb-5">
                <table className="w-full text-sm border-collapse border border-[var(--border)]">
                  <thead>
                    <tr className="text-[var(--muted)] text-xs">
                      <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">#</th>
                      <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">التاريخ</th>
                      <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">البند</th>
                      <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">عدد النقلات</th>
                      <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">تكعيب النقلة (م³)</th>
                      <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">إجمالي الأمتار</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading && (
                      <tr><td colSpan={6} className="text-center py-8 text-[var(--muted)] border border-[var(--border)]">جارٍ التحميل...</td></tr>
                    )}
                    {!loading && supplies.length === 0 && (
                      <tr><td colSpan={6} className="text-center py-8 text-[var(--muted)] border border-[var(--border)]">لا توجد توريدات في هذه الفترة</td></tr>
                    )}
                    {!loading && supplies.map((s, idx) => (
                      <tr key={s.id} className={idx % 2 === 0 ? 'bg-transparent' : 'bg-[var(--bg-light)]/60'}>
                        <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">{idx + 1}</td>
                        <td className="px-4 py-3 text-[var(--text-dark)] whitespace-nowrap border border-[var(--border)] text-center">{s.supply_date}</td>
                        <td className="px-4 py-3 text-[var(--text-dark)] font-medium border border-[var(--border)] text-center">{s.supply_items?.name || '—'}</td>
                        <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">{s.trip_count}</td>
                        <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">{s.cubic_capacity}</td>
                        <td className="px-4 py-3 text-[var(--text-dark)] font-semibold border border-[var(--border)] text-center">{s.total_meters?.toLocaleString('en-US')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {supplies.length > 0 && (
                <div className="bg-[var(--accent)]/10 border border-[var(--accent)]/30 rounded-md p-4 max-w-xs">
                  <div className="text-[var(--accent-text)] text-xs mb-1 font-semibold">إجمالي الأمتار</div>
                  <div className="text-[var(--text-dark)] font-bold text-2xl">{totalMeters.toLocaleString('en-US')}</div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}