import { useEffect } from 'react'

/**
 * اسم الملف عند الطباعة / حفظ PDF / تصدير Excel: اسم الشاشة + الفترة (لو فيه فترة).
 * متصفح Chrome بيقترح عنوان الصفحة كاسم لملف الـ PDF، فبنغيّر العنوان وقت الطباعة بس ونرجّعه بعدها.
 * شكل واسم ملف فقط، مفيش أي حساب ولا صلاحية هنا.
 */
const BAD = /[\\/:*?"<>|\u0000-\u001f]/g

export function cleanName(s) {
  return String(s ?? '').replace(BAD, '-').replace(/\s+/g, ' ').trim()
}

// 2026-11-20 -> 20-11-2026 (أي قيمة تانية بتتنضف وبترجع زي ما هي)
export function dmy(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''))
  return m ? `${m[3]}-${m[2]}-${m[1]}` : cleanName(iso)
}

// الفترة: من وإلى، أو «لحد» تاريخ، أو «من» تاريخ، أو فاضية لو مفيش فترة
export function periodPart(from, to) {
  if (from && to) return from === to ? dmy(from) : `${dmy(from)}_إلى_${dmy(to)}`
  if (to) return `لحد ${dmy(to)}`
  if (from) return `من ${dmy(from)}`
  return ''
}

export function buildFileName(...parts) {
  return parts.filter(Boolean).map(cleanName).filter(Boolean).join('_')
}

let current = ''
let fallback = ''
let saved = null

export function setPrintFallback(label) {
  fallback = cleanName(label)
  // لو الشاشة ملهاش اسم خاص، عنوان الصفحة = اسم الشاشة علطول
  if (!current && fallback && typeof document !== 'undefined') document.title = fallback
}

function onBefore() {
  const name = current || fallback
  if (!name) return
  if (saved === null) saved = document.title
  document.title = name
}
function onAfter() {
  if (saved !== null) {
    document.title = saved
    saved = null
  }
}
if (typeof window !== 'undefined' && !window.__printNameInstalled) {
  window.__printNameInstalled = true
  window.addEventListener('beforeprint', onBefore)
  window.addEventListener('afterprint', onAfter)
}

// الشاشة بتسجّل اسم ملفها وهي مفتوحة وبتشيله وهي بتقفل
export function usePrintName(...parts) {
  const name = buildFileName(...parts)
  useEffect(() => {
    current = name
    // نثبّت عنوان الصفحة على اسم الملف طول ما الشاشة مفتوحة (Chrome بيقرا العنوان وقت فتح الطباعة)
    if (name) document.title = name
    return () => {
      if (current === name) current = ''
      document.title = fallback || 'شركة النموذج للمقاولات'
    }
  }, [name])
}
