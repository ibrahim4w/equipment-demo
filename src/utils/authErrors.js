import { supabase } from '../lib/supabaseClient'

/**
 * بيفرّق بين "الجلسة انتهت" و "صلاحية فعلًا ناقصة".
 * لما جلسة الدخول تنتهي (أو الـ token يتلغي) والواجهة لسه ظاهرة، الطلبات بتروح للقاعدة كمستخدم "مجهول"
 * فبترجع "permission denied for table ..." مع إن المستخدم صلاحياته سليمة.
 * لو الخطأ من النوع ده ومفيش جلسة فعلًا: بنعمل تسجيل خروج، والتطبيق بيرجّع شاشة الدخول برسالة، وبيرجّع true.
 * لو الجلسة موجودة: الخطأ صلاحيات حقيقية، بنرجّع false والشاشة تعرض الخطأ زي ما هو.
 */
export async function handleSessionExpired(error) {
  const msg = String(error?.message || error || '')
  const looksLikeAuth = error?.code === '42501' || error?.status === 401 || /permission denied|JWT|not authenticated/i.test(msg)
  if (!looksLikeAuth) return false
  const { data } = await supabase.auth.getSession()
  if (data?.session) return false
  await supabase.auth.signOut()
  return true
}

export const SESSION_EXPIRED_MESSAGE = 'انتهت جلسة الدخول — سجّل الدخول من جديد وجرّب تاني (اللي كتبته ماتحفظش).'
