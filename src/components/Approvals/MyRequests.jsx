import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { useToast } from '../common/Toast'
import { fmtDate } from '../../utils/dates'
import { S, notifyChanged, reasonText, requestNo, qtyText, fmtDateTime } from '../../utils/approvalRequests'
import { StatusChip, Banner } from './ApprovalUi'
import { tableCard, th, td, btnGhost, btnRedGhost } from './approvalStyles'

// شاشة المستخدم: متابعة طلباته (بانتظار الموافقة / مرفوضة / مقبولة). للعرض والمتابعة فقط، القرار للمدير.
const FILTERS = [
  ['all', S.filterAll],
  ['pending', S.filterPending],
  ['rejected', S.filterRejected],
  ['approved', S.filterApproved],
  ['cancelled', S.filterCancelled],
]

export default function MyRequests() {
  const showToast = useToast()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [openId, setOpenId] = useState(null)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.from('operation_requests').select('*').order('created_at', { ascending: false }).limit(500)
    if (err) { setError(S.loadError); return }
    setError('')
    setRows(data || [])
  }, [])

  useEffect(() => { queueMicrotask(load) }, [load])

  const unseen = (rows || []).filter((r) => (r.status === 'approved' || r.status === 'rejected') && !r.user_seen_at)

  async function dismissBanners() {
    await supabase.rpc('mark_operation_requests_seen')
    await load()
    notifyChanged()
  }

  async function cancelRequest(r) {
    setBusy(true)
    const { error: err } = await supabase.rpc('cancel_operation_request', { p_id: r.id })
    setBusy(false)
    if (err) { showToast(S.cancelFailed + err.message, 'error'); return }
    showToast(S.cancelled, 'success')
    setConfirmCancel(false)
    await load()
    notifyChanged()
  }

  if (error) return <div style={{ padding: 24, color: '#B91C1C' }}>{error}</div>
  if (!rows) return <div style={{ padding: 24, color: 'var(--muted)' }}>…</div>

  const open = openId ? rows.find((r) => r.id === openId) : null

  if (open) {
    const p = open.payload || {}
    const l = open.labels || {}
    const fields = [
      [S.fType, p.operation_type || '—'],
      [S.fDate, fmtDate(open.operation_date)],
      [S.fSupplier, l.supplier || '—'],
      [S.fClient, l.client || '—'],
      [S.fEquipment, l.equipment || '—'],
      [S.fQty, qtyText(p)],
      [S.fNotes, open.user_note || '—'],
      [S.fBlock, reasonText(open)],
      [S.fSubmitted, fmtDateTime(open.created_at)],
      [S.fDecided, open.status === 'pending' ? '—' : fmtDateTime(open.decided_at)],
    ]
    if (open.status === 'rejected') fields.push([S.fRejectReason, open.reject_reason || '—'])
    if (open.status === 'approved') fields.push([S.fOperationNo, open.operation_id || '—'])
    return (
      <div style={{ ...tableCard, maxWidth: 680, padding: '20px 24px', margin: '8px auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <div style={{ fontSize: 18, fontWeight: 800 }}>{S.requestNo(requestNo(open))}</div>
          <StatusChip status={open.status} />
        </div>
        {fields.map(([k, v]) => (
          <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 0', borderBottom: '1px solid var(--border)', fontSize: 14 }}>
            <span style={{ color: 'var(--muted)' }}>{k}</span>
            <span style={{ fontWeight: 700, textAlign: 'left' }}>{v}</span>
          </div>
        ))}
        <div style={{ marginTop: 16, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {open.status === 'pending' && !confirmCancel && (
            <button type="button" style={{ ...btnRedGhost, padding: '9px 22px', fontSize: 14 }} onClick={() => setConfirmCancel(true)}>{S.cancelRequest}</button>
          )}
          {open.status === 'pending' && confirmCancel && (
            <>
              <button type="button" disabled={busy} style={{ ...btnRedGhost, padding: '9px 22px', fontSize: 14, background: '#B91C1C', color: '#fff' }} onClick={() => cancelRequest(open)}>{S.cancelConfirm}</button>
              <button type="button" style={btnGhost} onClick={() => setConfirmCancel(false)}>{S.cancelKeep}</button>
            </>
          )}
          <button type="button" style={btnGhost} onClick={() => { setOpenId(null); setConfirmCancel(false) }}>{S.back}</button>
        </div>
      </div>
    )
  }

  const shown = rows.filter((r) => filter === 'all' || r.status === filter)
  return (
    <div>
      <p style={{ fontSize: 13.5, color: 'var(--muted)', margin: '0 0 14px' }}>{S.myRequestsHelp}</p>
      {unseen.map((r) => (
        <Banner key={r.id} tone={r.status === 'approved' ? 'green' : 'red'} onDismiss={dismissBanners} dismissLabel={S.dismiss}>
          {r.status === 'approved' ? S.bannerApproved(requestNo(r)) : S.bannerRejected(requestNo(r), r.reject_reason || '—')}
        </Banner>
      ))}
      <div style={{ display: 'flex', gap: 8, margin: '4px 0 14px', flexWrap: 'wrap' }}>
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setFilter(k)}
            style={{ padding: '6px 16px', borderRadius: 999, fontSize: 13, fontWeight: 700, cursor: 'pointer', background: filter === k ? 'var(--accent, #1D4ED8)' : 'var(--surface)', color: filter === k ? '#fff' : 'var(--muted)', border: filter === k ? '1px solid transparent' : '1px solid var(--border)' }}>{label}</button>
        ))}
      </div>
      <div style={tableCard}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>{[S.colNo, S.colOpDate, S.colSupplier, S.colEquipment, S.colQty, S.colBlock, S.colStatus, S.colSubmitted, S.colDetails].map((h) => <th key={h} style={th}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {shown.length === 0 && <tr><td colSpan={9} style={{ ...td, color: 'var(--muted)' }}>{S.empty}</td></tr>}
              {shown.map((r) => (
                <tr key={r.id}>
                  <td style={td}>{requestNo(r)}</td>
                  <td style={td}>{fmtDate(r.operation_date)}</td>
                  <td style={td}>{r.labels?.supplier || '—'}</td>
                  <td style={td}>{r.labels?.equipment || '—'}</td>
                  <td style={td}>{qtyText(r.payload)}</td>
                  <td style={td}>{reasonText(r)}</td>
                  <td style={td}><StatusChip status={r.status} /></td>
                  <td style={td}>{fmtDate(String(r.created_at).slice(0, 10))}</td>
                  <td style={td}>
                    <button type="button" onClick={() => setOpenId(r.id)} style={{ padding: '5px 14px', borderRadius: 8, border: '1px solid #BFDBFE', background: '#EFF6FF', color: '#1D4ED8', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>{S.viewDetails}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
