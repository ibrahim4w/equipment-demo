// عملاء المستخدم: القاعدة (RLS: clients_select_by_site + الدالة can_see_site) هي اللي بتحدد مين يشوف مين:
//   - المدير: الكل.
//   - غيره: عملاء موقعه الأساسي + أي مواقع إضافية اتحددتله من «إدارة المستخدمين» + (لو اتفعّل له «كل المواقع») الكل.
// قبل كده كانت الفلترة هنا بتفرض موقع واحد بس، فكانت بتمنع المستخدم من رؤية المواقع الإضافية حتى لو القاعدة
// سامحة له. دلوقتي الفرونت إند ماقيّدش حاجة وبياخد اللي القاعدة بترجّعه بالظبط (مفيش خطر: الأمان في القاعدة).
export function scopeClientsQuery(query) {
  return query
}

// ============================================================
// فلترة العمليات والتوريدات حسب الموقع - فرونت إند بس، مكمّلة مش بديلة عن RLS.
//
// ⚠️ تصحيح مهم: القاعدة الحقيقية اللي شغالة فعلاً دلوقتي على operations/supplies
// في Supabase (policy: operations_select / supplies_select) هي: المدير يشوف الكل،
// وغيره يشوف العمليات اللي هو نفسه سجّلها بس (created_by = المستخدم)، مش كل عمليات
// موقعه. يعني حتى لو زميلين شغالين على نفس الموقع، كل واحد يشوف بس اللي هو داخله.
// لو ده مش اللي إنت عايزه (يعني عايز زملاء نفس الموقع يشوفوا بعض)، محتاج تغيّر الـ
// RLS نفسها في القاعدة - الفلترة هنا في الفرونت إند لوحدها مش كفاية.
//
// عشان كده الفلترة هنا بتضيف created_by = المستخدم دايمًا كـ "أو" زيادة على شرط
// الموقع، عشان أي مستخدم يفضل شايف عملياته هو حتى لو site_id بتاعه لسه مش متحدد.
// ============================================================
function scopeBySite(query, currentUser) {
  if (!currentUser || currentUser.role === 'manager') return query
  const mine = currentUser.id ? `created_by.eq.${currentUser.id},` : ''
  if (currentUser.site_id == null) return query.or(`${mine}site_id.is.null`)
  return query.or(`${mine}site_id.eq.${currentUser.site_id},site_id.is.null`)
}

export function scopeOperationsQuery(query, currentUser) {
  return scopeBySite(query, currentUser)
}

export function scopeSuppliesQuery(query, currentUser) {
  return scopeBySite(query, currentUser)
}
