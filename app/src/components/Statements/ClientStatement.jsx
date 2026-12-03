import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../../lib/supabaseClient'
import SearchableMultiSelect from '../common/SearchableMultiSelect'
import StatementFilters, { ActiveFiltersLine } from '../common/StatementFilters'
import OwnDataNotice from '../common/OwnDataNotice'
import { buildWhatsappLink } from '../../utils/whatsapp'
import { fetchAll } from '../../utils/fetchAll'
import BasisTag from '../common/BasisTag'
import { useBasisInfo, opBasisLabel } from '../../utils/equipmentBases'
import { usePersistentState } from '../../utils/usePersistentState'
import { scopeClientsQuery, scopeOperationsQuery } from '../../utils/siteScope'
import { usePrintName, periodPart } from '../../utils/printName'

export default function ClientStatement({ currentUser, initialClientId }) {
  const basisInfo = useBasisInfo()
  const [clients, setClients] = useState([])
  // ممكن تختار شركة أو أكتر (الكشف بيجمعهم مع بعض وبيبيّن كل عميل)
  const [clientIds, setClientIds] = usePersistentState('eq_client_statement_clients', [])
  // جاي من بحث/إشعار على عميل: اختاره
  useEffect(() => {
    if (initialClientId) setClientIds([initialClientId])
  }, [initialClientId])
  const [fromDate, setFromDate] = usePersistentState('eq_client_statement_from', '')
  const [toDate, setToDate] = usePersistentState('eq_client_statement_to', '')
  usePrintName('كشف حساب عميل', clientIds.length === 1 ? clients.find((x) => String(x.value) === String(clientIds[0]))?.name : clientIds.length > 1 ? 'عدة عملاء' : '', periodPart(fromDate, toDate))
  // فلاتر على العمليات (مع بعض): المورد / المعدة — (الموقع مش لازم لأن العميل الواحد في موقع واحد)
  const [supplierIds, setSupplierIds] = usePersistentState('eq_client_statement_suppliers', [])
  const [equipmentIds, setEquipmentIds] = usePersistentState('eq_client_statement_equipment', [])
  const [supplierOptions, setSupplierOptions] = useState([])
  const [equipmentOptions, setEquipmentOptions] = useState([])
  const [operations, setOperations] = useState([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const printRef = useRef(null)
  const loadToken = useRef(0)

  async function loadClients() {
    let q = supabase.from('clients').select('id, name, code, phone').eq('status', 'نشط')
    q = scopeClientsQuery(q, currentUser)
    const { data } = await q
    setClients((data || []).map((c) => ({ value: c.id, label: `${c.name} (${c.code})`, name: c.name, phone: c.phone })))
  }

  useEffect(() => {
    loadClients()
    supabase
      .from('suppliers')
      .select('id, name')
      .neq('status', 'محذوف')
      .order('name')
      .then(({ data }) => setSupplierOptions((data || []).map((x) => ({ value: x.id, label: x.name }))))
    supabase
      .from('equipment')
      .select('id, type')
      .neq('status', 'محذوف')
      .order('type')
      .then(({ data }) => setEquipmentOptions((data || []).map((x) => ({ value: x.id, label: x.type }))))
  }, [])

  const loadStatement = useCallback(async () => {
    const token = ++loadToken.current
    setLoading(true)
    setLoadError('')
    try {
      // كل الصفوف على دفعات (مش أول 1000 بس)
      const rows = await fetchAll(() => {
        let q = supabase
          .from('operations')
          .select(`
            id, client_id, equipment_id, operation_date, hours, trip_count, cubic_capacity_used,
            clients ( name ), suppliers ( name ), equipment ( type ), haul_routes ( name )
          `)
          .in('client_id', clientIds)
          .eq('operation_type', 'تشغيل')
          .eq('is_active', true)
        // لو أكتر من شركة: العمليات متجمّعة لكل شركة، وجوه كل شركة بالتاريخ
        if (clientIds.length > 1) q = q.order('client_id', { ascending: true })
        q = q.order('operation_date', { ascending: true }).order('id', { ascending: true })
        if (fromDate) q = q.gte('operation_date', fromDate)
        if (toDate) q = q.lte('operation_date', toDate)
        if (supplierIds.length > 0) q = q.in('supplier_id', supplierIds)
        if (equipmentIds.length > 0) q = q.in('equipment_id', equipmentIds)
        q = scopeOperationsQuery(q, currentUser)
        return q
      })
      if (token === loadToken.current) setOperations(rows)
    } catch (err) {
      if (token === loadToken.current) setLoadError(`تعذّر تحميل كشف الحساب: ${err.message || err}`)
    } finally {
      if (token === loadToken.current) setLoading(false)
    }
  }, [clientIds, fromDate, toDate, supplierIds, equipmentIds])

  useEffect(() => {
    if (clientIds.length > 0) {
      loadStatement()
    } else {
      setOperations([])
    }
  }, [clientIds, loadStatement])

  // الساعات للمعدات بالساعة، والنقلات (والتكعيب) لعربيات المتر — لازم الاتنين يتحسبوا
  const totalHours = operations.reduce((sum, op) => sum + (op.hours || 0), 0)
  const totalTrips = operations.reduce((sum, op) => sum + (op.trip_count || 0), 0)
  const totalMeters = operations.reduce((sum, op) => sum + (op.trip_count || 0) * (op.cubic_capacity_used || 0), 0)
  // تكعيب النقلة: رقم واحد لو كل النقلات بنفس التكعيب (زي لما تفلتر على عربية واحدة)، أو «متفاوت»
  const capacities = new Set(operations.filter((op) => op.trip_count != null && op.cubic_capacity_used != null).map((op) => Number(op.cubic_capacity_used)))
  const hasMeterOps = operations.some((op) => op.trip_count != null)
  const hasRoutes = operations.some((op) => op.trip_count != null && op.haul_routes?.name)
  const multiClient = clientIds.length > 1
  const colCount = 5 + (multiClient ? 1 : 0) + (hasMeterOps ? 2 + (hasRoutes ? 1 : 0) : 0)
  const selectedClients = clients.filter((c) => clientIds.includes(c.value))
  const selectedClient = selectedClients.length === 1 ? selectedClients[0] : null
  // إجماليات كل عميل (لما تختار أكتر من شركة)
  const perClient = (() => {
    if (!multiClient) return []
    const m = new Map()
    for (const op of operations) {
      const r = m.get(op.client_id) || { name: op.clients?.name || '—', count: 0, hours: 0, trips: 0, meters: 0 }
      r.count += 1
      r.hours += op.hours || 0
      r.trips += op.trip_count || 0
      r.meters += (op.trip_count || 0) * (op.cubic_capacity_used || 0)
      m.set(op.client_id, r)
    }
    return [...m.values()]
  })()

  function whatsappMessage() {
    const periodText = fromDate || toDate ? `عن الفترة من ${fromDate || '...'} إلى ${toDate || '...'}` : ''
    return [
      `كشف حساب ${selectedClient?.name || ''} ${periodText}`.trim(),
      `عدد العمليات: ${operations.length}`,
      totalHours ? `إجمالي الساعات: ${totalHours.toLocaleString('en-US')}` : null,
      totalTrips ? `إجمالي النقلات: ${totalTrips.toLocaleString('en-US')} (${totalMeters.toLocaleString('en-US')} م³)` : null,
      '',
      'التفاصيل الكاملة مرفقة / متاحة معايا لو محتاجها.',
    ]
      .filter((l) => l !== null)
      .join('\n')
  }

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
          <h2 className="masaha-original-title text-xl font-bold text-[var(--text-dark)] mb-6">كشف حساب العميل (عدد الساعات/النقلات)</h2>

          <div className="flex flex-wrap gap-4 items-end mb-4">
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

            <div className="min-w-[260px]">
              <SearchableMultiSelect
                label="العميل (تقدر تختار أكتر من شركة)"
                options={clients}
                values={clientIds}
                onChange={setClientIds}
                placeholder="اختر شركة أو أكتر"
                itemLabel="شركة"
              />
            </div>
            <button
              onClick={() => window.print()}
              disabled={clientIds.length === 0}
              title="من نافذة الطباعة اختار 'حفظ كـ PDF' كطابعة عشان تنزّله PDF"
              className="ms-auto text-sm px-4 py-2 rounded-md bg-[var(--bg-light)] border border-[var(--border)] text-[var(--text-dark)] font-semibold hover:bg-[var(--border)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              🖨️ طباعة / حفظ PDF
            </button>
            <a
              href={selectedClient ? buildWhatsappLink(selectedClient.phone, whatsappMessage()) : undefined}
              target="_blank"
              rel="noopener noreferrer"
              title={multiClient ? 'الواتساب بيشتغل لشركة واحدة بس — اختار شركة واحدة' : undefined}
              onClick={(e) => { if (!selectedClient) e.preventDefault() }}
              className={`text-sm px-4 py-2 rounded-md bg-green-50 border border-green-300 text-green-700 font-semibold hover:bg-green-100 transition-colors ${!selectedClient ? 'opacity-40 cursor-not-allowed pointer-events-none' : ''}`}
            >
              💬 واتساب
            </a>
          </div>

          <StatementFilters
            filters={[
              { label: 'المورد', options: supplierOptions, values: supplierIds, onChange: setSupplierIds, placeholder: 'كل الموردين', itemLabel: 'مورد' },
              { label: 'المعدة', options: equipmentOptions, values: equipmentIds, onChange: setEquipmentIds, placeholder: 'كل المعدات', itemLabel: 'معدة' },
            ]}
            onClear={() => {
              setSupplierIds([])
              setEquipmentIds([])
            }}
            note="الإجماليات تحت للعمليات المفلترة بس."
          />

          {selectedClient && !selectedClient.phone && (
            <p className="text-xs text-[var(--muted)] mb-4">
              ملحوظة: العميل ده مسجّل بدون رقم هاتف، هيفتحلك واتساب وتختار المحادثة بنفسك.
            </p>
          )}

          {clientIds.length === 0 && (
            <div className="text-center py-12 text-[var(--muted)] text-sm">اختر عميلًا (أو أكتر من شركة) لعرض عدد ساعات/نقلات التشغيل</div>
          )}

          {loadError && (
            <div className="mb-4 px-4 py-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm">{loadError}</div>
          )}

          {clientIds.length > 0 && (
            <div ref={printRef} className="print-area">
              <OwnDataNotice currentUser={currentUser} className="mb-4" />
              <div className="mb-3 text-sm text-[var(--text-dark)]">
                <b>{multiClient ? 'الشركات' : 'العميل'}:</b>{' '}
                {selectedClients.length > 0 ? selectedClients.map((c) => c.name).join('، ') : '—'}
              </div>
              <ActiveFiltersLine
                parts={[
                  { label: 'المورد', values: supplierIds, names: supplierIds.map((id) => supplierOptions.find((o) => o.value === id)?.label || '—') },
                  { label: 'المعدة', values: equipmentIds, names: equipmentIds.map((id) => equipmentOptions.find((o) => o.value === id)?.label || '—') },
                ]}
              />
              {operations.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-3 text-xs">
                  <span className="px-3 py-1.5 rounded-md bg-[var(--bg-light)] border border-[var(--border)] text-[var(--text-dark)]">عدد العمليات: <b>{operations.length.toLocaleString('en-US')}</b></span>
                  {totalHours > 0 && <span className="px-3 py-1.5 rounded-md bg-[var(--bg-light)] border border-[var(--border)] text-[var(--text-dark)]">إجمالي الساعات: <b>{totalHours.toLocaleString('en-US')}</b></span>}
                  {totalTrips > 0 && <span className="px-3 py-1.5 rounded-md bg-[var(--bg-light)] border border-[var(--border)] text-[var(--text-dark)]">إجمالي النقلات: <b>{totalTrips.toLocaleString('en-US')}</b></span>}
                  {totalMeters > 0 && <span className="px-3 py-1.5 rounded-md bg-[var(--bg-light)] border border-[var(--border)] text-[var(--text-dark)]">إجمالي الأمتار (م³): <b>{totalMeters.toLocaleString('en-US')}</b></span>}
                </div>
              )}
              <div className="overflow-x-auto rounded-md border border-[var(--border)] mb-5">
                <table className="w-full text-sm border-collapse border border-[var(--border)]">
                  <thead>
                    <tr className="text-[var(--muted)] text-xs">
                      <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">#</th>
                      <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">التاريخ</th>
                      {multiClient && <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">العميل</th>}
                      <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">المورد</th>
                      <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">المعدة</th>
                      <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">عدد الساعات/النقلات</th>
                      {hasMeterOps && <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">تكعيب النقلة (م³)</th>}
                      {hasMeterOps && <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">إجمالي الأمتار (م³)</th>}
                      {hasRoutes && <th className="text-center px-4 py-3 bg-[var(--bg-light)] border border-[var(--border)]">الوجهة</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {loading && (
                      <tr><td colSpan={colCount} className="text-center py-8 text-[var(--muted)] border border-[var(--border)]">جارٍ التحميل...</td></tr>
                    )}
                    {!loading && operations.length === 0 && (
                      <tr><td colSpan={colCount} className="text-center py-8 text-[var(--muted)] border border-[var(--border)]">لا توجد عمليات تشغيل في هذه الفترة</td></tr>
                    )}
                    {!loading && operations.map((op, idx) => (
                      <tr key={op.id} className={idx % 2 === 0 ? 'bg-transparent' : 'bg-[var(--bg-light)]/60'}>
                        <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">{idx + 1}</td>
                        <td className="px-4 py-3 text-[var(--text-dark)] whitespace-nowrap border border-[var(--border)] text-center">{op.operation_date}</td>
                        {multiClient && <td className="px-4 py-3 text-[var(--text-dark)] font-medium border border-[var(--border)] text-center">{op.clients?.name || '—'}</td>}
                        <td className="px-4 py-3 text-[var(--text-dark)] font-medium border border-[var(--border)] text-center">{op.suppliers?.name || '—'}</td>
                        <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">
                          {op.equipment?.type || '—'}
                          <BasisTag label={opBasisLabel(op, basisInfo)} />
                        </td>
                        <td className="px-4 py-3 text-[var(--text-dark)] font-semibold border border-[var(--border)] text-center">
                          {op.trip_count != null ? `${op.trip_count} نقلة` : op.hours ?? '—'}
                        </td>
                        {hasMeterOps && (
                          <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">
                            {op.trip_count != null ? Number(op.cubic_capacity_used ?? 0).toLocaleString('en-US') : '—'}
                          </td>
                        )}
                        {hasMeterOps && (
                          <td className="px-4 py-3 text-[var(--text-dark)] font-semibold border border-[var(--border)] text-center">
                            {op.trip_count != null ? ((op.trip_count || 0) * (op.cubic_capacity_used || 0)).toLocaleString('en-US') : '—'}
                          </td>
                        )}
                        {hasRoutes && (
                          <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">{op.trip_count != null ? op.haul_routes?.name || '—' : '—'}</td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                  {!loading && operations.length > 0 && (
                    <tfoot>
                      <tr className="bg-[var(--bg-light)] font-bold text-[var(--text-dark)]">
                        <td colSpan={multiClient ? 5 : 4} className="px-4 py-3 border border-[var(--border)] text-right">
                          إجمالي الفترة ({operations.length} عملية)
                        </td>
                        <td className="px-4 py-3 border border-[var(--border)] text-center">
                          {totalTrips > 0 ? `${totalTrips.toLocaleString('en-US')} نقلة` : `${totalHours.toLocaleString('en-US')} ساعة`}
                        </td>
                        {hasMeterOps && <td className="px-4 py-3 border border-[var(--border)] text-center">—</td>}
                        {hasMeterOps && <td className="px-4 py-3 border border-[var(--border)] text-center">{totalMeters.toLocaleString('en-US')}</td>}
                        {hasRoutes && <td className="px-4 py-3 border border-[var(--border)] text-center">—</td>}
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {operations.length > 0 && (
                <div className="flex flex-wrap gap-3">
                  {totalHours > 0 && (
                    <div className="bg-[var(--accent)]/10 border border-[var(--accent)]/30 rounded-md p-4 min-w-[180px]">
                      <div className="text-[var(--accent-text)] text-xs mb-1 font-semibold">إجمالي الساعات</div>
                      <div className="text-[var(--text-dark)] font-bold text-2xl">{totalHours.toLocaleString('en-US')}</div>
                    </div>
                  )}
                  {totalTrips > 0 && (
                    <div className="bg-[var(--accent)]/10 border border-[var(--accent)]/30 rounded-md p-4 min-w-[180px]">
                      <div className="text-[var(--accent-text)] text-xs mb-1 font-semibold">إجمالي النقلات</div>
                      <div className="text-[var(--text-dark)] font-bold text-2xl">{totalTrips.toLocaleString('en-US')}</div>
                    </div>
                  )}
                  {totalTrips > 0 && capacities.size > 0 && (
                    <div className="bg-[var(--accent)]/10 border border-[var(--accent)]/30 rounded-md p-4 min-w-[180px]">
                      <div className="text-[var(--accent-text)] text-xs mb-1 font-semibold">تكعيب النقلة (م³)</div>
                      <div className="text-[var(--text-dark)] font-bold text-2xl">{capacities.size === 1 ? [...capacities][0].toLocaleString('en-US') : 'متفاوت'}</div>
                    </div>
                  )}
                  {totalMeters > 0 && (
                    <div className="bg-[var(--accent)]/10 border border-[var(--accent)]/30 rounded-md p-4 min-w-[180px]">
                      <div className="text-[var(--accent-text)] text-xs mb-1 font-semibold">إجمالي الأمتار (م³)</div>
                      <div className="text-[var(--text-dark)] font-bold text-2xl">{totalMeters.toLocaleString('en-US')}</div>
                    </div>
                  )}
                </div>
              )}

              {multiClient && perClient.length > 0 && (
                <div className="mt-5 rounded-md border border-[var(--border)] overflow-hidden">
                  <div className="px-4 py-2.5 bg-[var(--bg-light)] border-b border-[var(--border)] text-sm font-bold text-[var(--text-dark)]">إجمالي كل شركة</div>
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="text-[var(--muted)] text-xs">
                        <th className="text-center px-4 py-2 border-b border-[var(--border)]">العميل</th>
                        <th className="text-center px-4 py-2 border-b border-[var(--border)]">عدد العمليات</th>
                        <th className="text-center px-4 py-2 border-b border-[var(--border)]">الساعات</th>
                        <th className="text-center px-4 py-2 border-b border-[var(--border)]">النقلات</th>
                        <th className="text-center px-4 py-2 border-b border-[var(--border)]">الأمتار (م³)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {perClient.map((r) => (
                        <tr key={r.name}>
                          <td className="text-center px-4 py-2 border-b border-[var(--border)] font-medium">{r.name}</td>
                          <td className="text-center px-4 py-2 border-b border-[var(--border)]">{r.count.toLocaleString('en-US')}</td>
                          <td className="text-center px-4 py-2 border-b border-[var(--border)]">{r.hours ? r.hours.toLocaleString('en-US') : '—'}</td>
                          <td className="text-center px-4 py-2 border-b border-[var(--border)]">{r.trips ? r.trips.toLocaleString('en-US') : '—'}</td>
                          <td className="text-center px-4 py-2 border-b border-[var(--border)]">{r.meters ? r.meters.toLocaleString('en-US') : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
