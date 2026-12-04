import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { useToast } from '../common/Toast'

// كل الحقول اللي تتغيّر لازم تظهر هنا، خصوصًا الأسعار والصافي، عشان أي تعديل في السعر ما يعدّيش من غير ما يبان
const FIELD_LABELS = {
  operation_type: 'نوع العملية',
  operation_date: 'التاريخ',
  supplier_id: 'المورد',
  client_id: 'العميل',
  equipment_id: 'المعدة',
  hours: 'عدد الساعات',
  trip_count: 'عدد النقلات',
  cubic_capacity_used: 'تكعيب النقلة',
  fuel_liters: 'كمية السولار',
  advance_amount: 'مبلغ الدفعة',
  hourly_rate_used: 'سعر الساعة المستخدم',
  meter_price_used: 'سعر المتر المستخدم',
  fuel_price_used: 'سعر لتر السولار المستخدم',
  tax_exempt: 'إعفاء ضريبي',
  net_amount: 'الصافي',
  notes: 'البيان',
  is_active: 'الحالة',
}

// الحقول اللي قيمتها رقم تعريفي (بنعرض اسمها بدل الرقم)
const LOOKUP_FIELDS = ['supplier_id', 'client_id', 'equipment_id']

// سجل تغييرات البيانات الأساسية (الموردين/العملاء/المعدات) — بيتسجّل تلقائي من القاعدة
const MASTER_FIELD_LABELS = {
  name: 'الاسم',
  type: 'نوع المعدة',
  opening_balance: 'الرصيد السابق',
  tax_exempt: 'الإعفاء الضريبي',
  status: 'الحالة',
  pricing_type: 'نوع التسعير',
  hourly_rate: 'سعر الساعة',
  meter_rate: 'سعر المتر',
  category: 'التصنيف (مياه)',
  default_haul_route_id: 'الوجهة الافتراضية',
  rate: 'سعر المتر',
  site_id: 'الموقع',
  extract_mode: 'نوع حساب المستخلص',
  extract_label: 'اسم البند في المستخلص',
  extract_sheet: 'مكان الظهور في المستخلصات',
  extract_unit: 'وحدة العرض في المستخلص',
}
const MASTER_TABLE_LABELS = {
  haul_routes: 'وجهة',
  suppliers: 'مورد',
  clients: 'عميل',
  equipment: 'معدة',
  client_prices: 'سعر مستخلص',
  client_extract_openings: 'كمية سابقة',
  client_opening_money: 'رصيد سابق (مستخلص)',
}

