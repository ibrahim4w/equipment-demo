
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { ThemeProvider } from './theme/ThemeContext'
import ErrorBoundary from './components/common/ErrorBoundary'
import './masaha.css'
import './unified.css'
import './look-smooth.css'
import './look-v4.css'
import './look-readability.css'
import './look-v9.css'


createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary label="التطبيق">
      <ThemeProvider>
        <App />
      </ThemeProvider>
    </ErrorBoundary>
  </StrictMode>,
)
