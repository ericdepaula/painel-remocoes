// Botão "Ativar alertas" (prestador) / "Ativar notificações" (UPA e gestão, só push, sem som).
// Depois de inscrito, qualquer perfil escolhe o modo do aparelho: todas as alterações ou só o essencial.
// Som do prestador: o navegador só libera som após um gesto do usuário; guarda a escolha no localStorage.
// Após recarregar a aba o áudio volta suspenso: o botão reaparece e o 1º toque/clique/tecla em qualquer lugar o retoma.
// No celular só touchend/click contam como gesto do usuário (pointerdown de toque não libera o som); no iOS o
// estado 'interrupted' (após uma ligação) é tratado como 'suspended'.
// O mesmo clique inscreve o aparelho no Web Push (spec 5.5); falha no push nunca impede o som.
// Ao abrir, com permissão já concedida, refaz a inscrição em silêncio (linha apagada, chave nova).
// Falha ao inscrever (rede, push service, banco) aparece na tela com como tentar de novo: o seletor some,
// porque permissão concedida não garante que o aparelho esteja inscrito.
import { useEffect, useState } from 'react'
import { audioParado, getAudioContext } from './useAlertaSonoro.js'
import { inscreverPush, iosForaDoApp, modoSalvo, situacaoPush } from '../data/push.js'

const AVISO_IPHONE = 'No iPhone, adicione este painel à tela de início para receber notificações.'
const AVISO_NEGADO = 'Notificações no celular bloqueadas — libere nas configurações do navegador.'
const AVISO_INDISPONIVEL = 'Este navegador não recebe notificações.'
const AVISO_ERRO = 'Não foi possível ativar as notificações. Verifique a internet e tente de novo.'
const avisarFalha = (e) => console.warn('Notificações push indisponíveis:', e?.message ?? e)

export const CHAVE_ALERTAS = 'remocoes-alertas'
export const alertasAtivos = () => localStorage.getItem(CHAVE_ALERTAS) === 'on'

export default function AtivarAlertas({ perfil, onAtivado }) {
  const prestador = perfil === 'prestador'
  const [on, setOn] = useState(alertasAtivos)
  const [estado, setEstado] = useState(() => (prestador ? getAudioContext()?.state : null) ?? 'sem-audio')
  const [iphone] = useState(iosForaDoApp)
  // Resultado do push mostrado ao usuário: 'negado', 'indisponivel' e 'erro' geram aviso.
  const [push, setPush] = useState(() => (situacaoPush() === 'negado' ? 'negado' : null))
  // Permissão concedida = aparelho inscrito (ou prestes a ser, pela resincronização): mostra o seletor de modo.
  const [inscrito, setInscrito] = useState(() => situacaoPush() === 'concedido')
  const [modo, setModo] = useState(() => modoSalvo(perfil))

  // Re-sincroniza a inscrição ao abrir (sem pedir nada): só se a permissão já foi concedida.
  useEffect(() => {
    let vivo = true
    if (situacaoPush() === 'concedido') {
      inscreverPush({ silencioso: true, modo: modoSalvo(perfil), perfil })
        .then((r) => { if (vivo && r === 'negado') { setPush(r); setInscrito(false) } },
          (e) => { avisarFalha(e); if (vivo) { setPush('erro'); setInscrito(false) } })
    }
    return () => { vivo = false }
  }, [perfil])

  // Som só do prestador: nos outros perfis não mexe no áudio.
  useEffect(() => {
    if (!prestador) return undefined
    const ctx = getAudioContext()
    if (!ctx) return undefined
    const sync = () => setEstado(ctx.state)
    const retomar = () => { if (audioParado(ctx.state)) Promise.resolve(ctx.resume()).then(sync, () => {}) }
    const gestos = ['pointerdown', 'touchend', 'click', 'keydown']
    ctx.addEventListener?.('statechange', sync)
    for (const g of gestos) document.addEventListener(g, retomar)
    sync()
    return () => {
      ctx.removeEventListener?.('statechange', sync)
      for (const g of gestos) document.removeEventListener(g, retomar)
    }
  }, [prestador])

  // Inscrição no push (depois do som, no prestador; sozinha na UPA e na gestão): chamada ainda dentro do clique
  // (exigência do Safari), sem await.
  const falhou = (e) => { avisarFalha(e); setPush('erro'); setInscrito(false) }
  const inscrever = () => {
    try {
      inscreverPush({ modo, perfil }).then((r) => {
        setPush(r === 'negado' || r === 'indisponivel' ? r : null)
        setInscrito(r === 'inscrito')
      }, falhou)
    } catch (e) {
      falhou(e)
    }
  }
  const ativar = () => {
    localStorage.setItem(CHAVE_ALERTAS, 'on')
    setOn(true)
    const ctx = prestador ? getAudioContext() : null
    if (ctx) Promise.resolve(ctx.resume()).then(() => setEstado(ctx.state), () => {})
    onAtivado?.()
    inscrever()
  }
  const mudarModo = (e) => {
    const novo = e.target.value
    const anterior = modo
    setModo(novo)
    // Só mantém o novo valor se o servidor o gravou; senão volta ao anterior (seletor = estado real).
    const reverter = () => setModo(anterior)
    inscreverPush({ silencioso: true, modo: novo, perfil }).then((r) => {
      if (r === 'inscrito') return
      reverter()
      if (r === 'negado' || r === 'indisponivel') { setPush(r); setInscrito(false) }
    }, (e) => { reverter(); avisarFalha(e) })
  }
  const mudo = audioParado(estado)
  const texto = iphone ? AVISO_IPHONE
    : push === 'negado' ? AVISO_NEGADO
    : push === 'indisponivel' ? AVISO_INDISPONIVEL
    : push === 'erro' ? AVISO_ERRO : null
  // Prestador já com som ativo não vê outro botão: ganha "Tentar de novo" junto do aviso de erro.
  const tentar = push === 'erro' && prestador && on && !audioParado(estado)
    && <button onClick={inscrever}>Tentar de novo</button>
  const aviso = texto && <><span className="hint" role="status">{texto}</span>{tentar}</>
  const seletor = inscrito && (
    <select aria-label="Notificações" value={modo} onChange={mudarModo}>
      <option value="todas">Todas as alterações</option>
      <option value="essencial">Só o essencial</option>
    </select>
  )
  if (!prestador) {
    return <>{inscrito ? seletor : <button onClick={inscrever}>Ativar notificações</button>}{aviso}</>
  }
  if (on && !mudo) return <><span className="hint">Alertas ativados</span>{seletor}{aviso}</>
  return <><button onClick={ativar}>{on ? 'Clique para ativar o som' : 'Ativar alertas'}</button>{seletor}{aviso}</>
}
