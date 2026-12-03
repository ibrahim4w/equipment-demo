// طلبات موافقة المدير على العمليات المحجوبة (المرحلة الأولى: عمليات جديدة فقط).
// نصوص هذه الميزة كلها هنا في مكان واحد (صياغة رسمية مختصرة). نصوص باقي البرنامج ما اتغيّرتش.

import { fmtDate } from './dates'

export const S = {
  // رسالة بعد حفظ عملية محجوبة (عند المستخدم)
  dialogTitle: 'العملية بانتظار موافقة المدير',
  reasonWindow: 'تاريخ العملية خارج المدة المسموح بها.',
  reasonApproved: (d) => `رصيد المورد معتمد حتى ${d}.`,
  viewRequests: 'عرض الطلبات',
  close: 'إغلاق',
  attachmentNote: 'لم يُرفق الملف بالطلب. يمكن إرفاقه بعد تسجيل العملية.',
  duplicatePending: 'تم تقديم طلب مطابق من قبل وهو بانتظار الموافقة.',

  // شاشة المستخدم «طلباتي»
  myRequests: 'طلباتي',
  myRequestsHelp: 'لا تُحتسب الطلبات في الأرصدة أو التقارير إلا بعد الموافقة.',
  filterAll: 'الكل',
  filterPending: 'بانتظار الموافقة',
  filterRejected: 'مرفوض',
  filterApproved: 'تمت الموافقة',
  filterCancelled: 'ملغي',
  colNo: 'رقم الطلب',
  colOpDate: 'تاريخ العملية',
  colSupplier: 'المورد',
  colEquipment: 'المعدة',
  colQty: 'الكمية',
  colBlock: 'سبب الإيقاف',
  colStatus: 'الحالة',
  colSubmitted: 'تاريخ التقديم',
  colDetails: 'التفاصيل',
  viewDetails: 'عرض التفاصيل',
  empty: 'لا توجد طلبات.',
  bannerApproved: (no) => `تمت الموافقة على الطلب ${no} وتم تسجيله كعملية.`,
  bannerRejected: (no, why) => `تم رفض الطلب ${no}. السبب: ${why}`,
  dismiss: 'إخفاء',
  loadError: 'تعذّر تحميل الطلبات. حاول مرة أخرى.',

  // التفاصيل
  detailsTitle: 'تفاصيل الطلب',
  requestNo: (no) => `طلب رقم ${no}`,
  fType: 'نوع العملية',
  fDate: 'تاريخ العملية',
  fSupplier: 'المورد',
  fClient: 'العميل',
  fEquipment: 'المعدة',
  fQty: 'الكمية',
  fNotes: 'ملاحظات',
  fBlock: 'سبب الإيقاف',
  fSubmitted: 'تاريخ التقديم',
  fDecided: 'تاريخ القرار',
  fRejectReason: 'سبب الرفض',
  fOperationNo: 'رقم العملية الناتجة',
  fRequester: 'مقدّم الطلب',
  back: 'العودة إلى الطلبات',
  cancelRequest: 'إلغاء الطلب',
  cancelConfirm: 'تأكيد الإلغاء',
  cancelKeep: 'تراجع',
  cancelled: 'تم إلغاء الطلب.',
  cancelFailed: 'تعذّر إلغاء الطلب: ',

  // حالات
  stPending: 'بانتظار الموافقة',
  stApproved: 'تمت الموافقة',
  stRejected: 'مرفوض',
  stCancelled: 'ملغي',

  // شاشة المدير «طلبات الموافقة»
  approvals: 'طلبات الموافقة',
  approvalsHelp: 'طلبات بتواريخ مقيّدة بانتظار القرار. لا تُحتسب قبل الموافقة.',
  approveSelected: (n) => `قبول المحدد (${n})`,
  rejectSelected: 'رفض المحدد',
  confirmHint: 'يُطلب تأكيد قبل التنفيذ.',
  colRequester: 'مقدّم الطلب',
  colClient: 'العميل',
  colUserNote: 'ملاحظة المستخدم',
  colDecision: 'القرار',
  approve: 'قبول',
  reject: 'رفض',
  approvalsFooter: 'تُسجَّل العملية بتاريخها الأصلي، وقد يتغير الرصيد المعتمد للمورد.',
  filterPendingMgr: 'بانتظار القرار',
  approveTitle: 'قبول الطلب',
  approveBody: 'ستُسجَّل العملية بتاريخها الأصلي.',
  approveBodyMany: (n) => `ستُسجَّل ${n} عمليات بتواريخها الأصلية.`,
  approveWarnPeriod: 'يوجد طلب في فترة معتمدة. سيتغير الرصيد المعتمد للمورد.',
  approveConfirm: 'تأكيد القبول',
  rejectTitle: 'رفض الطلب',
  rejectReasonLabel: 'سبب الرفض (يظهر للمستخدم)',
  rejectReasonPlaceholder: 'اكتب السبب',
  rejectReasonRequired: 'سبب الرفض مطلوب.',
  rejectConfirm: 'تأكيد الرفض',
  cancel: 'إلغاء',
  approvedOk: 'تم قبول الطلب وتسجيل العملية.',
  approvedMany: (n) => `تم قبول ${n} طلبات.`,
  approveFailed: (msg) => `تعذّر قبول الطلب: ${msg}`,
  approveFailedMany: (n, msg) => `تعذّر قبول ${n} طلبات. ${msg}`,
  rejectedOk: 'تم رفض الطلب.',
  rejectedMany: (n) => `تم رفض ${n} طلبات.`,
  rejectFailed: (msg) => `تعذّر رفض الطلب: ${msg}`,
  selectOne: 'حدد طلبًا واحدًا على الأقل.',
  alreadyDecided: 'تم البت في هذا الطلب مسبقًا.',

  // تنبيهات المدير (الجرس)
  notifKind: 'طلب موافقة جديد',
}

