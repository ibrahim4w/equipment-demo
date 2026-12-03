import { localDate } from './dates'

// غير المدير يقدر يعدّل/يحذف عملية تاريخها خلال آخر 20 يوم بس (نفس القاعدة في السيرفر: trigger guard_operation_edit_window).
// هنا بس عشان نخفي الزرار بدل ما المستخدم يدوس ويلاقي رفض.
export const EDIT_WINDOW_DAYS = 20

// نفس القاعدة على التوريدات (تاريخ التوريد = supply_date، والقفل في السيرفر: guard_supply_edit_window)
export function canEditSupply(supply, user) {
  if (!supply || !user) return false
  if (user.role === 'manager') return true
  if (supply.created_by !== user.id) return false
  const cutoff = localDate(new Date(Date.now() - EDIT_WINDOW_DAYS * 86400000))
  return String(supply.supply_date).slice(0, 10) >= cutoff
}

export function canEditOperation(operation, user) {
  if (!operation || !user) return false
  if (user.role === 'manager') return true
  if (operation.created_by !== user.id) return false
  const cutoff = localDate(new Date(Date.now() - EDIT_WINDOW_DAYS * 86400000))
  return String(operation.operation_date).slice(0, 10) >= cutoff
}
