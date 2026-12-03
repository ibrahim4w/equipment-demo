import { useTheme } from '../../theme/ThemeContext'

/** زرار تبديل الوضع الليلي/النهاري. كل مستخدم اختياره بيتحفظ ليه في متصفحه. */
export default function ThemeToggle({ className = '' }) {
  const { theme, toggleTheme } = useTheme()
  const isDark = theme === 'dark'

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={isDark ? 'الوضع النهاري' : 'الوضع الليلي'}
      aria-label={isDark ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'}
      className={
        'w-9 h-9 rounded-full flex items-center justify-center text-base border transition-colors ' +
        'border-[var(--border-glass)] bg-[var(--surface-glass)] hover:opacity-80 ' +
        className
      }
    >
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {isDark ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4L19 5" /></> : <path d="M20.5 14A8.5 8.5 0 0 1 10 3.5 8.5 8.5 0 1 0 20.5 14Z" />}
      </svg>
    </button>
  )
}
