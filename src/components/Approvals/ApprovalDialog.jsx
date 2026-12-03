import { Modal } from './ApprovalUi'
import { btnPrimary, btnGhost } from './approvalStyles'
import { S } from '../../utils/approvalRequests'

// رسالة قصيرة بعد حفظ عملية محجوبة بالتاريخ: اتحفظت كطلب بانتظار موافقة المدير.
export default function ApprovalDialog({ reason, onView, onClose }) {
  return (
    <Modal width={440} onClose={onClose}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ width: 44, height: 44, margin: '0 auto 12px', borderRadius: '50%', background: '#FFFBEB', border: '1px solid #FCD34D', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#B45309" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
        </div>
        <div style={{ fontSize: 18, fontWeight: 800 }}>{S.dialogTitle}</div>
        <div style={{ fontSize: 14, color: 'var(--muted)', marginTop: 8 }}>{reason}</div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 20 }}>
          <button type="button" style={btnPrimary} onClick={onView}>{S.viewRequests}</button>
          <button type="button" style={btnGhost} onClick={onClose}>{S.close}</button>
        </div>
      </div>
    </Modal>
  )
}
