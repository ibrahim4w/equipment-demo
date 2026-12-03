import { useState, useEffect } from 'react'

const PREFIX = 'eq_'

/**
 * زي useState بس القيمة بتتحفظ في sessionStorage: تفضل زي ما هي وانت بتنقل بين شاشات الموقع
 * وترجع (مثلًا تفتح مستخلص، تروح تسجّل عملية، وترجع تلاقيه زي ما هو)، وبتتمسح لوحدها
 * أول ما تقفل التبويب أو المتصفح، أو لما تعمل تسجيل خروج.
 * لو sessionStorage مش متاح بنكمل عادي من غير حفظ.
 * مهم: أي مفتاح لازم يبدأ بـ eq_ عشان clearSessionState تمسحه وقت تسجيل الخروج.
 */
export function usePersistentState(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      // نسخة قديمة كانت بتتخزن في localStorage وتفضل للأبد — نمسحها مرة واحدة
      localStorage.removeItem(key)
    } catch {
      // مفيش localStorage
    }
    try {
      const raw = sessionStorage.getItem(key)
      if (raw !== null) return JSON.parse(raw)
    } catch {
      // مفيش sessionStorage أو القيمة تالفة
    }
    return typeof initial === 'function' ? initial() : initial
  })

  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(value))
    } catch {
      // مفيش sessionStorage
    }
  }, [key, value])

  return [value, setValue]
}

/** بيمسح كل اختيارات الشاشات المحفوظة للجلسة (بنستدعيه عند تسجيل الخروج). */
export function clearSessionState() {
  try {
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith(PREFIX))
      .forEach((k) => sessionStorage.removeItem(k))
  } catch {
    // مفيش sessionStorage
  }
}
