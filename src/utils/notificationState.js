// منطق الإشعارات (نقي، من غير React) — متجرَّب بـ node.

// الإشعار «غير مقروء» لو: بعد علامة «تعليم الكل» (lastSeen)، ومش متقري هو نفسه بعد آخر تحديث ليه.
// reads = { [notificationId]: created_at اللي اتقري عنده }. لو الإشعار اتجمّع واتحدّث بعد ما اتقري (created_at اتغيّر) بيرجع غير مقروء.
export function isUnread(n, lastSeen, reads) {
  const created = new Date(n.created_at).getTime()
  if (lastSeen && created <= new Date(lastSeen).getTime()) return false
  const readAt = reads?.[n.id]
  if (readAt && created <= new Date(readAt).getTime()) return false
  return true
}

// الاسم اللي بعد «: » في عنوان الإشعار (زي «معدة جديدة: لودر 930» ← «لودر 930»)
export function nameFromTitle(title) {
  const i = String(title || '').indexOf(': ')
  return i >= 0 ? String(title).slice(i + 2).trim() : ''
}

const MASTER_TABS = { equipment: 'equipment', suppliers: 'suppliers', clients: 'clients', supply_items: 'supply_items', haul_routes: 'haul_routes' }

// الإشعار بيفتح إيه: [الصفحة، التوجيه]. كل إشعار بيفتح الحاجة نفسها (عملية/توريد/معدة/عميل...) مش صفحة عامة.
export function destination(n) {
  const name = nameFromTitle(n.title)
  switch (n.kind) {
    case 'new_equipment':
      return ['master', { tab: 'equipment', search: name, ...(n.severity === 'warn' ? { priceEquipmentId: n.ref_id } : {}) }]
    case 'new_supplier':
      return ['master', { tab: 'suppliers', search: name }]
    case 'new_client':
      return ['master', { tab: 'clients', search: name }]
    case 'new_supply_item':
      return ['master', { tab: 'supply_items', search: name }]
    case 'price_change':
      return ['master', { tab: MASTER_TABS[n.ref_table] || 'equipment', search: name }]
    case 'master_update': {
      const tab = MASTER_TABS[n.ref_table]
      return tab ? ['master', { tab, search: name, showDeleted: /^حذف/.test(n.title || '') }] : ['master', undefined]
    }
    case 'extract_setup':
      return ['clientExtract', { clientId: n.ref_id }]
    case 'approval_request':
      return ['approvals', undefined]
    case 'setting_change':
      return ['settings', undefined]
    case 'operation_update':
    case 'operation_restore':
      return ['list', { operationId: n.ref_id }]
    case 'operation_delete':
      return ['list', { operationId: n.ref_id, deleted: true }]
    case 'supply_update':
    case 'supply_restore':
      return ['supplyList', { supplyId: n.ref_id }]
    case 'supply_delete':
      return ['supplyList', { supplyId: n.ref_id, deleted: true }]
    default:
      return null
  }
}