export default function AuditLog() {
  const showToast = useToast()
  const [logs, setLogs] = useState([])
  const [loading, setLoading] = useState(true)
  const [masterLogs, setMasterLogs] = useState([])
  const [extraNames, setExtraNames] = useState({ sites: new Map(), routes: new Map() })
  const [names, setNames] = useState({ supplier_id: new Map(), client_id: new Map(), equipment_id: new Map(), users: new Map() })

  useEffect(() => {
    loadLogs()
  }, [])

  async function loadLogs() {
    setLoading(true)
    const { data, error } = await supabase
      .from('operations_audit')
      .select('id, operation_id, action, changed_at, old_data, new_data, changed_by')
      .order('changed_at', { ascending: false })
      .limit(100)

    if (!error) setLogs(data || [])

    const { data: mLogs } = await supabase
      .from('master_data_audit')
      .select('id, table_name, record_id, field, old_value, new_value, changed_by, changed_at')
      .order('changed_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(100)
    setMasterLogs(mLogs || [])

    // أسماء الموردين والعملاء والمعدات ومين عدّل، عشان السجل يبقى مفهوم بدل أرقام
    const [sup, cli, eq, usr, sit, rts] = await Promise.all([
      supabase.from('suppliers').select('id, name'),
      supabase.from('clients').select('id, name'),
      supabase.from('equipment').select('id, type'),
      supabase.from('profiles').select('id, full_name'),
      supabase.from('sites').select('id, name'),
      supabase.from('haul_routes').select('id, name'),
    ])
    setExtraNames({
      sites: new Map((sit.data || []).map((r) => [String(r.id), r.name])),
      routes: new Map((rts.data || []).map((r) => [String(r.id), r.name])),
    })
    setNames({
      supplier_id: new Map((sup.data || []).map((r) => [String(r.id), r.name])),
      client_id: new Map((cli.data || []).map((r) => [String(r.id), r.name])),
      equipment_id: new Map((eq.data || []).map((r) => [String(r.id), r.type])),
      users: new Map((usr.data || []).map((r) => [String(r.id), r.full_name])),
    })
    setLoading(false)
  }

  function formatValue(key, value) {
    if (value === null || value === undefined || value === '') return '—'
    if (LOOKUP_FIELDS.includes(key)) return names[key].get(String(value)) || `#${value}`
    if (key === 'is_active') return value ? 'نشطة' : 'محذوفة'
    if (key === 'tax_exempt') return value ? 'نعم' : 'لا'
    return String(value)
  }

  function formatMasterValue(field, value) {
    if (value === null || value === undefined || value === '') return '—'
    if (field === 'tax_exempt') return value === 'true' ? 'معفى' : 'عادي'
    if (field === 'pricing_type') return value === 'per_meter' ? 'بالمتر' : value === 'hourly' ? 'بالساعة' : value
    if (field === 'site_id') return extraNames.sites.get(String(value)) || `#${value}`
    if (field === 'default_haul_route_id') return extraNames.routes.get(String(value)) || `#${value}`
    if (field === 'opening_balance' || field === 'hourly_rate' || field === 'meter_rate' || field === 'rate') {
      const n = Number(value)
      return Number.isFinite(n) ? n.toLocaleString('en-US') : value
    }
    return String(value)
  }

  function masterRecordName(table, id) {
    // جداول إعداد المستخلص (client_*) record_id فيها هو رقم العميل
    if (table === 'haul_routes') return extraNames.routes.get(String(id)) || `#${id}`
    const key = table === 'suppliers' ? 'supplier_id' : table === 'equipment' ? 'equipment_id' : 'client_id'
    return names[key].get(String(id)) || `#${id}`
  }

  function getChangedFields(oldData, newData) {
    if (!oldData || !newData) return []
    const changes = []
    for (const key of Object.keys(FIELD_LABELS)) {
      if (String(oldData[key]) !== String(newData[key])) {
        changes.push({
          label: FIELD_LABELS[key],
          key,
          from: oldData[key],
          to: newData[key],
        })
      }
    }
    return changes
  }

  function actionLabel(action) {
    return action === 'delete'
      ? { text: 'حذف', color: 'bg-red-50 text-red-600 border-red-200' }
      : { text: 'تعديل', color: 'bg-[var(--accent)]/15 text-[var(--accent-text)] border-[var(--accent)]/40' }
  }

  async function deleteLog(id) {
    const { error } = await supabase.from('operations_audit').delete().eq('id', id)
    if (error) {
      showToast('حدث خطأ أثناء الحذف: ' + error.message, 'error')
      return
    }
    setLogs((prev) => prev.filter((l) => l.id !== id))
  }

  async function clearAllLogs() {
    if (logs.length === 0) return
    // الشاشة بتعرض آخر 100 سطر بس، لكن المسح بيشمل الجدول كله — فبنجيب العدد الحقيقي ونقوله للمدير
    const { count, error: countError } = await supabase
      .from('operations_audit')
      .select('id', { count: 'exact', head: true })
    const total = countError || count == null ? null : count
    const confirmed = window.confirm(
      total != null && total > logs.length
        ? `الشاشة بتعرض آخر ${logs.length} سطر بس، لكن المسح هيشيل السجل كله (${total} سطر) ومش هتقدر ترجّعه. متأكد؟`
        : `متأكد إنك عايز تمسح كل سجل التعديلات (${total ?? logs.length} سطر)؟ الخطوة دي نهائية.`
    )
    if (!confirmed) return
    const { error } = await supabase.from('operations_audit').delete().not('id', 'is', null)
    if (error) {
      showToast('حدث خطأ أثناء المسح: ' + error.message, 'error')
      return
    }
    setLogs([])
    showToast('اتمسح السجل كله', 'success')
  }

  // فلاتر السجل (شكل بس — بتفلتر اللي اتحمّل في الشاشة)
  const [fUser, setFUser] = useState('')
  const [fType, setFType] = useState('all')
  const userOptions = [...new Set(logs.map((l) => String(l.changed_by || '')).filter(Boolean))]
  const visibleLogs = logs.filter((l) => {
    if (fType !== 'all' && l.action !== fType) return false
    if (fUser && String(l.changed_by || '') !== fUser) return false
    return true
  })

  return (
    <div className="max-w-[1600px] mx-auto p-6">
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm">
        <div className="p-6 border-b border-[var(--border)] flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-[var(--text-dark)]">سجل التعديلات</h2>
            <p className="text-[var(--muted)] text-sm mt-1">آخر 100 تعديل أو حذف على العمليات</p>
          </div>
          {logs.length > 0 && (
            <button
              onClick={clearAllLogs}
              className="text-xs text-red-600 hover:underline font-semibold whitespace-nowrap"
            >
              🗑 امسح كل السجل
            </button>
          )}
        </div>

        <div className="px-6 py-3 border-b border-[var(--border)] flex flex-wrap items-center gap-3 bg-[var(--surface)]">
          <select
            value={fType}
            onChange={(e) => setFType(e.target.value)}
            className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm text-[var(--text-dark)] outline-none focus:border-[var(--accent)]"
          >
            <option value="all">الكل</option>
            <option value="update">تعديل</option>
            <option value="delete">حذف</option>
          </select>
          <select
            value={fUser}
            onChange={(e) => setFUser(e.target.value)}
            className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm text-[var(--text-dark)] outline-none focus:border-[var(--accent)]"
          >
            <option value="">كل المستخدمين</option>
            {userOptions.map((id) => (
              <option key={id} value={id}>{names.users.get(id) || 'مستخدم'}</option>
            ))}
          </select>
          <span className="text-xs text-[var(--muted)] ms-auto">عرض {visibleLogs.length} من {logs.length} حركة</span>
        </div>

        <div className="divide-y divide-[var(--border)]">
          {loading && (
            <div className="text-center py-10 text-[var(--muted)]">جارٍ التحميل...</div>
          )}

          {!loading && logs.length === 0 && (
            <div className="text-center py-10 text-[var(--muted)]">لا توجد تعديلات مسجلة بعد</div>
          )}

          {!loading && logs.length > 0 && visibleLogs.length === 0 && (
            <div className="text-center py-10 text-[var(--muted)]">مفيش حركة مطابقة للفلتر</div>
          )}

          {!loading && visibleLogs.map((log) => {
            const changes = getChangedFields(log.old_data, log.new_data)
            const action = actionLabel(log.action)

            return (
              <div key={log.id} className="px-5 py-3.5">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className={`text-xs px-2.5 py-1 rounded-full border font-medium ${action.color}`}>
                      {action.text}
                    </span>
                    <span className="text-sm text-[var(--text-dark)] font-medium">
                      عملية #{log.operation_id}
                    </span>
                  </div>
                  <span className="text-xs text-[var(--muted)] flex items-center gap-3">
                    {log.changed_by ? `${names.users.get(String(log.changed_by)) || 'مستخدم'} — ` : ''}
                    {new Date(log.changed_at).toLocaleString('ar-EG-u-nu-latn')}
                    <button
                      onClick={() => deleteLog(log.id)}
                      className="text-[var(--muted)] hover:text-red-500 hover:underline text-xs"
                      title="مسح السطر ده من السجل"
                    >
                      مسح السطر
                    </button>
                  </span>
                </div>

                {log.action === 'update' && changes.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {changes.map((c, i) => (
                      <div key={i} className="text-xs text-[var(--muted)] flex items-center gap-2">
                        <span className="font-medium text-[var(--text-dark)]">{c.label}:</span>
                        <span className="line-through text-red-500">{formatValue(c.key, c.from)}</span>
                        <span>←</span>
                        <span className="text-green-600 font-medium">{formatValue(c.key, c.to)}</span>
                      </div>
                    ))}
                  </div>
                )}

                {log.action === 'update' && changes.length === 0 && (
                  <p className="text-xs text-[var(--muted)] mt-1">لا تغييرات ظاهرة (قد تكون قيم محسوبة تلقائيًا فقط)</p>
                )}

                {log.action === 'delete' && (
                  <p className="text-xs text-[var(--muted)] mt-1">تم حذف هذه العملية (إلغاء تفعيل)</p>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* ---------- تغييرات البيانات الأساسية ---------- */}
      <div className="mt-6 bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm">
        <div className="p-6 border-b border-[var(--border)]">
          <h2 className="text-xl font-bold text-[var(--text-dark)]">تغييرات البيانات الأساسية</h2>
          <p className="text-[var(--muted)] text-sm mt-1">
            آخر 100 تغيير في الموردين والعملاء والمعدات (الرصيد السابق، الإعفاء الضريبي، الأسعار، الموقع، الحالة). بيتسجّل تلقائي ومينفعش يتمسح من هنا.
          </p>
        </div>
        <div className="divide-y divide-[var(--border)]">
          {!loading && masterLogs.length === 0 && (
            <div className="text-center py-8 text-[var(--muted)]">مفيش تغييرات مسجّلة لسه</div>
          )}
          {masterLogs.map((m) => (
            <div key={m.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-xs px-2.5 py-1 rounded-full border bg-[var(--bg-light)] border-[var(--border)] text-[var(--muted)]">
                  {MASTER_TABLE_LABELS[m.table_name] || m.table_name}
                </span>
                <span className="font-medium text-[var(--text-dark)]">{masterRecordName(m.table_name, m.record_id)}</span>
                <span className="text-[var(--muted)]">— {MASTER_FIELD_LABELS[m.field] || m.field}:</span>
                <span className="line-through text-red-500 text-xs">{formatMasterValue(m.field, m.old_value)}</span>
                <span className="text-xs">←</span>
                <span className="text-green-600 font-medium text-xs">{formatMasterValue(m.field, m.new_value)}</span>
              </div>
              <span className="text-xs text-[var(--muted)]">
                {m.changed_by ? `${names.users.get(String(m.changed_by)) || 'مستخدم'} — ` : ''}
                {new Date(m.changed_at).toLocaleString('ar-EG-u-nu-latn')}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}