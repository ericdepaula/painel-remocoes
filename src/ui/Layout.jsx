// Cabeçalho + abas por perfil (visual do protótipo); abas ainda sem tela (Task 11) são placeholder.
// Mantém a solicitação aberta para edição (`aberta`), sincronizada com o tempo real.
import { useEffect, useState } from 'react'
import { pendentesConfirmacao, estadoAlerta } from '../lib/alertas.js'
import { useAuth } from '../data/auth.jsx'
import { useSolicitacoes } from '../data/useSolicitacoes.js'
import Formulario from './Formulario.jsx'
import Painel from './Painel.jsx'
import Indicadores from './Indicadores.jsx'
import Atrasos from './Atrasos.jsx'
import Administracao from './Administracao.jsx'
import AtivarAlertas, { alertasAtivos } from './AtivarAlertas.jsx'
import { useAlertaSonoro } from './useAlertaSonoro.js'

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
  const { lista, config, destinos, recarregar } = useSolicitacoes()
  const [aberta, setAberta] = useState(null) // o Painel chama setAberta(linha) ao clicar numa linha
  const [ativo, setAtivo] = useState(alertasAtivos)
  const [agora, setAgora] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setAgora(Date.now()), 30000)
    return () => clearInterval(id)
  }, [])
  // Alertas valem em qualquer aba (até com formulário aberto), só para o prestador.
  const ehPrestador = perfil === 'prestador'
  const pendentes = ehPrestador && config ? pendentesConfirmacao(lista, agora, config) : 0
  const critico = ehPrestador && config ? lista.some((r) => estadoAlerta(r, agora, config) === 'critico') : false
  useAlertaSonoro({ ativo: ehPrestador && ativo, pendentes, critico })
  useEffect(() => {
    setAberta((a) => (a ? lista.find((r) => r.id === a.id) ?? a : a))
  }, [lista])
  const props = { perfil, config, destinos, onSalvo: setAberta }
  return (
    <>
      <header><div className="wrap">
        <div><h1>Controle de remoções</h1><p>UPA Zona Noroeste</p></div>
        <div className="perfil">{ROTULO[perfil]} {ehPrestador && <AtivarAlertas onAtivado={() => setAtivo(true)} />} <button onClick={sair}>Sair</button></div>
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
        ) : ativa === 'Nova solicitação' ? <Formulario key="nova" solicitacao={null} {...props} /> : ativa === 'Acompanhamento' ? <Painel perfil={perfil} lista={lista} config={config} onAbrir={setAberta} /> : ativa === 'Indicadores' && config ? <Indicadores lista={lista} config={config} destinos={destinos} /> : ativa === 'Atrasos' && config ? <Atrasos lista={lista} config={config} destinos={destinos} /> : ativa === 'Administração' && config ? <Administracao config={config} destinos={destinos} recarregar={recarregar} /> : <p>{ativa}</p>}
      </main>
    </>
  )
}
