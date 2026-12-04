import Attachments from '../common/Attachments'
import { canEditSupply, EDIT_WINDOW_DAYS } from '../../utils/editWindow'

/**
 * تفاصيل توريد (زي تفاصيل العملية): بيتفتح بالضغط على الصف في سجل التوريدات.
 * زرار «تعديل» للمدير أو لمستخدم سجّل التوريد ده بنفسه (نفس قاعدة سجل العمليات).
 */
export default function SupplyDetail({ supply, currentUser, onClose, onEdit }) {
  if (!supply) return null

  const isManager = currentUser.role === 'manager'
  const canEdit = canEditSupply(supply, currentUser) && supply.is_active !== false
  // صاحب التوريد (مش مدير) بس عدّى مدة التعديل
  const lockedByAge = !isManager && supply.created_by === currentUser.id && supply.is_active !== false && !canEdit

  const rows = [
    { label: 'رقم التوريد', value: supply.id },
    { label: 'سجّله', value: supply.creator_name || '—' },
    { label: 'التاريخ', value: supply.supply_date },
    { label: 'البند', value: supply.supply_items ? `${supply.supply_items.name} (${supply.supply_items.code})` : '—' },
    { label: 'العميل', value: supply.clients ? `${supply.clients.name} (${supply.clients.code})` : '—' },
    { label: 'عدد النقلات', value: supply.trip_count ?? '—' },
    { label: 'تكعيب النقلة (م³)', value: supply.cubic_capacity ?? '—' },
    { label: 'إجمالي الأمتار', value: supply.total_meters != null ? Number(supply.total_meters).toLocaleString('en-US') : '—' },
    { label: 'ملاحظات', value: supply.notes || '—' },
    ...(supply.updated_at
      ? [{ label: 'آخر تعديل', value: new Date(supply.updated_at).toLocaleString('ar-EG-u-nu-latn') }]
      : []),
  ]

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="w-full max-w-xl max-h-[92vh] overflow-y-auto bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6">
          <div className="flex justify-between items-center mb-5">
            <h3 className="text-lg font-bold text-[var(--text-dark)]">تفاصيل التوريد</h3>
            <button onClick={onClose} className="text-[var(--muted)] hover:text-[var(--text-dark)] text-xl leading-none">
              ✕
            </button>
          </div>

          {supply.is_active === false && (
            <div className="mb-4 px-3.5 py-2.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-sm">
              🗑 التوريد ده محذوف ومش داخل في أي كشف أو حساب.
            </div>
          )}

          <div className="space-y-2">
            {rows.map((r) => (
              <div key={r.label} className="flex justify-between gap-4 px-4 py-2.5 rounded-md bg-[var(--bg-light)] border border-[var(--border)]">
                <span className="text-[var(--muted)] text-sm">{r.label}</span>
                <span className="text-[var(--text-dark)] text-sm font-semibold text-left">{r.value}</span>
              </div>
            ))}
          </div>

          <Attachments supplyId={supply.id} currentUser={currentUser} />

          {lockedByAge && (
            <p className="mt-4 text-xs text-center text-[var(--muted)]">
              مينفعش تعدّل توريد أقدم من {EDIT_WINDOW_DAYS} يوم — كلّم مدير النظام لو محتاج تغيير.
            </p>
          )}
          <div className="flex gap-3 mt-6">
            {canEdit && (
              <button
                onClick={onEdit}
                className="flex-1 py-2.5 rounded-md bg-[var(--primary)] text-white font-bold text-sm hover:bg-[var(--primary-hover)] transition-colors"
              >
                ✏️ تعديل التوريد
              </button>
            )}
            <button
              onClick={onClose}
              className="flex-1 py-2.5 rounded-md bg-[var(--surface)] border border-[var(--border)] text-[var(--text-dark)] font-semibold text-sm hover:bg-[var(--bg-light)] transition-colors"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
