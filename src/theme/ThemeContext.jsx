import { createContext, useContext, useEffect, useState } from 'react'

const ThemeContext = createContext(null)
const STORAGE_KEY = 'eq_theme' // 'light' | 'dark'

function getInitialTheme() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'light' || stored === 'dark') return stored
  } catch {
    // localStorage غير متاح - نكمل بالتفضيل الافتراضي
  }
  // كل مستخدم له تفضيله الخاص: أول مرة بنحترم إعداد الجهاز/المتصفح
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/**
 * الدارك مود مطبّق دلوقتي على الشاشات الجديدة بس (تسجيل الدخول، تسجيل عملية، تسجيل توريد،
 * وهيكل الصفحة الرئيسي). باقي الشاشات لسه بألوانها الثابتة لحد ما تتحول للمتغيرات في index.css.
 */
export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(getInitialTheme)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem(STORAGE_KEY, theme)
    } catch {
      // مفيش localStorage - التفضيل هيفضل للجلسة الحالية بس
    }
  }, [theme])

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))

  return <ThemeContext.Provider value={{ theme, toggleTheme }}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme لازم يستخدم جوه ThemeProvider')
  return ctx
}
