// Tela de Administração (gestão): competências, config, destinos e exportação CSV.
import { useCallback, useEffect, useState } from 'react'
import * as api from '../data/api.js'
import { useNome } from '../data/useNome.js'
import { baixarCSV as baixar, paraCSV } from '../lib/csv.js'
import { mesAtual } from '../lib/tempo.js'
import {
  COLUNAS_SOLICITACOES, COLUNAS_HISTORICO, ROTULOS_HISTORICO, linhasSolicitacoes, linhasHistorico,
} from '../lib/exportacao.js'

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
    if (!/^\d{4}-\d{2}$/.test(mesExport)) { setErro('Escolha o mês a exportar.'); return }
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
      <div className="tools">
        <label>Seu nome <input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" /></label>
        <p className="msg" role="status">{msg}</p>
        {erro && <p className="erro" role="alert">{erro}</p>}
      </div>

      <fieldset>
        <legend>Competências</legend>
        {competencias.length === 0 && <p className="hint">Nenhuma competência registrada.</p>}
        {competencias.map((c) => (
          <div key={c.mes} className="item">
            <span className="item-nome">
              <strong>{c.mes}</strong>
              <span className={`st ${c.fechada ? 'ok' : 'and'}`}>
                {c.fechada ? `Fechada${c.fechada_por_nome ? ` por ${c.fechada_por_nome}` : ''}` : 'Aberta'}
              </span>
            </span>
            {c.fechada ? (
              <button onClick={() => { setReabrindo(c.mes); setFechando(null); setMotivo('') }} aria-label={`Reabrir ${c.mes}`}>Reabrir</button>
            ) : (
              <button onClick={() => { setFechando(c.mes); setReabrindo(null) }} aria-label={`Fechar competência ${c.mes}`}>Fechar competência</button>
            )}
            {fechando === c.mes && (
              <div className="confirma">
                <span>Depois de fechada, nenhuma solicitação deste mês poderá ser alterada.</span>
                <span className="hint">Só fecha sem solicitação "Nova" ou "Em andamento" no mês: registre antes o desfecho de todas.</span>
                <div className="acoes">
                  <button className="pri" onClick={() => fechar(c.mes)}>Confirmar fechamento</button>
                  <button onClick={() => setFechando(null)}>Cancelar</button>
                </div>
              </div>
            )}
            {reabrindo === c.mes && (
              <div className="confirma">
                <label>Motivo <input value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label>
                <div className="acoes">
                  <button className="pri" onClick={() => reabrir(c.mes)}>Confirmar reabertura</button>
                  <button onClick={() => setReabrindo(null)}>Cancelar</button>
                </div>
              </div>
            )}
          </div>
        ))}
      </fieldset>

      <fieldset>
        <legend>Configuração</legend>
        <label className="check">
          <input type="checkbox" checked={!!config?.gestao_edita_prestador} onChange={(e) => alternarConfig(e.target.checked)} />
          Gestão preenche campos do prestador
        </label>
        <p className="hint">Quando ligado, a gestão pode preencher os campos do prestador (ficam marcados como preenchidos pela gestão).</p>
      </fieldset>

      <fieldset>
        <legend>Destinos</legend>
        {destinos.map((d) => (
          <div key={d.id} className="item">
            <span className="item-nome">
              {d.nome}
              {!d.ativo && <span className="st can">Inativo</span>}
            </span>
            <button onClick={() => alternarDestino(d)} aria-label={`${d.ativo ? 'Desativar' : 'Ativar'} ${d.nome}`}>{d.ativo ? 'Desativar' : 'Ativar'}</button>
          </div>
        ))}
        <form className="tools" onSubmit={(e) => { e.preventDefault(); adicionar() }}>
          <label>Novo destino <input value={novoDestino} onChange={(e) => setNovoDestino(e.target.value)} /></label>
          <button type="submit" className="pri" aria-label="Adicionar destino">Adicionar</button>
        </form>
      </fieldset>

      <fieldset>
        <legend>Exportar</legend>
        <div className="tools">
          <label>Mês <input type="month" value={mesExport} onChange={(e) => setMesExport(e.target.value)} /></label>
          <button onClick={() => exportar('sol')}>Solicitações (CSV)</button>
          <button onClick={() => exportar('hist')}>Histórico (CSV)</button>
        </div>
      </fieldset>
    </div>
  )
}
