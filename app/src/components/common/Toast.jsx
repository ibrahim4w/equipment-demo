import { createContext, useContext, useState, useCallback } from 'react'

const ToastContext = createContext(null)

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  const showToast = useCallback((text, type = 'success') => {
    const id = Date.now() + Math.random()
    setToasts((prev) => [...prev, { id, text, type }])
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 3500)
  }, [])

  return (
    <ToastContext.Provider value={showToast}>
      {children}

      <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] flex flex-col gap-2 items-center pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto px-5 py-3 rounded-lg shadow-lg border text-sm font-semibold flex items-center gap-2 min-w-[260px] justify-center ${
              t.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-700'
                : 'bg-[var(--surface)] border-[var(--accent)]/40 text-[var(--text-dark)]'
            }`}
            style={{ animation: 'toastIn 0.25s ease' }}
          >
            {t.type === 'error' ? (
              <span className="text-red-500">✕</span>
            ) : (
              <span className="text-[var(--accent-text)]">✓</span>
            )}
            {t.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  return useContext(ToastContext)
}