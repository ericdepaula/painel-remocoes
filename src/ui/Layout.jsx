// Cabeçalho + abas por perfil (visual do protótipo); abas ainda sem tela (Tasks 9–11) são placeholder.
// Mantém a solicitação aberta para edição (`aberta`), sincronizada com o tempo real.
import { useEffect, useState } from 'react'
import { useAuth } from '../data/auth.jsx'
import { useSolicitacoes } from '../data/useSolicitacoes.js'
import Formulario from './Formulario.jsx'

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
  const { lista, config, destinos } = useSolicitacoes()
  const [aberta, setAberta] = useState(null) // Task 9: o Painel chamará setAberta(linha) ao clicar numa linha
  useEffect(() => {
    setAberta((a) => (a ? lista.find((r) => r.id === a.id) ?? a : a))
  }, [lista])
  const props = { perfil, config, destinos, onSalvo: setAberta }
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
      <main className="wrap">
        {aberta ? (
          <>
            <button onClick={() => setAberta(null)}>Voltar à lista</button>
            <Formulario key={aberta.id} solicitacao={aberta} {...props} />
          </>
        ) : ativa === 'Nova solicitação' ? <Formulario key="nova" solicitacao={null} {...props} /> : <p>{ativa}</p>}
      </main>
    </>
  )
}
