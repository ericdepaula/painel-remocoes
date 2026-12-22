// Formulário da solicitação de remoção (porte do <form id="f"> do protótipo), com campos liberados por perfil.
// Em solicitação existente envia só o que mudou; trava após 24 h do desfecho (spec 5.4 e 5.7).
import { useEffect, useRef, useState } from 'react'
import { atualizarSolicitacao, criarSolicitacao, reabrirSolicitacao } from '../data/api.js'
import { useNome } from '../data/useNome.js'
import { MOTIVOS_CANCELAMENTO, RECURSOS, ROTULOS, SITUACOES, TIPOS, TIPOS_VAGA, aceitaRetorno, camposEditaveis, ehExame, ehIdaVolta } from '../lib/campos.js'
import { paraInputLocal } from '../lib/tempo.js'
import { idadePorNascimento } from '../lib/idade.js'
import { diferenca, formParaLinha, linhaParaForm } from '../lib/form.js'
import { Campo, Falta, Seg } from './form/Campo.jsx'
import Historico from './Historico.jsx'
import { popup } from './Popups.jsx'

const VAZIO = { recurso: RECURSOS[0], tipo: TIPOS[0], desf: SITUACOES[0] }
const DIA = 24 * 3600e3
const OUTRO = '__outro'

export default function Formulario({ perfil, config, destinos = [], solicitacao, onSalvo }) {
  const [nomeSalvo, setNomeSalvo, nomeFixo] = useNome()
  const [digitado, setNome] = useState(nomeSalvo)
  const nome = nomeFixo ? nomeSalvo : digitado
  const inicial = solicitacao ? linhaParaForm(solicitacao) : VAZIO
  const [f, setF] = useState(inicial)
  const [outro, setOutro] = useState(!!solicitacao && !solicitacao.destino_id && !!solicitacao.destino_outro)
  const [reabrindo, setReabrindo] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [gravacoes, setGravacoes] = useState(0) // conta salvamentos/reaberturas para atualizar o histórico
  const [enviando, setEnviando] = useState(false) // trava os botões: clique duplo criaria duas remoções
  const [tentou, setTentou] = useState(false) // os campos que faltam só ficam vermelhos depois de tentar salvar
  const form = useRef(null)
  const montado = useRef(false)
  useEffect(() => { montado.current = true; return () => { montado.current = false } }, [])
  const base = useRef(inicial) // valores como o servidor os tinha quando o usuário começou (ou foram salvos)
  const fRef = useRef(f)
  fRef.current = f

  // Atualização em tempo real: campos que o usuário não mexeu acompanham o servidor (spec 5.4).
  useEffect(() => {
    if (!solicitacao) return
    const novo = linhaParaForm(solicitacao)
    const cur = fRef.current
    const r = { ...cur }
    for (const k of Object.keys(novo)) if ((cur[k] ?? '') === (base.current[k] ?? '')) r[k] = novo[k]
    base.current = { ...base.current, ...novo }
    setF(r)
  }, [solicitacao])

  const ed = camposEditaveis(perfil, config || {})
  const travada = !!solicitacao?.finalizado_em && Date.now() - Date.parse(solicitacao.finalizado_em) > DIA
  const set = (k, v) => setF((c) => ({ ...c, [k]: v }))
  const avisoErro = (texto) => popup(texto, true)

  if (perfil === 'prestador' && !solicitacao) {
    return <div id="aviso">No perfil do prestador não é possível abrir solicitações. Selecione uma remoção na aba Acompanhamento para registrar os horários de responsabilidade da prestadora e, quando for o caso, o desfecho ou o cancelamento.</div>
  }

  const cancelado = f.desf === 'Cancelada'
  // Obrigatórios vazios, na ordem da tela: { campo: mensagem }.
  const faltam = {}
  if (!solicitacao && ed.has('nome') && !f.nome?.trim()) faltam.nome = 'Informe o nome do paciente'
  if (f.peso && !(/^\d{1,3}([.,]\d)?$/.test(f.peso) && +f.peso.replace(',', '.') > 0 && +f.peso.replace(',', '.') <= 400)) faltam.peso = 'Peso em kg, de 0,1 a 400 (ex.: 72,5)'
  if (!solicitacao && ed.has('tipo_vaga') && !f.tipo_vaga) faltam.tipo_vaga = 'Informe o tipo de vaga'
  if (!solicitacao && ed.has('exame') && ehExame(f.tipo) && !f.exame?.trim()) faltam.exame = 'Informe qual exame'
  if (cancelado && (!solicitacao || base.current.desf !== 'Cancelada')) {
    if (!f.canc_por) faltam.canc_por = 'Informe quem cancelou'
    if (!f.mot_canc) faltam.mot_canc = 'Informe o motivo do cancelamento'
  }
  if (!nome.trim()) faltam.seu_nome = 'Informe seu nome'
  if (reabrindo && !motivo.trim()) faltam.motivo = 'Informe o motivo da reabertura'
  const faltando = tentou ? faltam : {}
  const ctx = { f, set, ed, gestao: solicitacao?.campos_gestao ?? [], travada, faltando }
  // Se falta algo: pinta os campos, avisa e leva ao primeiro deles.
  function incompleto() {
    const [primeiro] = Object.keys(faltam)
    setTentou(!!primeiro)
    if (!primeiro) return false
    avisoErro('Preencha os campos em vermelho.')
    const campo = form.current.querySelector(`[name="${primeiro}"]`)
    campo?.scrollIntoView?.({ block: 'center' }) // centro: o cabeçalho fixo não cobre o campo
    campo?.focus({ preventScroll: true })
    return true
  }
  const mudarCancel = (v) => setF((c) => ({
    ...c, desf: v === 'Sim' ? 'Cancelada' : c.desf === 'Cancelada' ? SITUACOES[0] : c.desf,
  }))
  // "Retorno para Unidade" não é coluna: é o horário do novo chamado (h_cham2), que também avisa o prestador.
  const retorno = f.h_cham2 || f.h_busca || f.h_ret ? 'Sim' : 'Não'
  const mudarRetorno = (v) => set('h_cham2', v === 'Sim' ? f.h_cham2 || paraInputLocal(new Date().toISOString()) : '')
  const ativos = destinos.filter((d) => d.ativo !== false || String(d.id) === f.destino_id)
  const mudarDestino = (v) => {
    setOutro(v === OUTRO)
    setF((c) => ({ ...c, destino_id: v === OUTRO ? '' : v, destino_outro: v === OUTRO ? c.destino_outro : '' }))
  }
  const destOff = !ed.has('destino_id') || travada

  async function salvar(e) {
    e.preventDefault()
    if (enviando || incompleto()) return
    const quem = nome.trim()
    setEnviando(true)
    try {
      let linha
      if (solicitacao) {
        const diff = diferenca(base.current, f, ed)
        if (!Object.keys(diff).length) return popup('Nada para salvar')
        linha = await atualizarSolicitacao(solicitacao.id, formParaLinha(diff), quem)
        base.current = { ...base.current, ...diff }
      } else {
        const preenchidos = Object.fromEntries(Object.entries(f).filter(([k, v]) => ed.has(k) && v !== ''))
        linha = await criarSolicitacao(formParaLinha(preenchidos), quem)
      }
      setNomeSalvo(quem)
      setGravacoes((n) => n + 1)
      popup(`${linha?.id ?? solicitacao.id} salva.`)
      if (montado.current) onSalvo?.(linha) // já saiu desta ficha: não fecha a que abriu depois
    } catch (err) {
      avisoErro(err.message)
    } finally {
      setEnviando(false)
    }
  }

  async function reabrir() {
    if (enviando || incompleto()) return
    setEnviando(true)
    try {
      await reabrirSolicitacao(solicitacao.id, motivo.trim(), nome.trim())
      setReabrindo(false); setMotivo('')
      setGravacoes((n) => n + 1)
      popup('Solicitação reaberta.')
    } catch (err) {
      avisoErro(err.message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      <form id="f" ref={form} noValidate onSubmit={salvar}>
        <div className="bar"><div><div className="hint">Nº da solicitação</div><div className="id" id="fid">{solicitacao?.id ?? 'gerado ao salvar'}</div></div>
          <div className="hint" id="modo">{solicitacao ? 'Atualizando solicitação' : 'Nova remoção'}</div></div>

        <fieldset><legend>Paciente e regulação <span className="tag">Preenchimento: UPA</span></legend>
          <Campo ctx={ctx} nome="sisreg" inputMode="numeric" />
          <Campo ctx={ctx} nome="nome" wide required />
          {/* Com data, a Idade é calculada e fica travada; sem a data (paciente sem documento), é digitada (0014).
              Idade no dia da remoção: em solicitação existente, conta até criado_em (correção tardia não envelhece). */}
          <Campo ctx={ctx} nome="data_nascimento" type="date" max={new Date().toLocaleDateString('sv')}
            onChange={(e) => { set('data_nascimento', e.target.value); set('idade', idadePorNascimento(e.target.value, solicitacao ? new Date(solicitacao.criado_em) : undefined)) }} />
          <Campo ctx={ctx} nome="idade" travado={!!f.data_nascimento} placeholder="ex.: 8 meses ou 67 anos" />
          <Campo ctx={ctx} nome="peso" inputMode="decimal" placeholder="ex.: 72,5" />
          <Campo ctx={ctx} nome="hd" wide />
          <Campo ctx={ctx} nome="recurso" opcoes={RECURSOS} />
          {/* Saindo de Exame, apaga exame e horário (0015). */}
          <Campo ctx={ctx} nome="tipo" opcoes={TIPOS}
            onChange={(e) => { const v = e.target.value; setF((c) => ({ ...c, tipo: v, ...(ehExame(v) ? {} : { exame: '', exame_em: '' }) })) }} />
          <Campo ctx={ctx} nome="tipo_vaga" opcoes={TIPOS_VAGA} vazio="Selecione" />
          {ehExame(f.tipo) && <>
            <Campo ctx={ctx} nome="exame" wide rotulo="Qual exame?" placeholder="Ex.: tomografia de crânio, ressonância de coluna" />
            <Campo ctx={ctx} nome="exame_em" tipo="data" />
          </>}
          <label className={`wide${destOff ? ' lock' : ''}`}>{f.tipo === 'Alta para casa' ? 'Destino (endereço do paciente)' : 'Destino'}
            <select name="destino_id" disabled={destOff} value={outro ? OUTRO : f.destino_id ?? ''} onChange={(e) => mudarDestino(e.target.value)}>
              <option value="">Selecione</option>
              {ativos.map((d) => <option key={d.id} value={String(d.id)}>{d.nome}</option>)}
              <option value={OUTRO}>Outro</option>
            </select></label>
          {outro && <Campo ctx={ctx} nome="destino_outro" wide />}
          <Campo ctx={ctx} nome="solic" wide placeholder="Nome e função" />
        </fieldset>

        <fieldset><legend>Condições para o transporte <span className="tag">Preenchimento: UPA</span></legend>
          <Seg ctx={ctx} nome="iot" />
          <Seg ctx={ctx} nome="dva" />
          {f.dva === 'Sim' && <Campo ctx={ctx} nome="dva_qual" placeholder="Ex.: noradrenalina" />}
          <Seg ctx={ctx} nome="acomp" />
          <Seg ctx={ctx} nome="pront" />
        </fieldset>

        <fieldset><legend>Vaga e chamado <span className="tag">Preenchimento: UPA</span></legend>
          <Campo ctx={ctx} nome="h_vaga" tipo="data" />
          <Campo ctx={ctx} nome="h_cham" tipo="data" />
        </fieldset>

        <fieldset><legend>Execução da remoção <span className="tag pre">Preenchimento: prestador</span></legend>
          <Campo ctx={ctx} nome="viat" placeholder="Ex.: prefixo ou placa" />
          <Campo ctx={ctx} nome="h_upa" tipo="data" />
          <Campo ctx={ctx} nome="h_sai" tipo="data" />
          <Campo ctx={ctx} nome="h_dest" tipo="data" />
          <Campo ctx={ctx} nome="h_lib" tipo="data" />
        </fieldset>

        {/* Na Transferência o retorno só se indica depois de registrada (não é ida e volta por natureza). */}
        {aceitaRetorno(f.tipo) && (ehIdaVolta(f.tipo) || solicitacao) && (
          <fieldset className="aval" id="aval"><legend>Retorno para Unidade <small>{ehIdaVolta(f.tipo) ? 'paciente aguardando no destino após a avaliação ou o exame' : 'paciente que precisa voltar do hospital para a UPA'}</small></legend>
            {solicitacao && <Seg ctx={ctx} nome="retorno" rotulo="Retorno para Unidade?" valor={retorno} onMudar={mudarRetorno} editavel={ed.has('h_cham2') && !travada} />}
            <Campo ctx={ctx} nome="h_lig" tipo="data" />
            <Campo ctx={ctx} nome="h_cham2" tipo="data" />
            <Campo ctx={ctx} nome="viat2" />
            <Campo ctx={ctx} nome="h_busca" tipo="data" />
            <Campo ctx={ctx} nome="h_sai2" tipo="data" />
            <Campo ctx={ctx} nome="h_ret" tipo="data" />
            <Campo ctx={ctx} nome="h_lib2" tipo="data" />
            {/* Regra do banco (validar_solicitacao, 0006): Concluída sem retorno só com obs; Negado sempre exige h_ret. */}
            {ehIdaVolta(f.tipo)
              ? <p className="hint wide">Para finalizar, registre o paciente de volta à unidade. Se o paciente ficou no destino (ex.: internado), escolha "Concluída" sem o retorno e explique em "Observações sobre o desfecho". "Negado – retorno à origem" sempre exige o retorno.</p>
              : <p className="hint wide">Marque "Sim" só se o paciente precisar voltar para a UPA: o prestador é avisado e a volta conta como mais uma remoção.</p>}
          </fieldset>
        )}

        <fieldset><legend>Desfecho <span className="tag">Preenchimento: UPA e prestador</span></legend>
          <Campo ctx={ctx} nome="desf" opcoes={SITUACOES} />
          <Seg ctx={ctx} nome="cancel" rotulo="Atendimento cancelado?" valor={cancelado ? 'Sim' : 'Não'} onMudar={mudarCancel} editavel={ed.has('desf') && !travada} />
          {cancelado && (
            <>
              <Seg ctx={ctx} nome="canc_por" opcoes={['UPA', 'Prestador']} />
              <Campo ctx={ctx} nome="h_canc" tipo="data" />
              <Campo ctx={ctx} nome="mot_canc" opcoes={MOTIVOS_CANCELAMENTO} vazio="Selecione" />
              <Campo ctx={ctx} nome="mot_det" />
            </>
          )}
          <Campo ctx={ctx} nome="obs" tipo="textarea" wide rotulo={ROTULOS.obs} placeholder="Ex.: equipe cirúrgica avaliou e negou a internação; motivo informado pelo destino" />
        </fieldset>

        <fieldset><legend>Observações do prestador <span className="tag pre">Preenchimento: prestador</span></legend>
          <Campo ctx={ctx} nome="obs_pre" tipo="textarea" wide placeholder="Ex.: espera na regulação do destino, intercorrência clínica, troca de viatura" />
        </fieldset>

        <div className="bar">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end', marginLeft: 'auto' }}>
            {nomeFixo
              ? <p className="conta-nome">Conectado como <strong>{nome}</strong></p>
              : <label className={faltando.seu_nome ? 'falta' : ''}>Seu nome<input name="seu_nome" aria-invalid={faltando.seu_nome ? true : undefined} value={nome} onChange={(e) => setNome(e.target.value)} required /><Falta texto={faltando.seu_nome} /></label>}
            {travada ? (
              perfil === 'gestao'
                ? <button type="button" onClick={() => setReabrindo(true)}>Reabrir</button>
                : <span className="hint">Encerrada — somente a gestão pode reabrir</span>
            ) : <button className="pri" type="submit" disabled={enviando}>{enviando ? 'Salvando…' : 'Salvar solicitação'}</button>}
          </div>
        </div>
        {travada && perfil === 'gestao' && reabrindo && (
          <div className="bar">
            <label className={`wide${faltando.motivo ? ' falta' : ''}`}>Motivo da reabertura<input name="motivo" aria-invalid={faltando.motivo ? true : undefined} value={motivo} onChange={(e) => setMotivo(e.target.value)} /><Falta texto={faltando.motivo} /></label>
            <button type="button" className="pri" onClick={reabrir} disabled={enviando}>{enviando ? 'Reabrindo…' : 'Confirmar reabertura'}</button>
          </div>
        )}
      </form>
      {solicitacao && <Historico solicitacaoId={solicitacao.id} versao={`${gravacoes}|${JSON.stringify(solicitacao)}`} />}
    </>
  )
}
