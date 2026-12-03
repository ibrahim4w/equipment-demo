import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { useToast } from '../common/Toast'
import { fmtDate } from '../../utils/dates'
import { S, notifyChanged, reasonText, qtyText } from '../../utils/approvalRequests'
import { StatusChip, Modal } from './ApprovalUi'
import { tableCard, th, td, btnGreen, btnRedGhost, btnGhost, btnPrimary } from './approvalStyles'

// شاشة المدير: القبول والرفض يتمان من هنا فقط.
const FILTERS = [
  ['pending', S.filterPendingMgr],
  ['approved', S.filterApproved],
  ['rejected', S.filterRejected],
  ['all', S.filterAll],
]

export default function ApprovalsInbox() {
  const showToast = useToast()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('pending')
  const [selected, setSelected] = useState({})
  const [dlg, setDlg] = useState(null) // { kind: 'approve' | 'reject', ids: [] }
  const [reason, setReason] = useState('')
  const [reasonErr, setReasonErr] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.from('operation_requests').select('*').order('created_at', { ascending: false }).limit(500)
    if (err) { setError(S.loadError); return }
    setError('')
    setRows(data || [])
  }, [])

  useEffect(() => {
    queueMicrotask(load)
    const t = setInterval(load, 60000)
    return () => clearInterval(t)
  }, [load])

  if (error) return <div style={{ padding: 24, color: '#B91C1C' }}>{error}</div>
  if (!rows) return <div style={{ padding: 24, color: 'var(--muted)' }}>…</div>

  const shown = rows.filter((r) => filter === 'all' || r.status === filter)
  const pendingShown = shown.filter((r) => r.status === 'pending')
  const chosen = pendingShown.filter((r) => selected[r.id]).map((r) => r.id)
  const allChecked = pendingShown.length > 0 && chosen.length === pendingShown.length

  function toggleAll() {
    const next = {}
    if (!allChecked) pendingShown.forEach((r) => { next[r.id] = true })
    setSelected(next)
  }

  function startApprove(ids) {
    if (ids.length === 0) { showToast(S.selectOne, 'error'); return }
    setDlg({ kind: 'approve', ids })
  }
  function startReject(ids) {
    if (ids.length === 0) { showToast(S.selectOne, 'error'); return }
    setReason(''); setReasonErr(false)
    setDlg({ kind: 'reject', ids })
  }

  async function runApprove() {
    setBusy(true)
    let ok = 0
    const fails = []
    for (const id of dlg.ids) {
      const { error: err } = await supabase.rpc('approve_operation_request', { p_id: id })
      if (err) fails.push(err.message); else ok++
    }
    setBusy(false)
    setDlg(null)
    setSelected({})
    if (ok > 0) showToast(dlg.ids.length === 1 ? S.approvedOk : S.approvedMany(ok), 'success')
    if (fails.length > 0) showToast(fails.length === 1 && dlg.ids.length === 1 ? S.approveFailed(fails[0]) : S.approveFailedMany(fails.length, fails[0]), 'error')
    await load()
    notifyChanged()
  }

  async function runReject() {
    if (!reason.trim()) { setReasonErr(true); return }
    setBusy(true)
    let ok = 0
    const fails = []
    for (const id of dlg.ids) {
      const { error: err } = await supabase.rpc('reject_operation_request', { p_id: id, p_reason: reason.trim() })
      if (err) fails.push(err.message); else ok++
    }
    setBusy(false)
    setDlg(null)
    setSelected({})
    if (ok > 0) showToast(dlg.ids.length === 1 ? S.rejectedOk : S.rejectedMany(ok), 'success')
    if (fails.length > 0) showToast(S.rejectFailed(fails[0]), 'error')
    await load()
    notifyChanged()
  }

  const periodCount = dlg?.kind === 'approve' ? rows.filter((r) => dlg.ids.includes(r.id) && r.block_reason === 'approved_period').length : 0

  return (
    <div>
      <p style={{ fontSize: 13.5, color: 'var(--muted)', margin: '0 0 14px' }}>{S.approvalsHelp}</p>
      <div style={{ display: 'flex', gap: 8, margin: '0 0 14px', flexWrap: 'wrap' }}>
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" onClick={() => { setFilter(k); setSelected({}) }}
            style={{ padding: '6px 16px', borderRadius: 999, fontSize: 13, fontWeight: 700, cursor: 'pointer', background: filter === k ? 'var(--accent, #0F766E)' : 'var(--surface)', color: filter === k ? '#fff' : 'var(--muted)', border: filter === k ? '1px solid transparent' : '1px solid var(--border)' }}>{label}</button>
        ))}
      </div>
      {pendingShown.length > 0 && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 14, flexWrap: 'wrap' }}>
          <button type="button" style={{ ...btnGreen, padding: '9px 18px', fontSize: 14 }} onClick={() => startApprove(chosen)}>{S.approveSelected(chosen.length)}</button>
          <button type="button" style={{ ...btnRedGhost, padding: '9px 18px', fontSize: 14 }} onClick={() => startReject(chosen)}>{S.rejectSelected}</button>
          <span style={{ fontSize: 13, color: 'var(--muted)' }}>{S.confirmHint}</span>
        </div>
      )}
      <div style={tableCard}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={th}><input type="checkbox" checked={allChecked} onChange={toggleAll} disabled={pendingShown.length === 0} /></th>
                {[S.colRequester, S.colOpDate, S.colSupplier, S.colClient, S.colEquipment, S.colQty, S.colBlock, S.colUserNote, filter === 'pending' ? S.colDecision : S.colStatus].map((h) => <th key={h} style={th}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && <tr><td colSpan={10} style={{ ...td, color: 'var(--muted)' }}>{S.empty}</td></tr>}
              {shown.map((r) => (
                <tr key={r.id}>
                  <td style={td}>{r.status === 'pending' && <input type="checkbox" checked={!!selected[r.id]} onChange={(e) => setSelected((s) => ({ ...s, [r.id]: e.target.checked }))} />}</td>
                  <td style={td}>{r.requester_name || '—'}</td>
                  <td style={td}>{fmtDate(r.operation_date)}</td>
                  <td style={td}>{r.labels?.supplier || '—'}</td>
                  <td style={td}>{r.labels?.client || '—'}</td>
                  <td style={td}>{r.labels?.equipment || '—'}</td>
                  <td style={td}>{qtyText(r.payload)}</td>
                  <td style={{ ...td, color: '#92400E', fontWeight: 700 }}>{reasonText(r)}</td>
                  <td style={td}>{r.user_note || '—'}</td>
                  <td style={td}>
                    {r.status === 'pending' ? (
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}>
                        <button type="button" style={btnGreen} onClick={() => startApprove([r.id])}>{S.approve}</button>
                        <button type="button" style={btnRedGhost} onClick={() => startReject([r.id])}>{S.reject}</button>
                      </div>
                    ) : (
                      <div><StatusChip status={r.status} />{r.status === 'rejected' && r.reject_reason && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{r.reject_reason}</div>}{r.status === 'approved' && r.operation_id && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{S.fOperationNo}: {r.operation_id}</div>}</div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div style={{ marginTop: 14, fontSize: 13, color: 'var(--muted)' }}>{S.approvalsFooter}</div>

      {dlg?.kind === 'approve' && (
        <Modal width={460} onClose={() => !busy && setDlg(null)}>
          <div style={{ fontSize: 18, fontWeight: 800, textAlign: 'center' }}>{S.approveTitle}</div>
          <div style={{ fontSize: 14, color: 'var(--muted)', margin: '12px 0 4px', textAlign: 'center' }}>{dlg.ids.length === 1 ? S.approveBody : S.approveBodyMany(dlg.ids.length)}</div>
          {periodCount > 0 && <div style={{ marginTop: 10, padding: '10px 14px', borderRadius: 10, background: '#FFFBEB', border: '1px solid #FCD34D', color: '#92400E', fontSize: 13.5, fontWeight: 600 }}>{S.approveWarnPeriod}</div>}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 20 }}>
            <button type="button" disabled={busy} style={btnPrimary} onClick={runApprove}>{S.approveConfirm}</button>
            <button type="button" disabled={busy} style={btnGhost} onClick={() => setDlg(null)}>{S.cancel}</button>
          </div>
        </Modal>
      )}
      {dlg?.kind === 'reject' && (
        <Modal width={460} onClose={() => !busy && setDlg(null)}>
          <div style={{ fontSize: 18, fontWeight: 800, textAlign: 'center' }}>{S.rejectTitle}</div>
          <div style={{ fontSize: 13.5, color: 'var(--muted)', margin: '14px 0 6px' }}>{S.rejectReasonLabel}</div>
          <textarea value={reason} onChange={(e) => { setReason(e.target.value); setReasonErr(false) }} placeholder={S.rejectReasonPlaceholder} rows={3}
            style={{ width: '100%', border: `1px solid ${reasonErr ? '#B91C1C' : 'var(--border)'}`, borderRadius: 8, padding: 10, fontSize: 14, background: 'var(--surface)', color: 'var(--text-dark)' }} />
          {reasonErr && <div style={{ color: '#B91C1C', fontSize: 13, marginTop: 4 }}>{S.rejectReasonRequired}</div>}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 20 }}>
            <button type="button" disabled={busy} style={{ ...btnPrimary, background: '#B91C1C' }} onClick={runReject}>{S.rejectConfirm}</button>
            <button type="button" disabled={busy} style={btnGhost} onClick={() => setDlg(null)}>{S.cancel}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
