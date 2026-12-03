import { supabase } from '../lib/supabaseClient'

// الحذف النهائي (لصاحب النظام بس): الدوال على القاعدة هي اللي بتتأكد من الصلاحية ومن إن العنصر محذوف أصلًا.
// بترجّع {deleted, error}. لو حصل خطأ في النص، اللي اتحذف قبله فعلًا بيتحسب في deleted.

const CHUNK = 500
const BUCKET = 'attachments'

// ملفات المرفقات بتتمسح من التخزين بعد ما سجلاتها تتمسح من القاعدة (لو فشل مسح ملف، بيفضل ملف يتيم مش ظاهر لحد)
async function removeFiles(paths) {
  if (!paths || paths.length === 0) return
  for (let i = 0; i < paths.length; i += 100) {
    try {
      await supabase.storage.from(BUCKET).remove(paths.slice(i, i + 100))
    } catch {
      // مش مشكلة — السجلات اتمسحت خلاص
    }
  }
}

async function purgeInChunks(fn, ids) {
  let deleted = 0
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { data, error } = await supabase.rpc(fn, { p_ids: ids.slice(i, i + CHUNK) })
    if (error) return { deleted, error }
    deleted += data?.deleted || 0
    await removeFiles(data?.file_paths)
  }
  return { deleted, error: null }
}

export const purgeOperations = (ids) => purgeInChunks('purge_operations', ids)
export const purgeSupplies = (ids) => purgeInChunks('purge_supplies', ids)

// table: suppliers | clients | equipment | supply_items
export async function purgeMaster(table, id) {
  const { data, error } = await supabase.rpc('purge_master', { p_table: table, p_id: id })
  if (error) return { deleted: 0, error }
  return { deleted: data?.deleted || 0, error: null }
}
