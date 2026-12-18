// Cabeçalho + navegação por perfil (identidade InSaúde): abas no topo no computador, BarraCelular embaixo no celular.
// Mantém a solicitação aberta para edição (`aberta`), sincronizada com o tempo real.
// No celular (useCelular), UPA e gestão abrem no Acompanhamento: a aba "Nova solicitação" vira o
// botão "+" no centro da barra, e salvar uma nova solicitação volta à lista com o aviso
// "<id> salva.". A barra some com uma solicitação aberta, para não cobrir os campos. No computador as abas são as de ABAS_POR_PERFIL, como sempre.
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
import { useCelular } from './useCelular.js'
import BotaoTema from './BotaoTema.jsx'
import Notificacoes from './Notificacoes.jsx'
import MenuConta from './MenuConta.jsx'
import BarraCelular from './BarraCelular.jsx'

export const ABAS_POR_PERFIL = {
  upa: ['Nova solicitação', 'Acompanhamento', 'Indicadores'],
  prestador: ['Acompanhamento'],
  gestao: ['Nova solicitação', 'Acompanhamento', 'Indicadores', 'Atrasos', 'Administração'],
}
const ROTULO = { upa: 'Profissional da UPA', prestador: 'Prestador de remoção', gestao: 'Gestão' }
const NOVA = 'Nova solicitação'

export default function Layout({ perfil }) {
  const { sair, nomeConta } = useAuth()
  const celular = useCelular()
  const criaNova = ABAS_POR_PERFIL[perfil].includes(NOVA)
  const comBotao = celular && criaNova // celular: "Nova solicitação" vira o botão "+"
  const abas = comBotao ? ABAS_POR_PERFIL[perfil].filter((a) => a !== NOVA) : ABAS_POR_PERFIL[perfil]
  // `escolhida` pode ser "Nova solicitação" nas duas larguras: no computador é a aba; no celular é o
  // formulário aberto pelo "+". Assim, girar o aparelho com o formulário aberto não perde o que foi
  // digitado (o Formulario fica na mesma posição da árvore, com a mesma key, nos dois modos).
  const [escolhida, setAtiva] = useState(abas[0])
  const novaAberta = criaNova && escolhida === NOVA
  // Aba destacada: no celular a "Nova solicitação" não é aba -> a primeira (Acompanhamento).
  const ativa = abas.includes(escolhida) ? escolhida : abas[0]
  const [salvo, setSalvo] = useState(null) // "<id> salva." depois de salvar pelo "+"
  useEffect(() => {
    if (!salvo) return undefined
    const id = setTimeout(() => setSalvo(null), 4000)
    return () => clearTimeout(id)
  }, [salvo])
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
  const novaPeloBotao = (linha) => {
    setAtiva('Acompanhamento')
    setSalvo(`${linha?.id ?? 'Solicitação'} salva.`)
  }
  const escolher = (a) => { setAtiva(a); setAberta(null) }
  const temAbas = abas.length > 1 || comBotao // prestador só tem o Acompanhamento: sem navegação
  const comBarra = celular && temAbas && !aberta && !novaAberta
  const abrirNova = () => { setAberta(null); setSalvo(null); setAtiva(NOVA) }
  return (
    <>
      <header className="topo">
        <div className="wrap topo-linha">
          <div className="marca">
            <span className="marca-sinal" aria-hidden="true" />
            <div><h1>Controle de remoções</h1><p>UPA Zona Noroeste</p></div>
          </div>
          <div className="perfil">
            <Notificacoes perfil={perfil} lista={lista} onAbrir={(linha) => { setSalvo(null); setAberta(linha) }} />
            <MenuConta rotulo={nomeConta ? `${nomeConta} · ${ROTULO[perfil]}` : ROTULO[perfil]} alerta={ehPrestador && !ativo}>
              <div className="menu-grupo"><span className="menu-rotulo">Notificações</span><AtivarAlertas perfil={perfil} onAtivado={() => setAtivo(true)} /></div>
              <BotaoTema />
              <button className="sair" onClick={sair}>Sair</button>
            </MenuConta>
          </div>
        </div>
        {!celular && temAbas && (
          <nav className="abas" aria-label="Seções">
            <div className="wrap abas-trilha" role="tablist">
              {abas.map((a) => (
                <button key={a} role="tab" aria-selected={a === ativa}
                  ref={a === ativa ? (el) => el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }) : undefined}
                  onClick={() => escolher(a)}>{a}</button>
              ))}
            </div>
          </nav>
        )}
      </header>
      <main className={comBarra ? 'wrap com-barra' : 'wrap'}>
        {/* Região de aviso sempre presente no celular: leitores de tela anunciam a MUDANÇA do texto. */}
        {comBotao && <p role="status" className="salvo">{salvo}</p>}
        {aberta ? (
          <>
            <button className="voltar" onClick={() => setAberta(null)}>← Voltar à lista</button>
            <Formulario key={aberta.id} solicitacao={aberta} {...props} />
          </>
        ) : novaAberta ? (
          <>
            {comBotao && <button className="voltar" onClick={() => setAtiva('Acompanhamento')}>← Voltar à lista</button>}
            <Formulario key="nova" solicitacao={null} {...props} onSalvo={comBotao ? novaPeloBotao : setAberta} />
          </>
        ) : ativa === 'Acompanhamento' ? <Painel perfil={perfil} lista={lista} config={config} onAbrir={setAberta} /> : ativa === 'Indicadores' && config ? <Indicadores lista={lista} config={config} destinos={destinos} /> : ativa === 'Atrasos' && config ? <Atrasos lista={lista} config={config} destinos={destinos} /> : ativa === 'Administração' ? <Administracao destinos={destinos} recarregar={recarregar} /> : <p>{ativa}</p>}
      </main>
      {comBarra && <BarraCelular abas={abas} ativa={ativa} onEscolher={escolher} onNova={comBotao ? abrirNova : undefined} />}
    </>
  )
}
