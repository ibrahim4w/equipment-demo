import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'

const ROLES = [
  { value: 'manager', label: 'مدير النظام' },
  { value: 'operations', label: 'مسؤول التشغيل' },
  { value: 'fuel', label: 'مسؤول السولار' },
]

const roleLabel = (role) => ROLES.find((r) => r.value === role)?.label || role

// ألوان الشارة حسب الدور
const rolePillCls = (role) => {
  if (role === 'manager') return 'bg-[var(--primary)]/10 text-[var(--primary)] border-[var(--primary)]/25'
  if (role === 'fuel') return 'bg-amber-50 text-amber-700 border-amber-200'
  return 'bg-[var(--accent)]/15 text-[var(--accent-text)] border-[var(--accent)]/40'
}

// حرف أول من الاسم للصورة الرمزية
const initialOf = (name) => (name || '؟').trim().charAt(0)

const AVATAR_COLORS = [
  'linear-gradient(135deg, #0B1E3D, #2A4A82)',
  'linear-gradient(135deg, #C2410C, #FF6A28)',
  'linear-gradient(135deg, #1B7A46, #3FA96A)',
  'linear-gradient(135deg, #8A6100, #FFC93C)',
]

/**
 * إدارة المستخدمين: قايمة كروت لكل مستخدم، ولكل واحد بروفايل لوحده.
 * البروفايل بيعرض نفس اللي الجدول القديم كان بيعرضه (الدور، الموقع الأساسي، المواقع الإضافية، الصفحات)
 * بنفس الحفظ الفوري، بس بشكل أوضح. الصلاحيات التفصيلية (عرض/تعديل لكل معدة أو مورد أو عميل) لسه مش موجودة.
 */
