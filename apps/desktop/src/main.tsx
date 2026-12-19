// SPDX-License-Identifier: GPL-3.0-or-later
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/source-sans-3/400.css'
import '@fontsource/source-sans-3/600.css'
import '@fontsource/source-code-pro/400.css'
import './design/tokens.css'
import './design/base.css'
import './app/shell.css'
import { App } from './app/App'
import { useApp } from './state/store'
import { applyDensity } from './app/uiPrefs'

document.documentElement.lang = useApp.getState().lang === 'zh' ? 'zh-CN' : 'en'
applyDensity(useApp.getState().prefs)
// development only: screens in a known state from the URL (dev/scenes.ts)
if (import.meta.env.DEV) void import('./dev/scenes')

// no browser context menu or reload shortcuts: this is an app window
window.addEventListener('contextmenu', (e) => {
  const t = e.target as HTMLElement
  if (!t.closest('input, textarea, .selectable')) e.preventDefault()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
