import { useState, useEffect } from 'react'
import { usePersistentState } from '../../utils/usePersistentState'
import { supabase } from '../../lib/supabaseClient'
import { fetchAll } from '../../utils/fetchAll'
import SearchableMultiSelect from '../common/SearchableMultiSelect'
import { useToast } from '../common/Toast'
import PurgeConfirm from '../common/PurgeConfirm'
import { purgeSupplies } from '../../utils/purge'
import SupplyDetail from './SupplyDetail'
import SupplyEdit from './SupplyEdit'
import { canEditSupply } from '../../utils/editWindow'
import { scopeClientsQuery, scopeSuppliesQuery } from '../../utils/siteScope'
import { useSiteOptions } from '../../utils/useSiteOptions'
import { usePrintName, periodPart } from '../../utils/printName'

export default function SupplyList({ currentUser, initialFilters }) {
  const showToast = useToast()
  const [supplies, setSupplies] = useState([])
  const [loading, setLoading] = useState(true)
  const [fromDate, setFromDate] = usePersistentState('eq_supplylist_from', '')
  const [toDate, setToDate] = usePersistentState('eq_supplylist_to', '')
  usePrintName('سجل التوريدات', periodPart(fromDate, toDate))
  const [searchText, setSearchText] = usePersistentState('eq_supplylist_search', '')
  const [focus, setFocus] = useState(initialFilters || null)
  const [pendingDeleteId, setPendingDeleteId] = useState(null) // ضغطة أولى على 🗑 = تأكيد
  // زي سجل العمليات: تفاصيل + تعديل + حذف جماعي + محذوفات (التوريد المحذوف بيتخبّى ومابيدخلش في أي حساب، وتقدر ترجّعه)
  const [showDeleted, setShowDeleted] = usePersistentState('eq_supplylist_show_deleted', false)
  const [selectedSupply, setSelectedSupply] = useState(null)
  const [editingSupply, setEditingSupply] = useState(null)
  const [selectedIds, setSelectedIds] = useState(new Set())
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false)
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const [purgeOpen, setPurgeOpen] = useState(false) // تأكيد الحذف النهائي (صاحب النظام بس)
  const [purging, setPurging] = useState(false)
  const isManager = currentUser?.role === 'manager'
  const isOwner = isManager && !!currentUser?.is_owner

  // حذف نهائي للتوريدات المحدّدة (المحذوفة بس): بتتمسح بمرفقاتها وسجل تعديلاتها، ومالهاش رجوع
  async function handlePurge() {
    setPurging(true)
    const ids = [...selectedIds]
    const { deleted, error } = await purgeSupplies(ids)
    setPurging(false)
    setPurgeOpen(false)
    if (error) showToast('حدث خطأ: ' + (error.message || error), 'error')
    if (deleted > 0) showToast(`تم الحذف النهائي لـ ${deleted} توريد`, 'success')
    setSelectedIds(new Set())
    await loadSupplies()
  }

  const [filterLists, setFilterLists] = useState({ clients: [], items: [] })
  const [fClientIds, setFClientIds] = usePersistentState('eq_supplylist_clients', [])
  const [fItemIds, setFItemIds] = usePersistentState('eq_supplylist_items', [])
  const [fSiteIds, setFSiteIds] = usePersistentState('eq_supplylist_sites', []) // فلتر الموقع (موقع واحد أو أكتر)
  const siteOptions = useSiteOptions()

  useEffect(() => {
    // الفلاتر (التواريخ وغيرها) بتفضل زي ما هي طول الجلسة، بنغيّر بس الـ focus القادم من البحث
    setFocus(initialFilters || null)
    // جاي من إشعار/بحث على توريد بالذات: نفتحه على كل الفترات (ولو محذوف نفتح المحذوفات)
    if (initialFilters?.supplyId) {
      setFromDate('')
      setToDate('')
      setShowDeleted(!!initialFilters.deleted)
    }
  }, [initialFilters])

  useEffect(() => {
    ;(async () => {
      let clientsQuery = supabase.from('clients').select('id, name, site_id').eq('status', 'نشط').order('name')
      clientsQuery = scopeClientsQuery(clientsQuery, currentUser)
      const [c, i] = await Promise.all([
        clientsQuery,
        supabase.from('supply_items').select('id, name').eq('status', 'نشط').order('name'),
      ])
      setFilterLists({ clients: c.data || [], items: i.data || [] })
    })()
  }, [])

  useEffect(() => {
    loadSupplies()
  }, [fromDate, toDate, focus, fClientIds, fItemIds, fSiteIds, showDeleted])

  async function loadSupplies() {
    setLoading(true)

    // الاستعلام كدالة عشان fetchAll يجيب كل الصفحات (Supabase بترجّع 1000 صف بس في المرة)
    const buildQuery = () => {
      let query = supabase
        .from('supplies')
        .select(`
          id, supply_date, trip_count, cubic_capacity, total_meters, notes,
          client_id, item_id, created_by, is_active, updated_at,
          supply_items ( name, code ),
          clients ( name, code )
        `)
        .eq('is_active', !showDeleted)
        .order('supply_date', { ascending: false })

      // توريد بالذات (من إشعار أو بحث): بنجيبه هو بس، من غير الفلاتر المحفوظة
      if (focus?.supplyId) {
        query = query.eq('id', focus.supplyId)
        query = scopeSuppliesQuery(query, currentUser)
        return query
      }

      if (fromDate) query = query.gte('supply_date', fromDate)
      if (toDate) query = query.lte('supply_date', toDate)

      if (fClientIds.length > 0) query = query.in('client_id', fClientIds)
      if (fSiteIds.length > 0) query = query.in('site_id', fSiteIds)
      if (fItemIds.length > 0) query = query.in('item_id', fItemIds)

      // فلاتر جاية من البحث السريع
      if (focus?.clientId) query = query.eq('client_id', focus.clientId)
      if (focus?.itemId) query = query.eq('item_id', focus.itemId)
      query = scopeSuppliesQuery(query, currentUser)
      return query.order('id', { ascending: false })
    }

    try {
      const rows = await fetchAll(buildQuery)
      // أسماء اللي سجّلوا التوريدات (للتفاصيل). لو القراءة اتمنعت بنكمّل من غيرها.
      const creatorIds = [...new Set(rows.map((r) => r.created_by).filter(Boolean))]
      let nameById = new Map()
      if (creatorIds.length > 0) {
        const { data: creators } = await supabase.from('profiles').select('id, full_name').in('id', creatorIds)
        nameById = new Map((creators || []).map((c) => [c.id, c.full_name]))
      }
      const enriched = rows.map((r) => ({ ...r, creator_name: nameById.get(r.created_by) || null }))
      setSupplies(enriched)
      if (focus?.supplyId) {
        const target = enriched.find((r) => r.id === focus.supplyId)
        if (target) setSelectedSupply(target)
      }
      setSelectedIds(new Set())
    } catch (err) {
      console.error('Error loading supplies:', err)
      showToast('تعذّر تحميل التوريدات: ' + (err.message || err), 'error')
    }
    setLoading(false)
  }

  function toggleSelect(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAllVisible(ids) {
    setSelectedIds((prev) => {
      const allSelected = ids.every((id) => prev.has(id))
      if (allSelected) {
        const next = new Set(prev)
        ids.forEach((id) => next.delete(id))
        return next
      }
      return new Set([...prev, ...ids])
    })
  }

  // حذف (is_active=false) أو استرجاع (is_active=true) لمجموعة توريدات. بيتأكد إن التغيير اتنفّذ فعلًا
  // (الصلاحيات ممكن تمنعه من غير خطأ)، وبيشيلهم من القايمة على طول من غير إعادة تحميل.
  async function setActive(ids, active) {
    const done = new Set()
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200)
      const { data, error } = await supabase.from('supplies').update({ is_active: active }).in('id', chunk).select('id')
      if (error) {
        showToast('حدث خطأ: ' + error.message, 'error')
        break
      }
      ;(data || []).forEach((r) => done.add(r.id))
    }
    if (done.size > 0) {
      setSupplies((prev) => prev.filter((x) => !done.has(x.id)))
      setSelectedIds((prev) => {
        const next = new Set(prev)
        done.forEach((id) => next.delete(id))
        return next
      })
      showToast(active ? `تم استرجاع ${done.size} توريد` : `تم حذف ${done.size} توريد (تقدر ترجّعه من المحذوفات)`, 'success')
    }
    if (done.size < ids.length && done.size > 0) {
      showToast(`اتنفّذ ${done.size} من ${ids.length} بس، الباقي الصلاحيات منعته`, 'error')
    } else if (done.size === 0 && ids.length > 0) {
      showToast('ماحصلش أي تغيير — الصلاحيات ممكن تكون منعت التوريد', 'error')
    }
    return done.size
  }

  async function handleBulkDelete() {
    setBulkDeleting(true)
    await setActive([...selectedIds], false)
    setBulkDeleting(false)
    setConfirmBulkDelete(false)
  }

  async function handleBulkRestore() {
    setBulkDeleting(true)
    await setActive([...selectedIds], true)
    setBulkDeleting(false)
  }

  // زرار 🗑 على الصف: الضغطة الأولى بتطلب تأكيد، والتانية بتحذف
  async function handleDelete(id) {
    if (pendingDeleteId !== id) {
      setPendingDeleteId(id)
      setTimeout(() => setPendingDeleteId((cur) => (cur === id ? null : cur)), 4000)
      return
    }
    setPendingDeleteId(null)
    await setActive([id], false)
  }

  const clientOptions = filterLists.clients
    .filter((c) => fSiteIds.length === 0 || fSiteIds.includes(c.site_id))
    .map((c) => ({ value: c.id, label: c.name }))
  const itemOptions = filterLists.items.map((i) => ({ value: i.id, label: i.name }))

  // بحث تفصيلي حر في النتائج المحمّلة
  const visibleSupplies = supplies.filter((s) => {
    if (!searchText.trim()) return true
    const q = searchText.trim().toLowerCase()
    const haystack = [
      s.clients?.name,
      s.supply_items?.name,
      s.notes,
      s.supply_date,
      s.trip_count,
      s.cubic_capacity,
      s.total_meters,
    ]
      .filter((v) => v !== null && v !== undefined)
      .join(' ')
      .toLowerCase()
    return haystack.includes(q)
  })

  return (
    <div className="max-w-[1600px] mx-auto p-6">
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm">
        <div className="p-6 border-b border-[var(--border)]">
          <div className="flex flex-wrap gap-4 items-end justify-between mb-4">
            <h2 className="text-xl font-bold text-[var(--text-dark)]">سجل التوريدات</h2>
            <div className="flex flex-wrap gap-2">
              {isManager && (
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleted(!showDeleted)
                    setPendingDeleteId(null)
                    setSelectedIds(new Set())
                  }}
                  className={`px-4 py-2 rounded-md text-sm font-semibold border transition-colors ${
                    showDeleted
                      ? 'bg-[var(--primary)] text-white border-[var(--primary)] hover:bg-[var(--primary-hover)]'
                      : 'bg-[var(--surface)] text-[var(--text-dark)] border-[var(--border)] hover:bg-[var(--bg-light)]'
                  }`}
                >
                  {showDeleted ? '↩ الرجوع للتوريدات' : '🗑 المحذوفات'}
                </button>
              )}
              <button
                onClick={() => window.print()}
                className="text-sm px-4 py-2 rounded-md bg-[var(--bg-light)] border border-[var(--border)] text-[var(--text-dark)] font-semibold hover:bg-[var(--border)] transition-colors"
              >
                طباعة
              </button>
            </div>
          </div>

          <div className="mb-4">
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="🔍 ابحث بالتفصيل (عميل، بند، ملاحظات، تاريخ، تكعيب...)"
              className="w-full max-w-md bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-sm text-[var(--text-dark)] outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="flex flex-wrap gap-3 items-end mb-4">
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
          </div>

          <div className="flex flex-wrap gap-3 items-end justify-between mb-4">
            <div className="flex flex-wrap gap-3 items-end">
              <div className="min-w-[180px]">
                <SearchableMultiSelect
                  label="الموقع"
                  options={siteOptions}
                  values={fSiteIds}
                  onChange={setFSiteIds}
                  placeholder="كل المواقع"
                  itemLabel="موقع"
                />
              </div>
              <div className="min-w-[180px]">
                <SearchableMultiSelect
                  label="العميل"
                  options={clientOptions}
                  values={fClientIds}
                  onChange={setFClientIds}
                  placeholder="كل العملاء"
                  itemLabel="عميل"
                />
              </div>
              <div className="min-w-[180px]">
                <SearchableMultiSelect
                  label="البند"
                  options={itemOptions}
                  values={fItemIds}
                  onChange={setFItemIds}
                  placeholder="كل البنود"
                  itemLabel="بند"
                />
              </div>
            </div>

            {(fClientIds.length > 0 || fItemIds.length > 0 || fSiteIds.length > 0 || searchText || focus) && (
              <button
                onClick={() => {
                  setFClientIds([])
                  setFItemIds([])
                  setFSiteIds([])
                  setSearchText('')
                  setFocus(null)
                }}
                className="text-sm px-4 py-2 rounded-md bg-[var(--bg-light)] border border-[var(--border)] text-[var(--muted)] font-semibold hover:bg-[var(--border)] transition-colors"
              >
                مسح الفلاتر
              </button>
            )}
          </div>

          {focus && (
            <div className="px-4 py-3 bg-[var(--accent)]/10 border border-[var(--accent)]/30 rounded-md flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[var(--accent-text)]">🔍 نتائج البحث مفلترة:</span>
              <span className="text-xs text-[var(--text-dark)]">
                {[focus.clientId && 'عميل محدد', focus.itemId && 'بند محدد'].filter(Boolean).join(' • ')}
              </span>
            </div>
          )}
        </div>

        {showDeleted && (
          <div className="px-6 py-3 bg-amber-50 border-b border-amber-200 text-sm text-amber-800">
            🗑 بتشوف التوريدات المحذوفة. دي مش داخلة في أي كشف أو حساب. اختار اللي عايز ترجّعه واضغط «استرجاع».
            {isOwner && visibleSupplies.length > 0 && (
              <button
                onClick={() => setSelectedIds(new Set(visibleSupplies.map((x) => x.id)))}
                className="mr-3 text-xs px-3 py-1 rounded-full bg-[var(--surface)] border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100"
              >
                تحديد كل المحذوفات ({visibleSupplies.length.toLocaleString('en-US')})
              </button>
            )}
          </div>
        )}

        {isManager && selectedIds.size > 0 && (
          <div className="px-6 py-3 bg-red-50 border-b border-red-200 flex flex-wrap items-center gap-3">
            <span className="text-sm font-semibold text-red-700">محدد {selectedIds.size} توريد</span>
            {showDeleted ? (
              <>
                <button
                  onClick={handleBulkRestore}
                  disabled={bulkDeleting}
                  className="text-sm px-4 py-1.5 rounded-md bg-[var(--primary)] text-white font-semibold hover:bg-[var(--primary-hover)] transition-colors disabled:bg-[var(--muted)]"
                >
                  {bulkDeleting ? 'جارٍ الاسترجاع...' : '↩ استرجاع المحدد'}
                </button>
                {isOwner && (
                  <button
                    onClick={() => setPurgeOpen(true)}
                    className="text-sm px-4 py-1.5 rounded-md bg-red-600 text-white font-semibold hover:bg-red-700 transition-colors"
                  >
                    ⛔ حذف نهائي للمحدد
                  </button>
                )}
              </>
            ) : !confirmBulkDelete ? (
              <button
                onClick={() => setConfirmBulkDelete(true)}
                className="text-sm px-4 py-1.5 rounded-md bg-red-600 text-white font-semibold hover:bg-red-700 transition-colors"
              >
                🗑️ حذف المحدد
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-sm text-red-700">متأكد إنك عايز تحذف {selectedIds.size} توريد؟ هيتنقلوا للمحذوفات وتقدر ترجّعهم.</span>
                <button
                  onClick={handleBulkDelete}
                  disabled={bulkDeleting}
                  className="text-sm px-4 py-1.5 rounded-md bg-red-600 text-white font-semibold hover:bg-red-700 transition-colors disabled:bg-[var(--muted)]"
                >
                  {bulkDeleting ? 'جارٍ الحذف...' : 'نعم، احذف'}
                </button>
                <button
                  onClick={() => setConfirmBulkDelete(false)}
                  className="text-sm px-4 py-1.5 rounded-md bg-[var(--surface)] border border-[var(--border)] text-[var(--text-dark)] font-semibold hover:bg-[var(--bg-light)] transition-colors"
                >
                  إلغاء
                </button>
              </div>
            )}
            <button onClick={() => setSelectedIds(new Set())} className="text-xs text-[var(--muted)] hover:underline mr-auto">
              إلغاء التحديد
            </button>
          </div>
        )}

        <div className="print-area overflow-x-auto">
          <table className="w-full text-sm border-collapse border border-[var(--border)]">
            <thead>
              <tr className="text-[var(--muted)] text-xs">
                {isManager && (
                  <th className="px-3 py-4 bg-[var(--bg-light)] border border-[var(--border)] print:hidden">
                    <input
                      type="checkbox"
                      checked={visibleSupplies.length > 0 && visibleSupplies.every((x) => selectedIds.has(x.id))}
                      onChange={() => toggleSelectAllVisible(visibleSupplies.map((x) => x.id))}
                    />
                  </th>
                )}
                <th className="text-center px-4 py-4 bg-[var(--bg-light)] border border-[var(--border)]">#</th>
                <th className="text-center px-4 py-4 bg-[var(--bg-light)] border border-[var(--border)]">التاريخ</th>
                <th className="text-center px-4 py-4 bg-[var(--bg-light)] border border-[var(--border)]">البند</th>
                <th className="text-center px-4 py-4 bg-[var(--bg-light)] border border-[var(--border)]">العميل</th>
                <th className="text-center px-4 py-4 bg-[var(--bg-light)] border border-[var(--border)]">عدد النقلات</th>
                <th className="text-center px-4 py-4 bg-[var(--bg-light)] border border-[var(--border)]">تكعيب النقلة (م³)</th>
                <th className="text-center px-4 py-4 bg-[var(--bg-light)] border border-[var(--border)]">إجمالي الأمتار</th>
                <th className="text-center px-4 py-4 bg-[var(--bg-light)] border border-[var(--border)]">ملاحظات</th>
                <th className="text-center px-4 py-4 bg-[var(--bg-light)] border border-[var(--border)] print:hidden">{showDeleted ? 'استرجاع' : 'حذف'}</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={isManager ? 10 : 9} className="text-center py-10 text-[var(--muted)] border border-[var(--border)]">جارٍ التحميل...</td></tr>
              )}
              {!loading && visibleSupplies.length === 0 && (
                <tr><td colSpan={isManager ? 10 : 9} className="text-center py-10 text-[var(--muted)] border border-[var(--border)]">لا توجد توريدات</td></tr>
              )}
              {!loading && visibleSupplies.map((s, idx) => (
                <tr
                  key={s.id}
                  onClick={() => setSelectedSupply(s)}
                  className={`cursor-pointer transition-colors hover:bg-[var(--accent)]/10 ${idx % 2 === 0 ? 'bg-transparent' : 'bg-[var(--bg-light)]/60'}`}
                >
                  {isManager && (
                    <td className="px-3 py-3 text-center border border-[var(--border)] print:hidden" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked={selectedIds.has(s.id)} onChange={() => toggleSelect(s.id)} />
                    </td>
                  )}
                  <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">{idx + 1}</td>
                  <td className="px-4 py-3 text-[var(--text-dark)] whitespace-nowrap border border-[var(--border)] text-center">{s.supply_date}</td>
                  <td className="px-4 py-3 text-[var(--text-dark)] font-medium border border-[var(--border)] text-center">{s.supply_items?.name || '—'}</td>
                  <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">{s.clients?.name || '—'}</td>
                  <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">{s.trip_count}</td>
                  <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">{s.cubic_capacity}</td>
                  <td className="px-4 py-3 text-[var(--text-dark)] font-bold border border-[var(--border)] text-center">{s.total_meters?.toLocaleString('en-US')}</td>
                  <td className="px-4 py-3 text-[var(--muted)] border border-[var(--border)] text-center">{s.notes || '—'}</td>
                  <td
                    className="px-3 py-3 border border-[var(--border)] text-center whitespace-nowrap print:hidden"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {showDeleted ? (
                      isManager && (
                        <button
                          onClick={() => setActive([s.id], true)}
                          className="text-xs px-3 py-1.5 rounded-md bg-[var(--surface)] border border-[var(--border)] text-[var(--link)] font-semibold hover:bg-[var(--bg-light)] transition-colors"
                        >
                          ↩ استرجاع
                        </button>
                      )
                    ) : (
                      canEditSupply(s, currentUser) && (
                        <button
                          onClick={() => handleDelete(s.id)}
                          className={`text-xs px-3 py-1.5 rounded-md font-semibold transition-colors ${
                            pendingDeleteId === s.id
                              ? 'bg-red-600 text-white hover:bg-red-700'
                              : 'bg-[var(--surface)] border border-[var(--border)] text-red-600 hover:bg-red-50'
                          }`}
                        >
                          {pendingDeleteId === s.id ? 'تأكيد الحذف؟' : '🗑'}
                        </button>
                      )
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {purgeOpen && (
        <PurgeConfirm title={`حذف نهائي لـ ${selectedIds.size.toLocaleString('en-US')} توريد`} busy={purging} onConfirm={handlePurge} onClose={() => setPurgeOpen(false)}>
          <p>التوريدات دي هتتمسح من السيستم تمامًا، كأنها عمر ما اتسجّلت.</p>
          <p>هيتمسح معاها: مرفقاتها (الصور والملفات) وسجل تعديلاتها.</p>
          <p>هيفضل سطر واحد في سجل الحذف النهائي فيه العدد وإنت ومتى، من غير أي تفاصيل.</p>
        </PurgeConfirm>
      )}

      {selectedSupply && !editingSupply && (
        <SupplyDetail
          supply={selectedSupply}
          currentUser={currentUser}
          onClose={() => setSelectedSupply(null)}
          onEdit={() => setEditingSupply(selectedSupply)}
        />
      )}

      {editingSupply && (
        <SupplyEdit
          supply={editingSupply}
          currentUser={currentUser}
          onClose={() => {
            setEditingSupply(null)
            setSelectedSupply(null)
          }}
          onSaved={() => {
            setEditingSupply(null)
            setSelectedSupply(null)
            loadSupplies()
          }}
        />
      )}
    </div>
  )
}
