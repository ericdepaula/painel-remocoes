// Rodinha girando + texto, para toda espera de dados. "tela": ocupa a tela inteira (abertura do painel).
export default function Carregando({ texto = 'Carregando…', tela }) {
  const c = <span className="carregando" role="status"><span className="spin" aria-hidden="true" />{texto}</span>
  return tela ? <div className="carregando-tela">{c}</div> : c
}
