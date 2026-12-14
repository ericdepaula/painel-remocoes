// Tela de Administração (gestão): competências, config, destinos e exportação CSV.
import { useCallback, useEffect, useState } from 'react'
import * as api from '../data/api.js'
import { useNome } from '../data/useNome.js'
import { paraCSV } from '../lib/csv.js'
import { mesAtual } from '../lib/tempo.js'
import {
  COLUNAS_SOLICITACOES, COLUNAS_HISTORICO, ROTULOS_HISTORICO, linhasSolicitacoes, linhasHistorico,
} from '../lib/exportacao.js'

function baixar(nomeArquivo, texto) {
  const url = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nomeArquivo
  a.click()
  URL.revokeObjectURL(url)
}

export default function Administracao({ config, destinos, recarregar }) {
  const [nome, setNome] = useNome()
  const [competencias, setCompetencias] = useState([])
  const [fechando, setFechando] = useState(null)
  const [reabrindo, setReabrindo] = useState(null)
  const [motivo, setMotivo] = useState('')
  const [novoDestino, setNovoDestino] = useState('')
  const [mesExport, setMesExport] = useState(mesAtual())
  const [msg, setMsg] = useState('')
  const [erro, setErro] = useState('')

  const carregarCompetencias = useCallback(async () => {
    try { setCompetencias(await api.listarCompetencias()) } catch (e) { setErro(e.message) }
  }, [])
  useEffect(() => { carregarCompetencias() }, [carregarCompetencias])

  // Executa uma ação de gestão: exige nome, mostra sucesso/erro.
  async function agir(fn, ok, { exigeNome = true } = {}) {
    setMsg(''); setErro('')
    if (exigeNome && !nome.trim()) { setErro('Informe "Seu nome" antes de continuar.'); return false }
    try { await fn(); setMsg(ok); return true } catch (e) { setErro(e.message); return false }
  }

  async function fechar(mes) {
    if (await agir(() => api.fecharCompetencia(mes, nome.trim()), `Competência ${mes} fechada.`)) {
      setFechando(null); carregarCompetencias(); recarregar?.()
    }
  }
  async function reabrir(mes) {
    if (!motivo.trim()) { setErro('Informe o motivo da reabertura.'); return }
    if (await agir(() => api.reabrirCompetencia(mes, motivo.trim(), nome.trim()), `Competência ${mes} reaberta.`)) {
      setReabrindo(null); setMotivo(''); carregarCompetencias(); recarregar?.()
    }
  }
  async function alternarConfig(valor) {
    if (await agir(() => api.atualizarConfig({ gestao_edita_prestador: valor }), 'Configuração salva.', { exigeNome: false })) recarregar?.()
  }
  async function adicionar() {
    const n = novoDestino.trim()
    if (!n) return
    if (await agir(() => api.adicionarDestino(n), `Destino "${n}" adicionado.`, { exigeNome: false })) { setNovoDestino(''); recarregar?.() }
  }
  async function alternarDestino(d) {
    if (await agir(() => api.alternarDestino(d.id, !d.ativo), 'Destino atualizado.', { exigeNome: false })) recarregar?.()
  }
  async function exportar(tipo) {
    if (!/^\d{4}-\d{2}$/.test(mesExport)) { setErro('Informe o mês no formato AAAA-MM.'); return }
    await agir(async () => {
      if (tipo === 'sol') {
        const l = await api.buscarSolicitacoesDoMes(mesExport)
        baixar(`remocoes-${mesExport}.csv`, paraCSV(linhasSolicitacoes(l, destinos), COLUNAS_SOLICITACOES))
      } else {
        const h = await api.listarHistoricoDoMes(mesExport)
        baixar(`historico-${mesExport}.csv`, paraCSV(linhasHistorico(h), COLUNAS_HISTORICO, ROTULOS_HISTORICO))
      }
    }, 'Arquivo gerado.', { exigeNome: false })
  }

  return (
    <div className="admin">
      <div className="box">
        <label>Seu nome <input value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <p className="msg" role="status">{msg}</p>
        {erro && <p className="hint" role="alert" style={{ color: 'var(--err, #b00020)' }}>{erro}</p>}
      </div>

      <fieldset>
        <legend>Competências</legend>
        {competencias.length === 0 && <p className="hint">Nenhuma competência registrada.</p>}
        {competencias.map((c) => (
          <div key={c.mes} className="box">
            <strong>{c.mes}</strong> — {c.fechada ? `Fechada${c.fechada_por_nome ? ` por ${c.fechada_por_nome}` : ''}` : 'Aberta'}{' '}
            {c.fechada ? (
              <button onClick={() => { setReabrindo(c.mes); setMotivo('') }} aria-label={`Reabrir ${c.mes}`}>Reabrir</button>
            ) : (
              <button onClick={() => setFechando(c.mes)} aria-label={`Fechar competência ${c.mes}`}>Fechar competência</button>
            )}
            {fechando === c.mes && (
              <p>
                <span className="hint">Depois de fechada, nenhuma solicitação deste mês poderá ser alterada.</span>{' '}
                <button className="pri" onClick={() => fechar(c.mes)}>Confirmar fechamento</button>{' '}
                <button onClick={() => setFechando(null)}>Cancelar</button>
              </p>
            )}
            {reabrindo === c.mes && (
              <p>
                <label>Motivo <input value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label>{' '}
                <button className="pri" onClick={() => reabrir(c.mes)}>Confirmar reabertura</button>{' '}
                <button onClick={() => setReabrindo(null)}>Cancelar</button>
              </p>
            )}
          </div>
        ))}
      </fieldset>

      <fieldset>
        <legend>Gestão preenche campos do prestador</legend>
        <label>
          <input type="checkbox" checked={!!config?.gestao_edita_prestador} onChange={(e) => alternarConfig(e.target.checked)} />{' '}
          Gestão preenche campos do prestador
        </label>
        <p className="hint">Quando ligado, a gestão pode preencher os campos do prestador (ficam marcados como preenchidos pela gestão).</p>
      </fieldset>

      <fieldset>
        <legend>Destinos</legend>
        {destinos.map((d) => (
          <div key={d.id}>
            {d.nome}{d.ativo ? '' : ' (inativo)'}{' '}
            <button onClick={() => alternarDestino(d)} aria-label={`${d.ativo ? 'Desativar' : 'Ativar'} ${d.nome}`}>{d.ativo ? 'Desativar' : 'Ativar'}</button>
          </div>
        ))}
        <div>
          <label>Novo destino <input value={novoDestino} onChange={(e) => setNovoDestino(e.target.value)} /></label>{' '}
          <button className="pri" onClick={adicionar} aria-label="Adicionar destino">Adicionar</button>
        </div>
      </fieldset>

      <fieldset>
        <legend>Exportar</legend>
        <label>Mês <input value={mesExport} onChange={(e) => setMesExport(e.target.value)} placeholder="AAAA-MM" /></label>
        <div>
          <button onClick={() => exportar('sol')}>Solicitações (CSV)</button>{' '}
          <button onClick={() => exportar('hist')}>Histórico (CSV)</button>
        </div>
      </fieldset>
    </div>
  )
}
