import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { useToast } from './Toast'

// بيشتغل لمرفقات العمليات (operationId) أو التوريدات (supplyId) — نفس الشكل ونفس الـ bucket، جدول ومسار مختلف.
export default function Attachments({ operationId, supplyId, currentUser }) {
  const isSupply = supplyId != null
  const recordId = isSupply ? supplyId : operationId
  const TABLE = isSupply ? 'supply_attachments' : 'operation_attachments'
  const ID_COL = isSupply ? 'supply_id' : 'operation_id'
  const PATH_PREFIX = isSupply ? 'supplies' : 'operations'
  const showToast = useToast()
  const [files, setFiles] = useState([])
  const [uploading, setUploading] = useState(false)

  useEffect(() => {
    loadFiles()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordId, TABLE])

  async function loadFiles() {
    const { data } = await supabase
      .from(TABLE)
      .select('id, file_path, file_name, uploaded_by')
      .eq(ID_COL, recordId)
      .order('uploaded_at', { ascending: false })
    setFiles(data || [])
  }

  async function handleUpload(e) {
    const file = e.target.files[0]
    if (!file) return

    setUploading(true)

    // مفاتيح التخزين (Storage) بتقبل بس حروف إنجليزية وأرقام ورموز بسيطة -
    // فبنستخدم اسم آمن للمسار مع الحفاظ على الامتداد، والاسم الأصلي بالعربي
    // بيتخزن لوحده في العمود file_name عشان يفضل يظهر للمستخدم زي ما هو
    const extMatch = file.name.match(/\.[^.]+$/)
    const ext = extMatch ? extMatch[0] : ''
    const safeName = `${Date.now()}${ext}`
    const path = `${PATH_PREFIX}/${recordId}/${safeName}`

    const { error: uploadError } = await supabase.storage
      .from('attachments')
      .upload(path, file)

    if (uploadError) {
      showToast('حدث خطأ أثناء الرفع: ' + uploadError.message, 'error')
      setUploading(false)
      e.target.value = '' // عشان اختيار نفس الملف تاني يشتغل
      return
    }

    const { error: dbError } = await supabase.from(TABLE).insert({
      [ID_COL]: recordId,
      file_path: path,
      file_name: file.name,
      uploaded_by: currentUser.id,
    })

    setUploading(false)

    if (dbError) {
      // الملف اترفع بس تسجيله فشل: بنشيله عشان مايفضلش ملف يتيم في التخزين
      await supabase.storage.from('attachments').remove([path])
      showToast('حدث خطأ أثناء الحفظ: ' + dbError.message, 'error')
      e.target.value = ''
      return
    }

    showToast('تم رفع المرفق بنجاح', 'success')
    loadFiles()
    e.target.value = ''
  }

  async function handleView(path) {
    const { data, error } = await supabase.storage
      .from('attachments')
      .createSignedUrl(path, 60)
    if (error) {
      showToast('تعذّر فتح الملف', 'error')
      return
    }
    window.open(data.signedUrl, '_blank')
  }

  async function handleDelete(id, path) {
    if (!window.confirm('تحذف المرفق ده؟')) return
    // نمسح السجل الأول ونتأكد إنه اتمسح فعلًا (الصلاحيات ممكن تمنع من غير خطأ)، وبعدها الملف نفسه.
    // لو العكس ونجح مسح الملف وفشل مسح السجل، كان هيفضل مرفق بيشاور على ملف مش موجود.
    const { data, error } = await supabase.from(TABLE).delete().eq('id', id).select('id')
    if (error || !data || data.length === 0) {
      showToast('تعذّر حذف المرفق' + (error ? ': ' + error.message : ''), 'error')
      return
    }
    const { error: storageError } = await supabase.storage.from('attachments').remove([path])
    if (storageError) console.error('Storage cleanup failed:', storageError)
    showToast('تم حذف المرفق', 'success')
    loadFiles()
  }

  return (
    <div className="mt-4 border-t border-[var(--border)] pt-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-semibold text-[var(--text-dark)]">المرفقات</span>
        <label className="text-xs px-3 py-1.5 rounded-md bg-[var(--bg-light)] border border-[var(--border)] text-[var(--text-dark)] cursor-pointer hover:bg-[var(--border)] transition-colors">
          {uploading ? 'جارٍ الرفع...' : '+ إضافة مرفق'}
          <input type="file" accept="image/*,application/pdf" onChange={handleUpload} disabled={uploading} className="hidden" />
        </label>
      </div>

      {files.length === 0 && (
        <p className="text-xs text-[var(--muted)]">لا توجد مرفقات</p>
      )}

      <div className="space-y-1">
        {files.map((f) => (
          <div key={f.id} className="flex items-center justify-between text-xs bg-[var(--bg-light)] border border-[var(--border)] rounded-md px-3 py-2">
            <button onClick={() => handleView(f.file_path)} className="text-[var(--link)] hover:underline text-right truncate max-w-[70%]">
              📎 {f.file_name}
            </button>
            {(currentUser.role === 'manager' || f.uploaded_by === currentUser.id) && (
              <button onClick={() => handleDelete(f.id, f.file_path)} className="text-red-500 hover:text-red-700">
                حذف
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}