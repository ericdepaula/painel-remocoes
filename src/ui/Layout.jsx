// Cabeçalho + abas por perfil (visual do protótipo); corpo das abas é placeholder até as Tasks 8–11.
import { useState } from 'react'
import { useAuth } from '../data/auth.jsx'

export const ABAS_POR_PERFIL = {
  upa: ['Nova solicitação', 'Acompanhamento', 'Indicadores'],
  prestador: ['Acompanhamento', 'Indicadores'],
  gestao: ['Nova solicitação', 'Acompanhamento', 'Indicadores', 'Atrasos', 'Administração'],
}
const ROTULO = { upa: 'Profissional da UPA', prestador: 'Prestador de remoção', gestao: 'Gestão' }

export default function Layout({ perfil }) {
  const { sair } = useAuth()
  const abas = ABAS_POR_PERFIL[perfil]
  const [ativa, setAtiva] = useState(abas[0])
  return (
    <>
      <header><div className="wrap">
        <div><h1>Controle de remoções</h1><p>UPA Zona Noroeste</p></div>
        <div className="perfil">{ROTULO[perfil]} <button onClick={sair}>Sair</button></div>
        <nav role="tablist">
          {abas.map((a) => (
            <button key={a} role="tab" aria-selected={a === ativa} onClick={() => setAtiva(a)}>{a}</button>
          ))}
        </nav>
      </div></header>
      <main className="wrap"><p>{ativa}</p></main>
    </>
  )
}
