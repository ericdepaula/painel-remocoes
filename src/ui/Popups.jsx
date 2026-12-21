// Avisos de resultado de ação ("REM-… salva.", erros) em popup no canto, abaixo do cabeçalho.
// popup(texto, erro) pode ser chamado de qualquer tela; o <Popups /> montado no Layout mostra.
// Sucesso some em 4 s, erro em 8 s; o × fecha antes.
import { useEffect, useState } from 'react'

let mostrar = null
let seq = 0
export function popup(texto, erro = false) { mostrar?.({ id: ++seq, texto, erro }) }

export default function Popups() {
  const [itens, setItens] = useState([])
  const fechar = (id) => setItens((l) => l.filter((p) => p.id !== id))
  useEffect(() => {
    mostrar = (p) => {
      setItens((l) => [...l.filter((x) => x.texto !== p.texto), p]) // mesmo texto repetido não empilha
      setTimeout(() => fechar(p.id), p.erro ? 8000 : 4000)
    }
    return () => { mostrar = null }
  }, [])
  // Região role=status sempre presente: leitores de tela anunciam o que entra nela.
  return (
    <div className="popups" role="status">
      {itens.map((p) => (
        <div key={p.id} className={p.erro ? 'popup erro' : 'popup'} role={p.erro ? 'alert' : undefined}>
          <span className="popup-ic" aria-hidden="true">{p.erro ? '!' : '✓'}</span>
          <span className="popup-tx">{p.texto}</span>
          <button type="button" className="popup-x" aria-label="Fechar aviso" onClick={() => fechar(p.id)}>×</button>
        </div>
      ))}
    </div>
  )
}
