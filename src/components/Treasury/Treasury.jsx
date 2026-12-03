import LiveEntry from '../Demo/LiveEntry'
import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { useToast } from '../common/Toast'
import CurrencyField from '../common/CurrencyField'
import { fmtDate } from '../../utils/dates'
import { money } from '../../utils/format'
const jm = (v) => `${money(v)} ج.م`

// الخزنة والبنوك — صفحة للمدير. الأرصدة محسوبة في القاعدة (treasury_summary) من:
// افتتاحي + داخل − خارج − دفعات الموردين المربوطة بالخزنة. مفيش حاجة هنا بتغيّر عمليات أو أرصدة موردين.
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Cairo' })
const kindLabel = { cash: 'خزنة', bank: 'بنك' }
const inputCls = 'w-full bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm text-[var(--text-dark)]'
const btn = 'px-4 py-2 rounded-md bg-[var(--accent)] text-[var(--on-accent)] text-sm font-bold hover:bg-[var(--accent-hover)] disabled:opacity-50'
const btn2 = 'px-3 py-1.5 rounded-md border border-[var(--border)] text-xs font-bold text-[var(--text-dark)] hover:bg-[var(--bg-light)]'

export default function Treasury() {
  const showToast = useToast()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState(null)
  const [moves, setMoves] = useState([])
  const [mvFrom, setMvFrom] = useState('')
  const [mvTo, setMvTo] = useState('')
  const [pays, setPays] = useState([])
  const [panel, setPanel] = useState('') // 'account' | 'move' | 'transfer'
  const [f, setF] = useState({ name: '', kind: 'cash', amount: '', date: today(), direction: 'in', note: '', to: '', code: '' })
  const [busy, setBusy] = useState(false)
  const [acc, setAcc] = useState(null) // خريطة account_id → سطر المطابقة (لو حزمة المحاسبة مركّبة)
  const [glAccounts, setGlAccounts] = useState([])
  const [link, setLink] = useState('')
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('treasury_summary')
    if (error) { showToast('تعذّر تحميل الأرصدة: ' + error.message, 'error'); setRows([]) } else setRows(data || [])
    setLoading(false)
    // المطابقة مع دفتر اليومية — لو حزمة المحاسبة مش مركّبة بترجع خطأ وبنخفي العمود بهدوء
    const [rec, ch] = await Promise.all([
      supabase.rpc('acc_money_account_balances'),
      supabase.rpc('acc_chart'),
    ])
    if (!rec.error && Array.isArray(rec.data)) {
      const map = {}
      rec.data.forEach((r) => { map[r.id] = r })
      setAcc(map)
      setGlAccounts((ch.error ? [] : (ch.data || [])).filter((a) => a.is_postable && String(a.code).startsWith('14')))
    } else setAcc(null)
  }, [showToast])

  useEffect(() => { load() }, [load])

  async function openAccount(a, code) {
    setSelected(a)
    setLink(code !== undefined ? code : ((acc && acc[a.account_id] && acc[a.account_id].account_code) || ''))
    const [m, p] = await Promise.all([
      supabase.from('money_movements').select('id, movement_date, direction, amount, note, transfer_group').eq('account_id', a.account_id).eq('is_active', true).order('movement_date', { ascending: false }).order('id', { ascending: false }).limit(200),
      supabase.rpc('treasury_payments', { p_account_id: a.account_id }),
    ])
    setMoves(m.data || [])
    setPays(p.data || [])
  }

  async function addAccount() {
    if (!f.name.trim()) return showToast('اكتب اسم الخزنة أو البنك', 'error')
    setBusy(true)
    const payload = { name: f.name.trim(), kind: f.kind, opening_balance: Number(f.amount || 0), opening_date: f.date }
    if (acc && f.code) payload.account_code = f.code
    const { error } = await supabase.from('money_accounts').insert(payload)
    setBusy(false)
    if (error) return showToast('تعذّر الحفظ: ' + error.message, 'error')
    showToast('تمت الإضافة', 'success')
    setPanel(''); setF((p) => ({ ...p, name: '', amount: '', note: '', code: '' })); load()
  }

  async function saveLink() {
    if (!selected) return
    setBusy(true)
    const { error } = await supabase.from('money_accounts').update({ account_code: link || null }).eq('id', selected.account_id)
    setBusy(false)
    if (error) return showToast('تعذّر ربط الحساب: ' + error.message, 'error')
    showToast('تم ربط الحساب المحاسبي', 'success')
    await load()
    openAccount({ ...selected, account_code: link || null }, link || '')
  }

  async function addMove() {
    if (!selected) return
    if (!(Number(f.amount) > 0)) return showToast('اكتب مبلغ أكبر من صفر', 'error')
    setBusy(true)
    const { error } = await supabase.from('money_movements').insert({ account_id: selected.account_id, movement_date: f.date, direction: f.direction, amount: Number(f.amount), note: f.note || null })
    setBusy(false)
    if (error) return showToast('تعذّر الحفظ: ' + error.message, 'error')
    showToast('تم تسجيل الحركة', 'success')
    setPanel(''); setF((p) => ({ ...p, amount: '', note: '' })); await load(); openAccount(selected)
  }

  async function transfer() {
    if (!selected || !f.to) return showToast('اختار الخزنة اللي هتتحول لها', 'error')
    if (!(Number(f.amount) > 0)) return showToast('اكتب مبلغ أكبر من صفر', 'error')
    const g = crypto.randomUUID()
    setBusy(true)
    const { error } = await supabase.from('money_movements').insert([
      { account_id: selected.account_id, movement_date: f.date, direction: 'out', amount: Number(f.amount), note: f.note || 'تحويل', transfer_group: g },
      { account_id: Number(f.to), movement_date: f.date, direction: 'in', amount: Number(f.amount), note: f.note || 'تحويل', transfer_group: g },
    ])
    setBusy(false)
    if (error) return showToast('تعذّر التحويل: ' + error.message, 'error')
    showToast('تم التحويل', 'success')
    setPanel(''); setF((p) => ({ ...p, amount: '', note: '', to: '' })); await load(); openAccount(selected)
  }

  async function removeMove(m) {
    if (!window.confirm('إلغاء الحركة دي؟' + (m.transfer_group ? ' (هتتلغي حركة التحويل من الطرفين)' : ''))) return
    let q = supabase.from('money_movements').update({ is_active: false })
    q = m.transfer_group ? q.eq('transfer_group', m.transfer_group) : q.eq('id', m.id)
    const { error } = await q
    if (error) return showToast('تعذّر الإلغاء: ' + error.message, 'error')
    await load(); openAccount(selected)
  }

  const active = rows.filter((r) => r.is_active)
  const total = active.reduce((s, r) => s + Number(r.balance || 0), 0)
  const diffCount = acc ? active.filter((a) => acc[a.account_id] && acc[a.account_id].account_code && Number(acc[a.account_id].diff || 0) !== 0).length : 0
  const unlinked = acc ? active.filter((a) => !acc[a.account_id] || !acc[a.account_id].account_code).length : 0

  const accCell = (a) => {
    if (!acc) return <span className="text-xs text-[var(--muted)]">—</span>
    const r = acc[a.account_id]
    if (!r || !r.account_code) return <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--bg-light)] text-[var(--muted)] border border-[var(--border)]">غير مربوط</span>
    const d = Number(r.diff || 0)
    return (
      <div className="flex items-center justify-center gap-2">
        <span className="text-xs font-bold text-[var(--text-dark)]">{r.account_code}</span>
        {d === 0
          ? <span className="text-[11px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">مطابق</span>
          : <span className="text-[11px] px-1.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200" title={`رصيد الخزنة ${jm(r.book_balance)} · رصيد الدفتر ${jm(r.gl_balance)}`}>فرق {jm(Math.abs(d))}</span>}
      </div>
    )
  }
  const th = 'px-3 py-2 text-xs text-[var(--muted)] font-semibold text-center border-b border-[var(--border)]'
  const td = 'px-3 py-2 text-center text-sm border-b border-[var(--border)]'

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-extrabold text-[var(--text-dark)]">الخزنة والبنوك</h2>
        <p className="text-sm text-[var(--muted)]">رصيد كل خزنة وبنك، الداخل والخارج، والتحويل بينهم. دفعات الموردين اللي تختار لها خزنة بتتخصم من رصيدها تلقائيًا. مفيش تأثير على أرصدة الموردين أو العمليات.</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-3.5"><div className="text-xs text-[var(--muted)] mb-1">إجمالي الأرصدة</div><div className="text-2xl font-extrabold text-[var(--text-dark)]">{jm(total)}</div></div>
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-3.5"><div className="text-xs text-[var(--muted)] mb-1">عدد الخزن والبنوك</div><div className="text-2xl font-extrabold text-[var(--text-dark)]">{active.length}</div></div>
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-3.5"><div className="text-xs text-[var(--muted)] mb-1">دفعات موردين مخصومة</div><div className="text-2xl font-extrabold text-[var(--text-dark)]">{jm(active.reduce((s, r) => s + Number(r.payments_out || 0), 0))}</div></div>
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-3.5">
          <div className="text-xs text-[var(--muted)] mb-1">مطابقة دفتر اليومية</div>
          {!acc ? <div className="text-sm font-bold text-[var(--muted)]">حزمة المحاسبة غير مركّبة</div> : (
            <div className={`text-2xl font-extrabold ${diffCount ? 'text-red-600' : 'text-emerald-700'}`}>
              {diffCount ? `${diffCount} فرق` : 'كلها مطابقة'}
              {unlinked > 0 && <span className="block text-[11px] font-normal text-[var(--muted)] mt-0.5">{unlinked} خزنة غير مربوطة بحساب</span>}
            </div>
          )}
        </div>
      </div>

      <div className="flex gap-2 print:hidden"><button type="button" className={btn} onClick={() => setPanel(panel === 'account' ? '' : 'account')}>+ إضافة خزنة أو بنك</button></div>

      {panel === 'account' && (
        <div className={`bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 grid grid-cols-1 ${acc ? 'md:grid-cols-6' : 'md:grid-cols-5'} gap-3 items-end`}>
          <div><label className="block text-xs font-semibold mb-1">الاسم</label><input className={inputCls} value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="مثلًا: خزنة المكتب" /></div>
          <div><label className="block text-xs font-semibold mb-1">النوع</label><select className={inputCls} value={f.kind} onChange={(e) => set('kind', e.target.value)}><option value="cash">خزنة</option><option value="bank">بنك</option></select></div>
          <CurrencyField label="الرصيد الافتتاحي" value={f.amount} onChange={(v) => set('amount', v)} />
          <div><label className="block text-xs font-semibold mb-1">تاريخ الافتتاحي</label><input type="date" className={inputCls} value={f.date} onChange={(e) => set('date', e.target.value)} /></div>
          {acc && (
            <div><label className="block text-xs font-semibold mb-1">الحساب المحاسبي</label>
              <select className={inputCls} value={f.code} onChange={(e) => set('code', e.target.value)}>
                <option value="">بدون ربط</option>
                {glAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
              </select>
            </div>
          )}
          <button type="button" className={btn} disabled={busy} onClick={addAccount}>حفظ</button>
        </div>
      )}

      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl overflow-x-auto">
        {loading ? <p className="p-6 text-center text-[var(--muted)]">جارٍ التحميل...</p> : active.length === 0 ? <p className="p-6 text-center text-[var(--muted)]">لسه ما فيش خزنة أو بنك. أضف أول واحدة بالرصيد الافتتاحي.</p> : (
          <table className="w-full">
            <thead><tr><th className={`${th} text-right`}>الاسم</th><th className={th}>النوع</th><th className={th}>افتتاحي</th><th className={th}>داخل</th><th className={th}>خارج</th><th className={th}>دفعات موردين</th><th className={th}>الرصيد</th>{acc && <th className={th}>الحساب المحاسبي</th>}<th className={th}></th></tr></thead>
            <tbody>
              {active.map((a) => (
                <tr key={a.account_id} className={selected?.account_id === a.account_id ? 'bg-[var(--bg-light)]' : ''}>
                  <td className={`${td} text-right font-semibold`}>{a.name}</td>
                  <td className={td}>{kindLabel[a.kind]}</td>
                  <td className={td}>{jm(a.opening_balance)}</td>
                  <td className={td}>{jm(a.total_in)}</td>
                  <td className={td}>{jm(a.total_out)}</td>
                  <td className={td}>{jm(a.payments_out)}</td>
                  <td className={`${td} font-extrabold ${Number(a.balance) < 0 ? 'text-red-600' : ''}`}>{jm(a.balance)}</td>
                  {acc && <td className={td}>{accCell(a)}</td>}
                  <td className={td}><button type="button" className={btn2} onClick={() => openAccount(a)}>تفاصيل</button></td>
                </tr>
              ))}
              <tr className="bg-[var(--bg-light)] font-bold"><td className={`${td} text-right`} colSpan={6}>الإجمالي</td><td className={td}>{jm(total)}</td>{acc && <td className={td}></td>}<td className={td}></td></tr>
            </tbody>
          </table>
        )}
      </div>

      {selected && (
        <div className="bg-[var(--surface)] border border-[var(--border)] border-r-4 border-r-[var(--accent)] rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h3 className="font-bold text-[var(--text-dark)]">{selected.name} <span className="text-xs font-normal text-[var(--muted)]">({kindLabel[selected.kind]})</span></h3>
            <div className="flex gap-2 print:hidden">
              <button type="button" className={btn2} onClick={() => { set('direction', 'in'); setPanel('move') }}>+ إيداع</button>
              <button type="button" className={btn2} onClick={() => { set('direction', 'out'); setPanel('move') }}>− سحب</button>
              <button type="button" className={btn2} onClick={() => setPanel('transfer')}>⇄ تحويل</button>
              <button type="button" className={btn2} onClick={() => { setSelected(null); setPanel('') }}>✕ إغلاق</button>
            </div>
          </div>
          {(panel === 'move' || panel === 'transfer') && (
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
              <CurrencyField label={panel === 'transfer' ? 'مبلغ التحويل' : f.direction === 'in' ? 'مبلغ الإيداع' : 'مبلغ السحب'} value={f.amount} onChange={(v) => set('amount', v)} />
              <div><label className="block text-xs font-semibold mb-1">التاريخ</label><input type="date" className={inputCls} value={f.date} onChange={(e) => set('date', e.target.value)} /></div>
              {panel === 'transfer' && (
                <div><label className="block text-xs font-semibold mb-1">تحويل إلى</label><select className={inputCls} value={f.to} onChange={(e) => set('to', e.target.value)}><option value="">اختار</option>{active.filter((a) => a.account_id !== selected.account_id).map((a) => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}</select></div>
              )}
              <div><label className="block text-xs font-semibold mb-1">بيان (اختياري)</label><input className={inputCls} value={f.note} onChange={(e) => set('note', e.target.value)} /></div>
              <div className="md:col-span-5"><LiveEntry kind={panel === 'transfer' ? 'transfer' : 'money'} user={{ role: 'manager' }} draft={{ account_id: selected.account_id, movement_date: f.date, direction: f.direction, amount: Number(f.amount) || 0, note: f.note, to: f.to }} /></div>
              <button type="button" className={btn} disabled={busy} onClick={panel === 'transfer' ? transfer : addMove}>حفظ</button>
            </div>
          )}
          {acc && (
            <div className="bg-[var(--bg-light)] border border-[var(--border)] rounded-lg p-3 flex flex-wrap items-end gap-3 print:hidden">
              <div className="min-w-[240px]">
                <label className="block text-xs font-semibold mb-1">الحساب المحاسبي المرتبط</label>
                <select className={inputCls} value={link} onChange={(e) => setLink(e.target.value)}>
                  <option value="">بدون ربط</option>
                  {glAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
                </select>
              </div>
              <button type="button" className={btn} disabled={busy} onClick={saveLink}>ربط</button>
              <div className="text-xs text-[var(--muted)] leading-5">
                {acc[selected.account_id] ? (
                  <>
                    رصيد الخزنة {jm(acc[selected.account_id].book_balance)} · رصيد الدفتر {jm(acc[selected.account_id].gl_balance)}
                    {Number(acc[selected.account_id].diff || 0) === 0
                      ? <span className="ms-2 text-emerald-700 font-bold">مطابق</span>
                      : <span className="ms-2 text-red-600 font-bold">فرق {jm(Math.abs(Number(acc[selected.account_id].diff || 0)))}</span>}
                  </>
                ) : 'مفيش بيانات مطابقة للحساب ده.'}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <h4 className="text-sm font-bold mb-2">حركات الخزنة</h4>
              <div className="flex flex-wrap items-end gap-3 mb-3 print:hidden">
                <label className="text-xs text-[var(--muted)]">من تاريخ
                  <input type="date" value={mvFrom} onChange={(e) => setMvFrom(e.target.value)} className="block mt-1 bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm text-[var(--text-dark)]" />
                </label>
                <label className="text-xs text-[var(--muted)]">إلى تاريخ
                  <input type="date" value={mvTo} onChange={(e) => setMvTo(e.target.value)} className="block mt-1 bg-[var(--surface)] border border-[var(--border)] rounded-md px-3 py-2 text-sm text-[var(--text-dark)]" />
                </label>
                {(mvFrom || mvTo) && (
                  <button type="button" className={btn2} onClick={() => { setMvFrom(''); setMvTo('') }}>مسح الفلتر</button>
                )}
                <span className="text-xs text-[var(--muted)] ms-auto">عرض {moves.filter((m) => (!mvFrom || m.movement_date >= mvFrom) && (!mvTo || m.movement_date <= mvTo)).length} من {moves.length} حركة</span>
              </div>
              {moves.length === 0 ? <p className="text-sm text-[var(--muted)]">لا توجد حركات.</p> : (
                <table className="w-full"><thead><tr><th className={th}>التاريخ</th><th className={th}>النوع</th><th className={th}>المبلغ</th><th className={`${th} text-right`}>بيان</th><th className={th}></th></tr></thead>
                  <tbody>{moves.filter((m) => (!mvFrom || m.movement_date >= mvFrom) && (!mvTo || m.movement_date <= mvTo)).map((m) => (
                    <tr key={m.id}><td className={td}>{fmtDate(m.movement_date)}</td><td className={td}>{m.direction === 'in' ? 'داخل' : 'خارج'}</td><td className={td}>{jm(m.amount)}</td><td className={`${td} text-right text-[var(--muted)]`}>{m.note || ''}</td><td className={td}><button type="button" className={btn2} onClick={() => removeMove(m)}>إلغاء</button></td></tr>
                  ))}</tbody></table>
              )}
            </div>
            <div>
              <h4 className="text-sm font-bold mb-2">دفعات موردين خرجت منها</h4>
              {pays.length === 0 ? <p className="text-sm text-[var(--muted)]">لا توجد دفعات مربوطة بالخزنة دي.</p> : (
                <table className="w-full"><thead><tr><th className={th}>التاريخ</th><th className={`${th} text-right`}>المورد</th><th className={th}>المبلغ</th></tr></thead>
                  <tbody>{pays.map((p) => (<tr key={p.operation_id}><td className={td}>{fmtDate(p.operation_date)}</td><td className={`${td} text-right`}>{p.supplier_name || '—'}</td><td className={td}>{jm(p.amount)}</td></tr>))}</tbody></table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
