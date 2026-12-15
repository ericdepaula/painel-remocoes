// Ponto de entrada: monta o App React, carrega o CSS do protótipo e registra o service worker
// de notificações (public/sw.js, spec 5.5) quando o navegador tem suporte.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/exo-2'
import './styles.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// O SW só trata push/clique (sem cache), então registrar também em desenvolvimento é inofensivo.
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => { /* sem SW: só não há push */ })
}
