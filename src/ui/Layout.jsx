// Cabeçalho + navegação por perfil (identidade InSaúde): abas no topo no computador, BarraCelular embaixo no celular.
// Mantém a solicitação aberta para edição (`aberta`), sincronizada com o tempo real.
// No celular (useCelular), UPA e gestão abrem no Acompanhamento: a aba "Nova solicitação" vira o
// botão "+" no centro da barra. Salvar (nova ou alteração, qualquer largura) volta ao Acompanhamento;
// o aviso "<id> salva." sai em popup (Popups.jsx). A barra some com uma solicitação aberta, para não cobrir os campos. No computador as abas são as de ABAS_POR_PERFIL, como sempre.
import Carregando from './Carregando.jsx'
import ExportarMes from './ExportarMes.jsx'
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
import Popups from './Popups.jsx'
import SemRede from './SemRede.jsx'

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
  const { lista, config, destinos, carregando, erro, recarregar } = useSolicitacoes()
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
  const voltarAoAcompanhamento = () => { setAberta(null); setAtiva('Acompanhamento') }
  const props = { perfil, config, destinos, onSalvo: voltarAoAcompanhamento }
  const escolher = (a) => { setAtiva(a); setAberta(null) }
  const temAbas = abas.length > 1 || comBotao // prestador só tem o Acompanhamento: sem navegação
  const comBarra = celular && temAbas && !aberta && !novaAberta
  const falhou = erro && !aberta && !novaAberta // com formulário aberto não cobre o que está sendo digitado
  const abrirNova = () => { setAberta(null); setAtiva(NOVA) }
  return (
    <>
      <header className="topo">
        <div className="wrap topo-linha">
          <div className="marca">
            <span className="marca-sinal" aria-hidden="true" />
            <div><h1>Controle de remoções</h1><p>UPA Zona Noroeste</p></div>
          </div>
          <div className="perfil">
            <Notificacoes perfil={perfil} lista={lista} onAbrir={setAberta} />
            <MenuConta rotulo={nomeConta ? `${nomeConta} · ${ROTULO[perfil]}` : ROTULO[perfil]} alerta={ehPrestador && !ativo}>
              <div className="menu-grupo"><span className="menu-rotulo">Notificações</span><AtivarAlertas perfil={perfil} onAtivado={() => setAtivo(true)} /></div>
              {ehPrestador && <ExportarMes destinos={destinos} />}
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
      <main className={comBarra ? 'wrap com-barra' : 'wrap'} inert={!!falhou && !lista.length}>
        {aberta ? (
          <>
            <button className="voltar" onClick={() => setAberta(null)}>← Voltar à lista</button>
            <Formulario key={aberta.id} solicitacao={aberta} {...props} />
          </>
        ) : novaAberta ? (
          <>
            {comBotao && <button className="voltar" onClick={() => setAtiva('Acompanhamento')}>← Voltar à lista</button>}
            <Formulario key="nova" solicitacao={null} {...props} />
          </>
        ) : ativa === 'Acompanhamento' ? <Painel perfil={perfil} lista={lista} config={config} carregando={carregando} onAbrir={setAberta} /> : ativa === 'Indicadores' && config ? <Indicadores lista={lista} config={config} destinos={destinos} /> : ativa === 'Atrasos' && config ? <Atrasos lista={lista} config={config} destinos={destinos} /> : ativa === 'Administração' ? <Administracao destinos={destinos} recarregar={recarregar} /> : <Carregando />}
      </main>
      {falhou && <SemRede erro={erro} vazio={!lista.length} onTentar={recarregar} />}
      <Popups />
      {comBarra && <BarraCelular abas={abas} ativa={ativa} onEscolher={escolher} onNova={comBotao ? abrirNova : undefined} />}
    </>
  )
}
