import { HELP } from './helpTexts'
import './demo.css'
export default function HelpBox({ topic }) {
  const h = HELP[topic]
  if (!h) return null
  return <details className="help-box" open={(() => { try { return localStorage.getItem('demoHelpClosed:' + topic) !== '1' } catch { return true } })()} onToggle={(e) => { try { localStorage.setItem('demoHelpClosed:' + topic, e.currentTarget.open ? '0' : '1') } catch { /* ignore */ } }}>
    <summary>إيه ده؟ شرح شاشة «{h[0]}»</summary>
    <div>{h[1]}</div>
    <ul>{h[2].map((t, i) => <li key={i}>{t}</li>)}</ul>
  </details>
}
