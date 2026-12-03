import { Component } from 'react'

/**
 * بيمنع الشاشة البيضاء: لو صفحة وقعت بسبب خطأ في الكود، المستخدم بيشوف رسالة واضحة وزرار إعادة تحميل،
 * وزرار «نسخ تفاصيل الخطأ» يبعتها لك (واتساب مثلًا) عشان تعرف إيه اللي حصل.
 *
 * resetKey: لو اتغيّر (مثلًا المستخدم فتح صفحة تانية) الرسالة بتتشال وبتتحاول الصفحة الجديدة.
 * label: اسم المكان في التفاصيل ("الصفحة" أو "التطبيق").
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null, info: null, copied: false }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('ErrorBoundary:', error, info?.componentStack)
    this.setState({ info })
  }

  componentDidUpdate(prevProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null, info: null, copied: false })
    }
  }

  details() {
    const { error, info } = this.state
    return [
      `الوقت: ${new Date().toISOString()}`,
      `المكان: ${this.props.label || 'التطبيق'}${this.props.resetKey ? ` (${this.props.resetKey})` : ''}`,
      `الرابط: ${typeof location !== 'undefined' ? location.href : ''}`,
      `المتصفح: ${typeof navigator !== 'undefined' ? navigator.userAgent : ''}`,
      `الخطأ: ${error?.message || String(error)}`,
      `التفاصيل: ${(error?.stack || '').split('\n').slice(0, 8).join('\n')}`,
      `المكوّنات: ${(info?.componentStack || '').split('\n').slice(0, 8).join('\n')}`,
    ].join('\n')
  }

  async copy() {
    try {
      await navigator.clipboard.writeText(this.details())
      this.setState({ copied: true })
    } catch {
      window.prompt('انسخ التفاصيل دي وابعتها:', this.details())
    }
  }

  render() {
    if (!this.state.error) return this.props.children
    const box = {
      maxWidth: 520,
      margin: '48px auto',
      padding: 24,
      textAlign: 'center',
      border: '1px solid var(--border, #d6dbe6)',
      borderRadius: 16,
      background: 'var(--surface, #fff)',
      color: 'var(--text-dark, #0b1e3d)',
    }
    const btn = { padding: '8px 18px', borderRadius: 8, border: '1px solid var(--border, #d6dbe6)', background: 'var(--bg-light, #f4f6fa)', fontWeight: 700, cursor: 'pointer', margin: '0 4px' }
    return (
      <div role="alert" style={box}>
        <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 8 }}>حصلت مشكلة في {this.props.label === 'التطبيق' ? 'التطبيق' : 'الصفحة دي'}</h2>
        <p style={{ fontSize: 14, color: 'var(--muted, #566079)', marginBottom: 16, lineHeight: 1.7 }}>
          بياناتك محفوظة ومفيش حاجة ضاعت. جرّب إعادة التحميل، ولو اتكررت دوس «نسخ تفاصيل الخطأ» وابعتها للمسؤول.
        </p>
        <button type="button" style={{ ...btn, background: 'var(--accent, #ff6b1a)', color: 'var(--on-accent, #fff)', borderColor: 'transparent' }} onClick={() => window.location.reload()}>
          إعادة تحميل
        </button>
        <button type="button" style={btn} onClick={() => this.copy()}>
          {this.state.copied ? 'اتنسخت ✓' : 'نسخ تفاصيل الخطأ'}
        </button>
      </div>
    )
  }
}
