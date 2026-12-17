// Alterna tema claro/escuro. Sem escolha salva, segue o sistema (o CSS usa light-dark()).
// A escolha fica no localStorage e é aplicada antes da pintura pelo script em index.html.
import { useState } from 'react'

export const CHAVE_TEMA = 'remocoes-tema'

const temaAtual = () =>
  document.documentElement.dataset.theme ||
  (window.matchMedia?.('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light')

export default function BotaoTema() {
  const [tema, setTema] = useState(temaAtual)
  const proximo = tema === 'dark' ? 'light' : 'dark'
  const rotulo = proximo === 'dark' ? 'Usar tema escuro' : 'Usar tema claro'
  const trocar = () => {
    document.documentElement.dataset.theme = proximo
    try { localStorage.setItem(CHAVE_TEMA, proximo) } catch { /* modo privado: vale só nesta visita */ }
    setTema(proximo)
  }
  return (
    <button type="button" className="tema" onClick={trocar} aria-label={rotulo} title={rotulo}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        {proximo === 'dark'
          ? <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
          : <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>}
      </svg>
      <span className="tema-texto" aria-hidden="true">{proximo === 'dark' ? 'Tema escuro' : 'Tema claro'}</span>
    </button>
  )
}
