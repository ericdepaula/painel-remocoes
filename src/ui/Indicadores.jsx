// Tela Indicadores: KPIs, tempos médios, franquia em trajetos e barras por competência (porte do protótipo).
// A competência escolhida é buscada inteira no banco (useSolicitacoesDoMes); a lista do painel só a atualiza ao vivo.
import Carregando from './Carregando.jsx'
import { useState } from 'react'
import { calcularIndicadores } from '../lib/indicadores.js'
import { useSolicitacoesDoMes } from '../data/useSolicitacoesDoMes.js'
import { useFranquiaDoMes } from '../data/useFranquiaDoMes.js'
import { formatarMinutos, mesAtual } from '../lib/tempo.js'

function Barras({ dados, vermelho, total }) {
  const e = Object.entries(dados).sort((a, b) => b[1] - a[1])
  const max = total ?? Math.max(1, ...e.map((x) => x[1]))
  if (!e.length) return <p className="hint">Nenhum caso na competência.</p>
  return e.map(([k, v]) => (
    <div className="brow" key={k}><span>{k}</span><i className={vermelho ? 'r' : ''} style={{ width: `${(v / max) * 100}%` }} /><b>{v}</b></div>
  ))
}

export default function Indicadores({ lista, config, destinos }) {
  const [mes, setMes] = useState(() => mesAtual())
  const { sols, carregando, erro } = useSolicitacoesDoMes(mes, lista, destinos)
  const fr = useFranquiaDoMes(mes, lista)
  const ind = calcularIndicadores(sols, { ...config, franquia: fr.limite ?? config.franquia }, Date.now(), { mes, chegadas: fr.chegadas })
  const n = ind.total
  const pc = (x) => (n ? `${Math.round((x / n) * 100)}%` : '—')
  const kpis = [
    [n, 'solicitações no mês'],
    [ind.concluidas, `concluídas (${pc(ind.concluidas)})`],
    [ind.negadas, `negados com retorno à origem (${pc(ind.negadas)})`, true],
    [ind.canceladas, `canceladas (${pc(ind.canceladas)})`],
    [ind.andamento + ind.retornando, 'em andamento (inclui retornando à unidade)'],
    [ind.atrasos, 'atrasos acima do limite', true],
  ]
  const mx = Math.max(1, ...ind.tempos.map((t) => t.minutos || 0))
  const { executadas, limite, excedentes } = ind.franquia
  const uso = limite ? Math.round((executadas / limite) * 100) : null
  const desfechos = { 'Concluída': ind.concluidas, 'Negado – retorno': ind.negadas, Cancelada: ind.canceladas, 'Em andamento': ind.andamento, 'Retornando à unidade': ind.retornando, Nova: ind.novas }
  return (
    <section>
      <div className="tools"><label style={{ flex: '0 1 220px' }}>Competência
        <input type="month" value={mes} onChange={(e) => setMes(e.target.value)} />
      </label>
      {carregando && <Carregando texto="Carregando a competência…" />}
      {(erro || fr.erro) && <span className="hint" role="alert" style={{ color: 'var(--red)' }}>{erro || fr.erro}</span>}
      </div>
      <div className="kpis">
        {kpis.map(([v, t, a]) => <div key={t} className={`k${a && v ? ' alert' : ''}`}><b>{v}</b><span>{t}</span></div>)}
      </div>
      <div className="grid2">
        <div className="box"><h3>Tempos médios</h3>
          {ind.tempos.map((t) => (
            <div className="brow" key={t.rotulo}><span>{t.rotulo}</span><i style={{ width: `${t.minutos ? (t.minutos / mx) * 100 : 0}%` }} /><b>{formatarMinutos(t.minutos)}</b></div>
          ))}
        </div>
        <div className="box"><h3>Franquia contratual de remoções</h3>
          <div className="franq" role="meter" aria-label="Uso da franquia mensal" aria-valuemin={0} aria-valuemax={limite || 0} aria-valuenow={executadas} aria-valuetext={uso == null ? 'sem franquia definida' : `${uso}% da franquia usada`}>
            <i className={excedentes > 0 ? 'r' : ''} style={{ width: `${Math.min(100, uso ?? 0)}%` }} />
            <span><b>{uso == null ? '—' : `${uso}%`}</b></span>
          </div>
          <p>{executadas} de {limite} trajetos executados no mês{fr.limite != null && ' (franquia congelada no fechamento)'}{excedentes > 0 && <> · <b style={{ color: 'var(--red)' }}>{excedentes} excedentes</b></>}.</p>
          <p className="hint">Cada trajeto conta como uma remoção: ida e volta conta 2, transferência com "Retorno para Unidade" conta 2, e negado com retorno à origem também conta 2. Conta como executado o trajeto com chegada da ambulância registrada, no mês dessa chegada. Canceladas antes da chegada não entram na contagem.</p>
        </div>
        <div className="box"><h3>Negados com retorno à origem, por destino</h3><Barras dados={ind.negadosPorDestino} vermelho /></div>
        <div className="box"><h3>Desfecho das solicitações</h3>
          {Object.entries(desfechos).map(([t, v]) => (
            <div className="brow" key={t}><span>{t}</span><i className={t.startsWith('Neg') ? 'r' : ''} style={{ width: `${n ? (v / n) * 100 : 0}%` }} /><b>{v}</b></div>
          ))}
        </div>
        <div className="box"><h3>Cancelamentos por motivo</h3><Barras dados={ind.cancPorMotivo} vermelho /></div>
        <div className="box"><h3>Cancelamentos por responsável</h3><Barras dados={ind.cancPorResponsavel} vermelho /></div>
        <div className="box"><h3>Solicitações por tipo</h3><Barras dados={ind.porTipo} /></div>
      </div>
    </section>
  )
}
