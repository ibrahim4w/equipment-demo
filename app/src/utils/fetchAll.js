/**
 * Supabase بترجّع 1000 صف بحد أقصى في الاستعلام الواحد وبتسكت.
 * الدالة دي بتجيب كل الصفوف على دفعات. لازم الاستعلام يكون فيه order ثابت (مثلًا .order('id'))
 * عشان الصفحات ماتتداخلش.
 *
 * الاستخدام:
 *   const rows = await fetchAll(() => supabase.from('operations').select('*').eq('client_id', id).order('id'))
 */
export async function fetchAll(buildQuery, pageSize = 1000) {
  const rows = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await buildQuery().range(from, from + pageSize - 1)
    if (error) throw error
    if (!data || data.length === 0) break
    rows.push(...data)
    if (data.length < pageSize) break
  }
  return rows
}
