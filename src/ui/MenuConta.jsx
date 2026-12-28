// Menu do cabeçalho (botão ☰): perfil, ajustes de notificação, tema e Sair, para o cabeçalho mostrar só
// a marca, o sino e este botão. O conteúdo fica montado mesmo fechado (atributo hidden): o AtivarAlertas
// precisa continuar vivo para retomar o som no 1º gesto e re-sincronizar o push ao abrir o painel.
// `alerta` põe um ponto no botão (prestador com alertas desligados), para não esconder o que importa.
import { useEffect, useRef, useState } from 'react'
import { version } from '../../package.json'

export default function MenuConta({ rotulo, alerta, children }) {
  const [aberto, setAberto] = useState(false)
  const caixa = useRef(null)
  const botao = useRef(null)

  // Fecha com Esc (devolvendo o foco ao botão) ou toque fora, como o sino.
  useEffect(() => {
    if (!aberto) return undefined
    const fora = (e) => { if (!caixa.current?.contains(e.target)) setAberto(false) }
    const esc = (e) => { if (e.key === 'Escape') { setAberto(false); botao.current?.focus() } }
    document.addEventListener('pointerdown', fora)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', esc) }
  }, [aberto])

  const nome = alerta ? 'Menu, alertas desligados' : 'Menu'
  return (
    <div className="menu" ref={caixa}>
      <button type="button" ref={botao} className="menu-botao" aria-label={nome} title={nome}
        aria-expanded={aberto} aria-controls="menu-conta" onClick={() => setAberto((v) => !v)}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
        {alerta && <span className="menu-ponto" aria-hidden="true" />}
      </button>
      <section id="menu-conta" className="menu-painel" aria-label="Menu" hidden={!aberto}>
        <p className="menu-perfil">{rotulo}</p>
        {children}
        <p className="versao">Versão {version}</p>
      </section>
    </div>
  )
}
