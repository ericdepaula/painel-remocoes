// Sino de notificações no cabeçalho (estilo rede social): contador de não lidas, lista dos avisos dos
// últimos DIAS_AVISOS dias, tocar num aviso marca como lido e abre a remoção, "Marcar todas como lidas".
// Os avisos vêm do historico (src/lib/avisos.js) e são relidos sempre que a lista do painel muda pelo
// tempo real, então o sino acompanha o painel sem canal próprio.
import { useEffect, useRef, useState } from 'react'
import { buscarAvisos } from '../data/api.js'
import { DIAS_AVISOS, haQuanto, lerLidos, montarAvisos, salvarLidos } from '../lib/avisos.js'

export default function Notificacoes({ perfil, lista, onAbrir }) {
  const [historico, setHistorico] = useState([])
  const [lidos, setLidos] = useState(lerLidos)
  const [aberto, setAberto] = useState(false)
  const [erro, setErro] = useState(false)
  const caixa = useRef(null)

  // Relê ao abrir e a cada mudança da lista (tempo real), com uma pequena espera para juntar rajadas.
  useEffect(() => {
    let vivo = true
    const id = setTimeout(() => {
      buscarAvisos(perfil, new Date(Date.now() - DIAS_AVISOS * 864e5).toISOString())
        .then((h) => { if (vivo) { setHistorico(h ?? []); setErro(false) } }, () => { if (vivo) setErro(true) })
    }, 800)
    return () => { vivo = false; clearTimeout(id) }
  }, [perfil, lista])

  // Fecha com Esc ou toque fora.
  useEffect(() => {
    if (!aberto) return undefined
    const fora = (e) => { if (!caixa.current?.contains(e.target)) setAberto(false) }
    const esc = (e) => { if (e.key === 'Escape') setAberto(false) }
    document.addEventListener('pointerdown', fora)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', esc) }
  }, [aberto])

  const avisos = montarAvisos(historico, lista)
  const naoLidas = avisos.filter((a) => !lidos.has(a.chave)).length
  const marcar = (chaves) => {
    const novo = new Set([...lidos, ...chaves])
    salvarLidos(novo, avisos)
    setLidos(novo)
  }
  const abrir = (a) => {
    marcar([a.chave])
    setAberto(false)
    const linha = lista.find((r) => r.id === a.id)
    if (linha) onAbrir(linha)
  }
  const rotulo = naoLidas ? `Notificações, ${naoLidas} não lida${naoLidas > 1 ? 's' : ''}` : 'Notificações'

  return (
    <div className="sino" ref={caixa}>
      <button type="button" className="sino-botao" aria-label={rotulo} title={rotulo}
        aria-expanded={aberto} aria-haspopup="true" onClick={() => setAberto((v) => !v)}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {naoLidas > 0 && <span className="sino-conta" aria-hidden="true">{naoLidas > 99 ? '99+' : naoLidas}</span>}
      </button>
      {aberto && (
        <section className="sino-painel" aria-label="Notificações">
          <div className="sino-topo">
            <h2>Notificações</h2>
            {naoLidas > 0 && (
              <button type="button" className="sino-todas" onClick={() => marcar(avisos.map((a) => a.chave))}>
                Marcar todas como lidas
              </button>
            )}
          </div>
          {erro && <p className="sino-vazio">Não foi possível carregar as notificações.</p>}
          {!erro && !avisos.length && <p className="sino-vazio">Nenhuma notificação nos últimos {DIAS_AVISOS} dias.</p>}
          {avisos.length > 0 && (
            <ul className="sino-lista">
              {avisos.map((a) => {
                const nova = !lidos.has(a.chave)
                return (
                  <li key={a.chave}>
                    <button type="button" className={`sino-item${nova ? ' nova' : ''}${a.titulo.startsWith('CRÍTICA') ? ' critica' : ''}`}
                      onClick={() => abrir(a)}>
                      <strong>{a.titulo}</strong>
                      <span>{a.texto}</span>
                      <small>{haQuanto(a.em)}{nova ? ' · não lida' : ''}</small>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
