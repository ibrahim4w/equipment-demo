import { supabase } from '../lib/supabaseClient'

/**
 * يحدّث الصف لو موجود (حسب match) وإلا يضيفه. بديل عن upsert لأن upsert بيفشل
 * لو الجدول عليه فهارس فريدة جزئية (زي client_opening_quantities القديم).
 * بترجع الخطأ (أو null لو تمام) — وبتتأكد إن التحديث اتنفّذ فعلًا مش اتمنع بصمت من RLS.
 */
export async function saveRow(table, match, values) {
  let q = supabase.from(table).select('id')
  for (const [k, v] of Object.entries(match)) q = q.eq(k, v)
  const { data: found, error: findError } = await q.limit(1)
  if (findError) return findError

  if (found && found.length > 0) {
    const { data, error } = await supabase.from(table).update(values).eq('id', found[0].id).select('id')
    if (error) return error
    if (!data || data.length === 0) return new Error('الصلاحيات منعت التعديل')
    return null
  }

  const { data, error } = await supabase.from(table).insert({ ...match, ...values }).select('id')
  if (error) return error
  if (!data || data.length === 0) return new Error('الصلاحيات منعت الإضافة')
  return null
}

/** حذف صف بالـ id مع التأكد إنه اتحذف فعلًا. */
export async function deleteRow(table, id) {
  const { data, error } = await supabase.from(table).delete().eq('id', id).select('id')
  if (error) return error
  if (!data || data.length === 0) return new Error('الصلاحيات منعت الحذف')
  return null
}