export const EVENT = 'eq-approvals-changed'
export const notifyChanged = () => {
  try { window.dispatchEvent(new Event(EVENT)) } catch { /* لا شيء */ }
}

// الرفض بسبب التاريخ/الفترة المعتمدة (رسائل trigger الحماية sql/49 و sql/52). أي خطأ تاني بيظهر زي ما هو.
export function blockedReason(message) {
  const m = String(message || '')
  const approved = m.match(/معتمد لحد\s+(\d{4}-\d{2}-\d{2})/)
  if (approved) return { code: 'approved_period', detail: approved[1] }
  if (/تاريخ العملية\s*\(.*\)\s*مش مسموح/.test(m)) return { code: 'window', detail: null }
  return null
}

export function reasonText(req) {
  return req.block_reason === 'approved_period' && req.block_detail ? S.reasonApproved(fmtDate(req.block_detail)) : S.reasonWindow
}

export function requestNo(r) {
  return String(r.id).padStart(4, '0')
}

export function qtyText(p) {
  if (!p) return '—'
  if (p.trip_count != null) return `${p.trip_count} نقلات × ${p.cubic_capacity_used} م³`
  if (p.hours != null) return `${p.hours} ساعات`
  if (p.fuel_liters != null) return `${p.fuel_liters} لتر سولار`
  return '—'
}

export const STATUS = {
  pending: { label: S.stPending, bg: '#FFFBEB', fg: '#92400E', bd: '#FCD34D' },
  approved: { label: S.stApproved, bg: '#ECFDF5', fg: '#047857', bd: '#6EE7B7' },
  rejected: { label: S.stRejected, bg: '#FEF2F2', fg: '#B91C1C', bd: '#FCA5A5' },
  cancelled: { label: S.stCancelled, bg: '#F1F5F9', fg: '#475569', bd: '#CBD5E1' },
}

export function fmtDateTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  const p = (n) => String(n).padStart(2, '0')
  // بتوقيت القاهرة
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d)
    const g = (t) => parts.find((x) => x.type === t)?.value
    return `${g('day')}/${g('month')}/${g('year')} ${g('hour')}:${g('minute')}`
  } catch {
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`
  }
}
