import { useState, useEffect, useRef, useCallback } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { useToast } from '../common/Toast'
import { isUnread as isUnreadFn, destination } from '../../utils/notificationState'

// تنبيهات المدير: معدة جديدة من غير سعر، تعديل/حذف/استرجاع عملية أو توريد، تغيير أسعار وإعدادات.
// التنبيهات بتتسجّل في القاعدة نفسها (triggers) فمش ممكن تتخطّاها بالتحايل على الشاشة.
// بيتجدّد كل 45 ثانية (حتى والتبويب في الخلفية) ولما ترجع للتبويب. أي تنبيه جديد بيطلّع صوت + إشعار صغير.

const POLL_MS = 45000
const SOUND_KEY = 'eq_notif_sound'

// صوت التنبيه: نغمة قصيرة بتتولّد في المتصفح (مفيش ملف صوت). التحذيرات (معدة من غير سعر، حذف...) نغمتها تلاتية أعلى.
// المتصفح بيمنع الصوت قبل أول ضغطة/لمسة في الصفحة، فبنفتح الصوت أول ما تدوس على أي حاجة.
let audioCtx = null
function getAudioCtx() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    if (!audioCtx) audioCtx = new AC()
    if (audioCtx.state === 'suspended') audioCtx.resume()
    return audioCtx
  } catch {
    return null
  }
}
function tone(ctx, freq, start, dur, vol = 0.2) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  const t0 = ctx.currentTime + start
  osc.type = 'sine'
  osc.frequency.value = freq
  gain.gain.setValueAtTime(0.0001, t0)
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(t0)
  osc.stop(t0 + dur + 0.05)
}
function playChime(urgent) {
  const ctx = getAudioCtx()
  if (!ctx) return
  if (urgent) {
    tone(ctx, 880, 0, 0.18)
    tone(ctx, 1175, 0.2, 0.18)
    tone(ctx, 1480, 0.4, 0.3)
  } else {
    tone(ctx, 784, 0, 0.16)
    tone(ctx, 1047, 0.17, 0.26)
  }
}
function readSoundPref() {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off'
  } catch {
    return true
  }
}

function timeAgo(iso) {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime())
  const min = Math.floor(diff / 60000)
  if (min < 1) return 'دلوقتي'
  if (min < 60) return `من ${min.toLocaleString('en-US')} دقيقة`
  const hrs = Math.floor(min / 60)
  if (hrs < 24) return `من ${hrs.toLocaleString('en-US')} ساعة`
  const d = new Date(iso)
  return d.toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' })
}

