// Tela Atrasos (só gestão): solicitações acima do limite do seu tipo de vaga, "em aberto" destacado e exportação CSV.
// A competência escolhida é buscada inteira no banco (useSolicitacoesDoMes); a lista do painel só a atualiza ao vivo.
import Carregando from './Carregando.jsx'
import { useState } from 'react'
import { atrasos } from '../lib/trajetos.js'
import { baixarCSV, paraCSV } from '../lib/csv.js'
import { formatarCompleto, formatarMinutos, mesAtual } from '../lib/tempo.js'
import { useSolicitacoesDoMes } from '../data/useSolicitacoesDoMes.js'

const COLUNAS = ['id', 'nome', 'vaga', 'limite', 'chamado', 'chegada', 'tempo', 'aberto']
const CABECALHOS = { id: 'Nº', nome: 'Paciente', vaga: 'Tipo de vaga', limite: 'Limite', chamado: 'Chamado', chegada: 'Chegada', tempo: 'Tempo', aberto: 'Em aberto' }

// Linhas já formatadas para exportação (Brasília, "2h10", Sim/Não).
export function linhasAtrasosCSV(linhas) {
  return linhas.map((l) => ({
    id: l.id, nome: l.nome, vaga: l.vaga, limite: formatarMinutos(l.limite), chamado: formatarCompleto(l.chamado), chegada: formatarCompleto(l.chegada),
    tempo: formatarMinutos(l.minutos), aberto: l.emAberto ? 'Sim' : 'Não',
  }))
}
export const csvAtrasos = (linhas) => paraCSV(linhasAtrasosCSV(linhas), COLUNAS, CABECALHOS)

export default function Atrasos({ lista, config, destinos }) {
  const [mes, setMes] = useState(() => mesAtual())
  const { sols, carregando, erro } = useSolicitacoesDoMes(mes, lista, destinos)
  const porId = new Map(sols.map((s) => [s.id, s]))
  const linhas = atrasos(sols, Date.now(), config).map((a) => {
    const s = porId.get(a.id)
    return { ...a, nome: s.nome, chamado: s.h_cham, chegada: s.h_upa }
  })
  function exportar() {
    baixarCSV(`remocoes-atrasos-${mes}.csv`, csvAtrasos(linhas))
  }
  return (
    <section>
      <div className="tools">
        <label style={{ flex: '0 1 220px' }}>Competência<input type="month" value={mes} onChange={(e) => setMes(e.target.value)} /></label>
        <button onClick={exportar} disabled={!linhas.length}>Exportar CSV</button>
        {carregando && <Carregando texto="Carregando a competência…" />}
        {erro && <span className="hint" role="alert" style={{ color: 'var(--red)' }}>{erro}</span>}
      </div>
      {linhas.length ? (
        <table className="stack">
          <thead><tr><th>Nº</th><th>Paciente</th><th>Tipo de vaga</th><th>Limite</th><th>Chamado</th><th>Chegada</th><th>Tempo</th></tr></thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.id}>
                <td data-l="Nº">{l.id}</td><td data-l="Paciente">{l.nome}</td><td data-l="Tipo de vaga">{l.vaga}</td><td data-l="Limite">{formatarMinutos(l.limite)}</td>
                <td data-l="Chamado">{formatarCompleto(l.chamado)}</td>
                <td data-l="Chegada">{l.emAberto ? <b style={{ color: 'var(--red)' }}>em aberto</b> : formatarCompleto(l.chegada)}</td>
                <td data-l="Tempo">{formatarMinutos(l.minutos)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="hint">Nenhum atraso na competência.</p>}
    </section>
  )
}
