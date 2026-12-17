// Barra de navegação do celular: cápsula de vidro fixa embaixo, com ícone e nome de cada seção e, para quem
// cria solicitação, o "+" no centro. Só desenha: a seção ativa e o "+" são do Layout, que esconde a barra
// enquanto há uma solicitação aberta. Os nomes são mais curtos que os das abas do computador (cinco itens em 360 px).
const SECOES = {
  Acompanhamento: ['Início', <path key="i" d="M3 11.2 12 3.5l9 7.7M5.5 9.5V20h4.6v-5.6h3.8V20h4.6V9.5" />],
  Indicadores: ['Indicadores', <path key="i" d="M4 20.5h16M6.5 17v-5M12 17V5M17.5 17V9" />],
  Atrasos: ['Atrasos', <g key="i"><circle cx="12" cy="12" r="8.7" /><path d="M12 7v5.3l3.4 2" /></g>],
  Administração: ['Admin', <g key="i"><path d="M4 7h9M18 7h2M4 17h2M11 17h9" /><circle cx="15.5" cy="7" r="2.4" /><circle cx="8.5" cy="17" r="2.4" /></g>],
}
// "Início" ativo usa a casa preenchida; os outros ícones são de linha e só ficam mais fortes (CSS).
const CASA_CHEIA = <path d="M12 3 2.8 11h2.4v9.2h4.9v-5.8h3.8v5.8h4.9V11h2.4z" fill="currentColor" />

export default function BarraCelular({ abas, ativa, onEscolher, onNova }) {
  const meio = Math.ceil(abas.length / 2)
  const secao = (a) => {
    const [nome, icone] = SECOES[a] ?? [a, null]
    return (
      <button key={a} type="button" aria-current={a === ativa ? 'page' : undefined} onClick={() => onEscolher(a)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">{a === ativa && a === 'Acompanhamento' ? CASA_CHEIA : icone}</svg>
        {nome}
      </button>
    )
  }
  return (
    <nav className={onNova ? 'barra com-mais' : 'barra'} aria-label="Seções">
      <div className="barra-lado">{abas.slice(0, meio).map(secao)}</div>
      {onNova && (
        <button type="button" className="mais" aria-label="Nova solicitação" onClick={onNova}>
          <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16" /></svg></span>
        </button>
      )}
      <div className="barra-lado">{abas.slice(meio).map(secao)}</div>
    </nav>
  )
}