export default function UserManagement({ currentUser, pages = [] }) {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState(null)
  const [message, setMessage] = useState(null)

  const [showAddForm, setShowAddForm] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newFullName, setNewFullName] = useState('')
  const [newRole, setNewRole] = useState('operations')
  const [newSiteId, setNewSiteId] = useState('')
  const [creating, setCreating] = useState(false)
  const [sites, setSites] = useState([])
  const [savingSiteId, setSavingSiteId] = useState(null)
  // المواقع الإضافية لكل مستخدم: { userId: [siteId, ...] } — جدول user_sites
  const [extraSites, setExtraSites] = useState({})
  const [savingSitesId, setSavingSitesId] = useState(null)
  const [savingPagesId, setSavingPagesId] = useState(null)

  // البروفايل المفتوح دلوقتي (id المستخدم) + فلتر الدور + البحث
  const [openUserId, setOpenUserId] = useState(null)
  const [roleFilter, setRoleFilter] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')

  // كل صفحات النظام (من غير الرئيسية — دايمًا ظاهرة). بتتعرض كلها لكل مستخدم: ✓ = بيشوفها، من غير ✓ = مش بيشوفها.
  const allPages = pages.filter((p) => p.key !== 'dashboard')
  // صفحات المدير: بياناتها محمية في القاعدة (لوحة الإدارة والأرصدة والإعدادات...) فمقفولة لغير المدير ومش بتتمنح
  const isLockedPage = (p) => !!p.managerOnly
  const grantablePages = allPages.filter((p) => !isLockedPage(p))
  const lockedPages = allPages.filter(isLockedPage)
  // الافتراضي لدور المستخدم (لو المدير ما حددش صفحات): من غير صفحات المدير ومن غير اللي مخفية عن دوره
  function defaultKeysFor(user) {
    return grantablePages.filter((p) => !(p.hideForRoles && p.hideForRoles.includes(user.role))).map((p) => p.key)
  }
  const hasCustomPages = (user) => Array.isArray(user.allowed_pages) && user.allowed_pages.length > 0
  // الصفحات الظاهرة فعلًا للمستخدم دلوقتي
  function visibleKeysFor(user) {
    if (!hasCustomPages(user)) return defaultKeysFor(user)
    const grantable = new Set(grantablePages.map((p) => p.key))
    return user.allowed_pages.filter((k) => grantable.has(k))
  }

  // العلامة ✓ = الصفحة ظاهرة للمستخدم. شيل العلامة = تختفي من قايمته. تقدر تدّيه صفحة مش من صفحات دوره العادية.
  // تبسيط واجهة مش أمان — صلاحيات البيانات (RLS) هي هي: المستخدم بيشوف في أي صفحة اللي القاعدة بتسمحله بيه بس.
  async function handleTogglePage(user, key, checked) {
    const defaults = defaultKeysFor(user)
    const current = visibleKeysFor(user)
    const next = checked ? [...new Set([...current, key])] : current.filter((k) => k !== key)
    const sameAsDefault = next.length === defaults.length && defaults.every((k) => next.includes(k))
    if (sameAsDefault) return savePages(user.id, null) // زي الافتراضي = من غير تحديد
    // لو شيلت كل العلامات: يفضل يشوف الرئيسية بس (مش «كل الصفحات»)
    await savePages(user.id, next.length > 0 ? next : ['dashboard'])
  }
  async function savePages(userId, next) {
    setSavingPagesId(userId)
    const { data, error } = await supabase.from('profiles').update({ allowed_pages: next }).eq('id', userId).select()
    setSavingPagesId(null)
    if (error || !data || data.length === 0) {
      setMessage({ type: 'error', text: 'التعديل ما اتنفذش' + (error ? ': ' + error.message : ' — الصلاحيات في القاعدة مانعة التعديل.') })
      loadUsers()
      return
    }
    setMessage({ type: 'success', text: next ? 'تم تحديد الصفحات' : 'المستخدم دلوقتي شايف كل صفحات دوره' })
    loadUsers()
  }

  useEffect(() => {
    loadUsers()
    supabase
      .from('sites')
      .select('id, name')
      .order('name')
      .then(({ data, error }) => {
        if (!error) setSites(data || [])
      })
  }, [])

  async function loadUsers() {
    setLoading(true)
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, role, site_id, all_sites, allowed_pages')
      .order('full_name', { ascending: true })

    if (!error) setUsers(data || [])

    const { data: us } = await supabase.from('user_sites').select('user_id, site_id')
    const map = {}
    for (const r of us || []) (map[r.user_id] ||= []).push(r.site_id)
    setExtraSites(map)
    setLoading(false)
  }

  // تفعيل/إلغاء موقع إضافي لمستخدم (بيتحفظ فورًا)
  async function handleToggleExtraSite(userId, siteId, checked) {
    setSavingSitesId(userId)
    const q = checked
      ? supabase.from('user_sites').insert({ user_id: userId, site_id: siteId }).select()
      : supabase.from('user_sites').delete().eq('user_id', userId).eq('site_id', siteId).select()
    const { data, error } = await q
    setSavingSitesId(null)
    if (error || !data || data.length === 0) {
      setMessage({ type: 'error', text: 'التعديل ما اتنفذش' + (error ? ': ' + error.message : ' — الصلاحيات في القاعدة مانعة تعديل المواقع.') })
      loadUsers()
      return
    }
    setMessage({ type: 'success', text: checked ? 'تم إضافة الموقع' : 'تم إزالة الموقع' })
    loadUsers()
  }

  // «كل المواقع»: المستخدم يشوف كل العملاء من أي موقع (حتى اللي من غير موقع)
  async function handleAllSites(userId, checked) {
    setSavingSitesId(userId)
    const { data, error } = await supabase.from('profiles').update({ all_sites: checked }).eq('id', userId).select()
    setSavingSitesId(null)
    if (error || !data || data.length === 0) {
      setMessage({ type: 'error', text: 'التعديل ما اتنفذش' + (error ? ': ' + error.message : ' — الصلاحيات في القاعدة مانعة التعديل.') })
      loadUsers()
      return
    }
    setMessage({ type: 'success', text: checked ? 'المستخدم دلوقتي شايف كل المواقع' : 'اتلغى «كل المواقع»' })
    loadUsers()
  }

  async function handleRoleChange(userId, newRole) {
    if (userId === currentUser.id) {
      setMessage({ type: 'error', text: 'لا يمكنك تغيير دورك الخاص' })
      return
    }

    setSavingId(userId)
    // بنطلب .select() بعد التعديل عشان نتأكد إن صف اتغير فعلًا -
    // لو صلاحيات الأمان (RLS) مانعة التعديل، Supabase بترجع نجاح من غير ما تغيّر حاجة فعليًا
    const { data, error } = await supabase.from('profiles').update({ role: newRole }).eq('id', userId).select()

    setSavingId(null)

    if (error) {
      setMessage({ type: 'error', text: 'حدث خطأ: ' + error.message })
      return
    }

    if (!data || data.length === 0) {
      setMessage({
        type: 'error',
        text: 'التعديل ما اتنفذش فعليًا - غالبًا صلاحيات الأمان (RLS) في قاعدة البيانات مانعة تعديل الدور. شغّل ملف sql/03_user_management_fixes.sql في Supabase SQL Editor.',
      })
      loadUsers()
      return
    }

    setMessage({ type: 'success', text: 'تم تحديث الدور بنجاح' })
    loadUsers()
  }

  async function handleSiteChange(userId, newSiteId) {
    setSavingSiteId(userId)
    const { data, error } = await supabase
      .from('profiles')
      .update({ site_id: newSiteId === '' ? null : Number(newSiteId) })
      .eq('id', userId)
      .select()

    setSavingSiteId(null)

    if (error) {
      setMessage({ type: 'error', text: 'حدث خطأ: ' + error.message })
      return
    }
    if (!data || data.length === 0) {
      setMessage({ type: 'error', text: 'التعديل ما اتنفذش فعليًا — الصلاحيات في القاعدة مانعة تعديل الموقع.' })
      loadUsers()
      return
    }
    setMessage({ type: 'success', text: 'تم تحديث الموقع بنجاح' })
    loadUsers()
  }

  async function handleCreateUser(e) {
    e.preventDefault()
    if (!newEmail || !newPassword || !newFullName) {
      setMessage({ type: 'error', text: 'اكمل كل الحقول الأول' })
      return
    }

    setCreating(true)
    setMessage(null)

    const {
      data: { session },
    } = await supabase.auth.getSession()

    const { data, error } = await supabase.functions.invoke('admin-create-user', {
      body: {
        email: newEmail,
        password: newPassword,
        full_name: newFullName,
        role: newRole,
        site_id: newSiteId === '' ? null : Number(newSiteId),
      },
      headers: { Authorization: `Bearer ${session?.access_token}` },
    })

    setCreating(false)

    if (error || data?.error) {
      setMessage({
        type: 'error',
        text:
          'فشل إنشاء المستخدم: ' +
          (data?.error || error?.message || 'خطأ غير معروف') +
          ' — تأكد إن الـ Edge Function "admin-create-user" منشورة على مشروعك في Supabase.',
      })
      return
    }

    setMessage({ type: 'success', text: 'تم إنشاء المستخدم بنجاح، وهيظهر في القايمة تحت' })
    setNewEmail('')
    setNewPassword('')
    setNewFullName('')
    setNewRole('operations')
    setNewSiteId('')
    setShowAddForm(false)
    loadUsers()
  }

  const messageBox = message && (
    <div
      className={`px-3.5 py-2.5 rounded-md text-sm border ${
        message.type === 'error' ? 'bg-red-50 border-red-200 text-red-600' : 'bg-green-50 border-green-200 text-green-700'
      }`}
    >
      {message.text}
    </div>
  )

  // ============ بروفايل مستخدم ============
  const profileUser = users.find((u) => u.id === openUserId) || null

  if (profileUser) {
    const u = profileUser
    const visible = visibleKeysFor(u)
    const myExtra = extraSites[u.id] || []
    const siteName = (id) => sites.find((s) => s.id === id)?.name || '—'
    // تجميع الصفحات حسب القسم اللي جاية منه في القايمة
    const groups = []
    for (const p of grantablePages) {
      const sec = p.section || 'صفحات تانية'
      let g = groups.find((x) => x.name === sec)
      if (!g) {
        g = { name: sec, items: [] }
        groups.push(g)
      }
      g.items.push(p)
    }
    const pagesPct = grantablePages.length ? Math.round((visible.length / grantablePages.length) * 100) : 0

    return (
      <div className="max-w-6xl mx-auto p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <button
            onClick={() => {
              setOpenUserId(null)
              setMessage(null)
            }}
            className="text-sm px-4 py-2 rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text-dark)] font-semibold hover:border-[var(--accent)] transition-colors"
          >
            ← رجوع للمستخدمين
          </button>
          <span className="text-xs text-[var(--muted)]">أي تغيير هنا بيتحفظ على طول</span>
        </div>

        {messageBox}

        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-sm p-6 flex flex-wrap items-center gap-4">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center text-white text-xl font-bold shrink-0"
            style={{ background: AVATAR_COLORS[Math.abs(u.full_name?.length || 0) % AVATAR_COLORS.length] }}
          >
            {initialOf(u.full_name)}
          </div>
          <div className="flex-1 min-w-[200px]">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xl font-bold text-[var(--text-dark)]">{u.full_name}</span>
              {u.id === currentUser.id && <span className="text-xs font-bold text-[var(--accent-text)]">(أنت)</span>}
              <span className={`text-xs font-bold px-3 py-1 rounded-full border ${rolePillCls(u.role)}`}>{roleLabel(u.role)}</span>
            </div>
            <div className="text-xs text-[var(--muted)] mt-2">
              {u.role === 'manager' ? 'مدير النظام بيشوف كل المواقع وكل الصفحات' : `شايف ${visible.length} صفحة من ${grantablePages.length}`}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          {/* المواقع + الدور */}
          <div className="space-y-5">
            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-sm">
              <div className="px-5 py-4 border-b border-[var(--border)]">
                <h3 className="text-sm font-bold text-[var(--text-dark)]">الدور والموقع الأساسي</h3>
              </div>
              <div className="p-5 space-y-4">
                <div>
                  <label className="block text-[var(--text-dark)] text-xs font-semibold mb-1.5">الدور</label>
                  <select
                    value={u.role}
                    disabled={u.id === currentUser.id || savingId === u.id}
                    onChange={(e) => handleRoleChange(u.id, e.target.value)}
                    className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm text-[var(--text-dark)] outline-none focus:border-[var(--accent)] disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {ROLES.map((r) => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                  {u.id === currentUser.id && <p className="text-xs text-[var(--muted)] mt-1.5">مش مسموح تغيّر دورك بنفسك.</p>}
                </div>
                <div>
                  <label className="block text-[var(--text-dark)] text-xs font-semibold mb-1.5">الموقع الأساسي</label>
                  <select
                    value={u.site_id ?? ''}
                    disabled={savingSiteId === u.id}
                    onChange={(e) => handleSiteChange(u.id, e.target.value)}
                    className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm text-[var(--text-dark)] outline-none focus:border-[var(--accent)] disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <option value="">بدون موقع</option>
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-sm">
              <div className="px-5 py-4 border-b border-[var(--border)]">
                <h3 className="text-sm font-bold text-[var(--text-dark)]">المواقع اللي يشوفها</h3>
              </div>
              <div className="p-5 space-y-3">
                {u.role === 'manager' ? (
                  <p className="text-xs text-[var(--muted)] leading-relaxed">مدير النظام بيشوف كل المواقع، مفيش تحديد هنا.</p>
                ) : (
                  <>
                    <label className="flex items-center justify-between gap-2 text-sm font-semibold text-[var(--text-dark)] cursor-pointer select-none">
                      <span>كل المواقع</span>
                      <input
                        type="checkbox"
                        checked={!!u.all_sites}
                        disabled={savingSitesId === u.id}
                        onChange={(e) => handleAllSites(u.id, e.target.checked)}
                        className="w-4 h-4 accent-[var(--primary)]"
                      />
                    </label>
                    <div className="border-t border-[var(--border)] pt-3 space-y-2.5">
                      {sites
                        .filter((s) => s.id !== u.site_id)
                        .map((s) => (
                          <label
                            key={s.id}
                            className={`flex items-center justify-between gap-2 text-sm text-[var(--text-dark)] cursor-pointer select-none ${u.all_sites ? 'opacity-50' : ''}`}
                          >
                            <span>{s.name}</span>
                            <input
                              type="checkbox"
                              checked={myExtra.includes(s.id)}
                              disabled={savingSitesId === u.id || !!u.all_sites}
                              onChange={(e) => handleToggleExtraSite(u.id, s.id, e.target.checked)}
                              className="w-4 h-4 accent-[var(--primary)]"
                            />
                          </label>
                        ))}
                      {sites.filter((s) => s.id !== u.site_id).length === 0 && (
                        <p className="text-xs text-[var(--muted)]">مفيش مواقع تانية مسجّلة.</p>
                      )}
                    </div>
                    <p className="text-xs text-[var(--muted)] leading-relaxed border-t border-[var(--border)] pt-3">
                      الموقع الأساسي: <b className="text-[var(--text-dark)]">{siteName(u.site_id)}</b>
                      {myExtra.length > 0 && <> — ومواقع إضافية: <b className="text-[var(--text-dark)]">{myExtra.map(siteName).join('، ')}</b></>}
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* الصفحات */}
          <div className="lg:col-span-2 space-y-5">
            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-sm">
              <div className="px-5 py-4 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-dark)]">الصفحات اللي يشوفها</h3>
                  <p className="text-xs text-[var(--muted)] mt-1">
                    {u.role === 'manager'
                      ? 'مدير النظام بيشوف كل الصفحات.'
                      : 'أي صفحة من غير علامة مش بتظهر له في القايمة خالص. الرئيسية دايمًا ظاهرة.'}
                  </p>
                </div>
                {u.role !== 'manager' && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[var(--text-dark)]">{visible.length} من {grantablePages.length}</span>
                    {hasCustomPages(u) && (
                      <button
                        type="button"
                        onClick={() => savePages(u.id, null)}
                        className="text-xs px-3 py-1.5 rounded-md border border-[var(--border)] text-[var(--muted)] font-semibold hover:text-[var(--text-dark)] hover:border-[var(--accent)] transition-colors"
                      >
                        رجّع الافتراضي
                      </button>
                    )}
                  </div>
                )}
              </div>

              {u.role !== 'manager' && (
                <div className="px-5 pt-4">
                  <div className="h-1.5 rounded-full bg-[var(--bg-light)] overflow-hidden">
                    <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${pagesPct}%` }} />
                  </div>
                </div>
              )}

              <div className="p-5 space-y-4">
                {u.role === 'manager' ? (
                  <p className="text-xs text-[var(--muted)]">كل الصفحات مفتوحة لمدير النظام.</p>
                ) : (
                  <>
                    {groups.map((g) => (
                      <div key={g.name} className="border border-[var(--border)] rounded-lg overflow-hidden">
                        <div className="px-3.5 py-2 bg-[var(--bg-light)] text-xs font-bold text-[var(--text-dark)]">{g.name}</div>
                        <div className="divide-y divide-[var(--border)]">
                          {g.items.map((p) => {
                            const outsideRole = !!(p.hideForRoles && p.hideForRoles.includes(u.role))
                            const on = visible.includes(p.key)
                            return (
                              <label
                                key={p.key}
                                className="flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer select-none hover:bg-[var(--bg-light)]/60"
                              >
                                <span className="text-sm text-[var(--text-dark)]">
                                  {p.label}
                                  {outsideRole && <span className="text-[11px] text-[var(--muted)] mr-2">(مش من صفحات دوره)</span>}
                                </span>
                                <input
                                  type="checkbox"
                                  checked={on}
                                  disabled={savingPagesId === u.id}
                                  onChange={(e) => handleTogglePage(u, p.key, e.target.checked)}
                                  className="w-4 h-4 accent-[var(--primary)]"
                                />
                              </label>
                            )
                          })}
                        </div>
                      </div>
                    ))}

                    {lockedPages.length > 0 && (
                      <div className="border border-[var(--border)] rounded-lg overflow-hidden opacity-70">
                        <div className="px-3.5 py-2 bg-[var(--bg-light)] text-xs font-bold text-[var(--muted)]">صفحات مدير النظام فقط (بياناتها محمية في القاعدة)</div>
                        <div className="divide-y divide-[var(--border)]">
                          {lockedPages.map((p) => (
                            <div key={p.key} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                              <span className="text-sm text-[var(--muted)]">{p.label}</span>
                              <span className="text-[11px] text-[var(--muted)]">مقفولة</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ============ قايمة الكروت ============
  const filteredUsers = users.filter((u) => {
    if (roleFilter !== 'all' && u.role !== roleFilter) return false
    const q = searchQuery.trim().toLowerCase()
    if (!q) return true
    return (u.full_name || '').toLowerCase().includes(q)
  })

  const countOf = (role) => users.filter((u) => u.role === role).length

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-5">
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { key: 'all', label: 'الكل', count: users.length },
            { key: 'manager', label: 'مدير النظام', count: countOf('manager') },
            { key: 'operations', label: 'مسؤول التشغيل', count: countOf('operations') },
            { key: 'fuel', label: 'مسؤول السولار', count: countOf('fuel') },
          ].map((f) => (
            <button
              key={f.key}
              onClick={() => setRoleFilter(f.key)}
              className={`px-3 py-1.5 rounded-md text-xs font-bold border transition-colors ${
                roleFilter === f.key
                  ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                  : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:border-[var(--accent)]'
              }`}
            >
              {f.label} <span className={roleFilter === f.key ? 'opacity-80' : ''}>{f.count}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث بالاسم..."
            className="w-56 bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm text-[var(--text-dark)] outline-none focus:border-[var(--accent)]"
          />
          <button
            onClick={() => setShowAddForm((v) => !v)}
            className="text-sm px-4 py-2 rounded-md bg-[var(--primary)] text-white font-bold hover:bg-[var(--primary-hover)] transition-colors whitespace-nowrap"
          >
            {showAddForm ? 'إلغاء' : '+ مستخدم جديد'}
          </button>
        </div>
      </div>

      {messageBox}

      {showAddForm && (
        <form onSubmit={handleCreateUser} className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-sm p-6 space-y-4">
          <h3 className="text-sm font-bold text-[var(--text-dark)]">إضافة مستخدم جديد</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[var(--muted)] text-xs font-semibold mb-1">الاسم بالكامل</label>
              <input
                type="text"
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] text-xs font-semibold mb-1">الدور</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
              >
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[var(--muted)] text-xs font-semibold mb-1">الموقع (لمسؤول التشغيل)</label>
              <select
                value={newSiteId}
                onChange={(e) => setNewSiteId(e.target.value)}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
              >
                <option value="">بدون موقع</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[var(--muted)] text-xs font-semibold mb-1">البريد الإلكتروني</label>
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] text-xs font-semibold mb-1">كلمة السر (6 حروف/أرقام على الأقل)</label>
              <input
                type="text"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={creating}
            className="text-sm px-5 py-2.5 rounded-md bg-[var(--accent)] text-[var(--text-dark)] font-bold hover:bg-[#c49f2f] transition-colors disabled:bg-[var(--muted)]"
          >
            {creating ? 'جارٍ الإنشاء...' : 'إنشاء المستخدم'}
          </button>
        </form>
      )}

      {loading ? (
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-sm text-center py-12 text-[var(--muted)]">جارٍ التحميل...</div>
      ) : filteredUsers.length === 0 ? (
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-sm text-center py-12 text-[var(--muted)]">
          {users.length === 0 ? 'لا يوجد مستخدمون' : 'لا يوجد مستخدمون مطابقين للفلتر'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 auto-rows-fr">
          {filteredUsers.map((u, idx) => {
            const visible = visibleKeysFor(u)
            const myExtra = extraSites[u.id] || []
            const siteName = sites.find((s) => s.id === u.site_id)?.name
            return (
              <div key={u.id} className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-sm p-5 flex flex-col h-full">
                <div className="flex items-start gap-3">
                  <div
                    className="w-11 h-11 rounded-xl flex items-center justify-center text-white text-base font-bold shrink-0"
                    style={{ background: AVATAR_COLORS[idx % AVATAR_COLORS.length] }}
                  >
                    {initialOf(u.full_name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-[var(--text-dark)] truncate">
                      {u.full_name}
                      {u.id === currentUser.id && <span className="text-[11px] font-bold text-[var(--accent-text)] mr-1.5">(أنت)</span>}
                    </div>
                    <span className={`inline-block mt-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${rolePillCls(u.role)}`}>
                      {roleLabel(u.role)}
                    </span>
                  </div>
                </div>

                <div className="mt-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--muted)]">الموقع الأساسي</span>
                    <span className="font-semibold text-[var(--text-dark)] truncate">{u.role === 'manager' ? 'كل المواقع' : siteName || 'بدون موقع'}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--muted)]">مواقع إضافية</span>
                    <span className="font-semibold text-[var(--text-dark)]">
                      {u.role === 'manager' ? 'كل المواقع' : u.all_sites ? 'كل المواقع' : myExtra.length > 0 ? `${myExtra.length} موقع` : 'مفيش'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--muted)]">الصفحات</span>
                    <span className="font-semibold text-[var(--text-dark)]">
                      {u.role === 'manager' ? 'كل الصفحات' : `${visible.length} من ${grantablePages.length}`}
                    </span>
                  </div>
                </div>

                <button
                  onClick={() => {
                    setOpenUserId(u.id)
                    setMessage(null)
                  }}
                  className="mt-5 w-full py-2 rounded-md border border-[var(--border)] text-xs font-bold text-[var(--text-dark)] hover:border-[var(--accent)] hover:text-[var(--accent-text)] transition-colors mt-auto"
                >
                  فتح البروفايل
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