export default function NotificationBell({ currentUser, onNavigate }) {
  const showToast = useToast()
  const me = currentUser?.id
  const [items, setItems] = useState([])
  const [reads, setReads] = useState({}) // الإشعارات اللي اتقرت كل واحد لوحده: { id: created_at وقت القراءة }
  const [lastSeen, setLastSeen] = useState(null) // آخر تنبيه اتشاف (created_at بتاع القاعدة، مش ساعة الجهاز)
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)
  const knownKeys = useRef(null) // null = أول تحميل (من غير إشعارات منبثقة)
  const baseTitle = useRef(typeof document !== 'undefined' ? document.title : '')
  const [soundOn, setSoundOn] = useState(readSoundPref)
  const soundOnRef = useRef(soundOn)
  soundOnRef.current = soundOn

  // أول ضغطة/لمسة في الصفحة تفتح الصوت (شرط المتصفح)
  useEffect(() => {
    const unlock = () => {
      getAudioCtx()
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [])

  function toggleSound() {
    const next = !soundOn
    setSoundOn(next)
    try {
      localStorage.setItem(SOUND_KEY, next ? 'on' : 'off')
    } catch {
      /* مش مشكلة */
    }
    if (next) playChime(false) // نسمّعه النغمة عشان يعرف شكلها
  }

  const load = useCallback(async () => {
    if (!me) return
    const [notifRes, stateRes, readsRes] = await Promise.all([
      supabase
        .from('notifications')
        .select('id, created_at, kind, severity, title, body, ref_table, ref_id, actor_id, actor_name, cnt')
        // تنبيهات اللي عملوه مديرين تانيين بس — اللي إنت عملته بنفسك مش محتاج تنبيه
        .or(`actor_id.is.null,actor_id.neq.${me}`)
        .order('created_at', { ascending: false })
        .limit(60),
      supabase.from('notification_state').select('last_seen_at').eq('user_id', me).maybeSingle(),
      supabase.from('notification_reads').select('notification_id, read_at').eq('user_id', me),
    ])
    if (notifRes.error) return // مفيش تنبيهات لو القراءة اتمنعت — مش هنزعّج المستخدم بخطأ
    const rows = notifRes.data || []
    setItems(rows)
    setLastSeen(stateRes.data?.last_seen_at || null)
    if (!readsRes.error) setReads(Object.fromEntries((readsRes.data || []).map((r) => [r.notification_id, r.read_at])))

    const keys = new Set(rows.map((r) => `${r.id}:${r.created_at}`))
    if (knownKeys.current) {
      const fresh = rows.filter((r) => !knownKeys.current.has(`${r.id}:${r.created_at}`))
      if (fresh.length > 0 && soundOnRef.current) playChime(fresh.some((r) => r.severity === 'warn'))
      if (fresh.length === 1) showToast(fresh[0].title, fresh[0].severity === 'warn' ? 'error' : 'success')
      else if (fresh.length > 1) showToast(`وصلك ${fresh.length.toLocaleString('en-US')} تنبيهات جديدة`, 'success')
    }
    knownKeys.current = keys
  }, [me, showToast])

  useEffect(() => {
    load()
    const timer = setInterval(load, POLL_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') load()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load])

  const isUnread = (n) => isUnreadFn(n, lastSeen, reads)
  const unreadCount = items.filter(isUnread).length

  // رقم التنبيهات الجديدة في عنوان التبويب
  useEffect(() => {
    const base = baseTitle.current
    document.title = unreadCount > 0 ? `(${unreadCount}) ${base}` : base
    return () => {
      document.title = base
    }
  }, [unreadCount])

  const markAllSeen = useCallback(async () => {
    if (!me || items.length === 0) return
    const newest = items[0].created_at
    if (lastSeen && new Date(lastSeen) >= new Date(newest)) return
    setLastSeen(newest)
    await supabase.from('notification_state').upsert({ user_id: me, last_seen_at: newest }, { onConflict: 'user_id' })
  }, [me, items, lastSeen])

  // قفل القايمة مابيعلّم حاجة مقروءة — الإشعار بيتقري لما تفتحه، أو بزرار «تعليم الكل كمقروء»
  function closePanel() {
    setOpen(false)
  }

  async function markOneRead(n) {
    if (!me || !isUnread(n)) return
    setReads((r) => ({ ...r, [n.id]: n.created_at }))
    await supabase.from('notification_reads').upsert({ user_id: me, notification_id: n.id, read_at: n.created_at }, { onConflict: 'user_id,notification_id' })
  }

  // قفل القايمة بالضغط بره أو بزرار Esc
  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) closePanel()
    }
    const onKey = (e) => {
      if (e.key === 'Escape') closePanel()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // الضغط على إشعار: يتعلّم مقروء هو بس، ويفتح الحاجة نفسها (عملية/توريد/معدة/عميل...)
  function openItem(n) {
    const dest = destination(n)
    markOneRead(n)
    closePanel()
    if (dest && onNavigate) onNavigate(dest[0], dest[1])
  }

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        onClick={() => (open ? closePanel() : setOpen(true))}
        aria-label={unreadCount > 0 ? `التنبيهات — ${unreadCount} جديد` : 'التنبيهات'}
        aria-expanded={open}
        title="التنبيهات"
        className="relative inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text-dark)] hover:border-[var(--accent)] transition-colors"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8" />
          <path d="M10.3 20a2 2 0 0 0 3.4 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -left-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent)] text-[var(--on-accent)] text-[12px] font-extrabold flex items-center justify-center">
            {unreadCount > 99 ? '99+' : unreadCount.toLocaleString('en-US')}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="التنبيهات"
          className="fixed inset-x-2 top-16 md:absolute md:inset-x-auto md:top-auto md:left-0 md:mt-2 md:w-[420px] max-h-[70vh] overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xl z-50"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)] sticky top-0 bg-[var(--surface)]">
            <p className="font-bold text-[var(--text-dark)] text-sm">التنبيهات</p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleSound}
                aria-pressed={soundOn}
                className="text-xs text-[var(--muted)] font-semibold hover:text-[var(--text-dark)]"
              >
                {soundOn ? '🔔 الصوت شغّال' : '🔕 الصوت مقفول'}
              </button>
              {unreadCount > 0 && (
                <button type="button" onClick={markAllSeen} className="text-xs text-[var(--accent-text)] font-semibold hover:underline">
                  تعليم الكل كمقروء
                </button>
              )}
            </div>
          </div>

          {items.length === 0 ? (
            <p className="text-center text-sm text-[var(--muted)] py-10">مفيش تنبيهات</p>
          ) : (
            <ul>
              {items.map((n) => {
                const unread = isUnread(n)
                const clickable = !!destination(n)
                return (
                  <li key={n.id} className="border-b border-[var(--border)] last:border-b-0">
                    <button
                      type="button"
                      onClick={() => openItem(n)}
                      disabled={!clickable}
                      style={{ borderRightColor: n.severity === 'warn' ? 'var(--accent)' : 'transparent' }}
                      className={`w-full text-right px-4 py-3 border-r-4 transition-colors hover:bg-[var(--bg-light)] ${
                        unread ? 'bg-[var(--accent)]/5' : ''
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {unread && <span className="mt-1.5 w-2 h-2 rounded-full bg-[var(--accent)] shrink-0" aria-label="جديد" />}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-[var(--text-dark)]">
                            {n.title}
                            {n.cnt > 1 && <span className="text-[var(--accent-text)]"> ×{n.cnt.toLocaleString('en-US')}</span>}
                          </p>
                          {n.body && <p className="text-xs text-[var(--muted)] mt-1 whitespace-pre-line break-words">{n.body}</p>}
                          <p className="text-[13px] text-[var(--muted)] mt-1.5">
                            {n.actor_name ? `${n.actor_name} • ` : ''}
                            {timeAgo(n.created_at)}
                          </p>
                        </div>
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
