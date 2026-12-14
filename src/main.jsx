import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import LiveApp from './LiveApp.jsx'
import { LIVE } from './live.js'
import './styles.css'

// With Supabase keys set (see README) the real app runs; without them, the demo with sample data.
createRoot(document.getElementById('root')).render(LIVE ? <LiveApp /> : <App />)

// On phones, wide tables stack into rows; label each cell with its column name.
new MutationObserver(() => {
  for (const c of document.querySelectorAll('.stack td:not([data-l])')) {
    let i = 0, p = c
    while ((p = p.previousElementSibling)) i += p.colSpan
    c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || ''
  }
}).observe(document.getElementById('root'), { childList: true, subtree: true })
