import { useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import LoginScene from './LoginScene'
import ThemeToggle from '../common/ThemeToggle'

export default function Login({ onLogin, notice = "" }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    setLoading(true)
    setError('')

    const { data, error: authError } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (authError) {
      setError('البريد الإلكتروني أو كلمة المرور غير صحيحة')
      setLoading(false)
      return
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('full_name, role, site_id, allowed_pages, is_owner')
      .eq('id', data.user.id)
      .single()

    if (profileError || !profile) {
      setError('لا يوجد ملف صلاحيات مرتبط بهذا الحساب')
      setLoading(false)
      return
    }

    setLoading(false)
    onLogin(profile, data.user.id)
  }

  return (
    <div dir="rtl">
      <ThemeToggle className="fixed top-6 left-6 z-20" />

      <LoginScene>
        <div className="ls-card">
          <p className="text-center text-sm mb-6" style={{ color: 'var(--scene-sub)' }}>
            نظام إدارة المقاولات المتكامل — سجّل دخولك لمتابعة العمليات والتوريدات
          </p>

          {notice && (
            <div role="status" className="mb-4 px-3.5 py-2.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-sm">
              {notice}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="ls-label">البريد الإلكتروني</label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="ls-input"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="ls-label">كلمة المرور</label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="ls-input"
              />
            </div>

            <button type="submit" disabled={loading} className="ls-btn mt-2">
              {loading ? 'جارٍ الدخول...' : 'تسجيل الدخول'}
            </button>

            {error && (
              <div
                role="alert"
                className="mt-3 px-3.5 py-2.5 rounded-md bg-red-50 border border-red-200 text-red-600 text-sm"
                style={{ animation: 'shake 0.3s ease' }}
              >
                {error}
              </div>
            )}
          </form>

          <div className="ls-hazard mt-7" aria-hidden="true" />
        </div>
      </LoginScene>
    </div>
  )
}
