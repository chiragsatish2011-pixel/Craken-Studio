import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter/opsz.css'
import './lib/theme'
import './index.css'
import './shared.css'
import App from './App.tsx'
import './styles/shell.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// The boot screen in index.html leaves once React has painted its first frame.
declare global {
  interface Window {
    __ckBoot?: () => void
  }
}
// rAF waits for a real paint; the timeout covers tabs opened in the background, where rAF sleeps.
requestAnimationFrame(() => requestAnimationFrame(() => window.__ckBoot?.()))
setTimeout(() => window.__ckBoot?.(), 400)
