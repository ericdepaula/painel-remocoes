// Botão "Ativar alertas": o navegador só libera som após um gesto do usuário; guarda a escolha no localStorage.
// Após recarregar a aba o áudio volta suspenso: o botão reaparece e o 1º clique/tecla em qualquer lugar o retoma.
// O mesmo clique inscreve o aparelho no Web Push (spec 5.5); falha no push nunca impede o som.
// Ao abrir, com permissão já concedida, refaz a inscrição em silêncio (linha apagada, chave nova).
import { useEffect, useState } from 'react'
import { getAudioContext } from './useAlertaSonoro.js'
import { inscreverPush, iosForaDoApp, situacaoPush } from '../data/push.js'

const AVISO_IPHONE = 'No iPhone, adicione este painel à tela de início para receber notificações.'
const AVISO_NEGADO = 'Notificações no celular bloqueadas — libere nas configurações do navegador.'
const AVISO_INDISPONIVEL = 'Este navegador não recebe notificações.'
const avisarFalha = (e) => console.warn('Notificações push indisponíveis:', e?.message ?? e)

export const CHAVE_ALERTAS = 'remocoes-alertas'
export const alertasAtivos = () => localStorage.getItem(CHAVE_ALERTAS) === 'on'

export default function AtivarAlertas({ onAtivado }) {
  const [on, setOn] = useState(alertasAtivos)
  const [estado, setEstado] = useState(() => getAudioContext()?.state ?? 'sem-audio')
  const [iphone] = useState(iosForaDoApp)
  // Resultado do push mostrado ao usuário: só 'negado' e 'indisponivel' geram aviso.
  const [push, setPush] = useState(() => (situacaoPush() === 'negado' ? 'negado' : null))

  // Re-sincroniza a inscrição ao abrir (sem pedir nada): só se a permissão já foi concedida.
  useEffect(() => {
    let vivo = true
    if (situacaoPush() === 'concedido') {
      inscreverPush({ silencioso: true })
        .then((r) => { if (vivo && r === 'negado') setPush(r) }, avisarFalha)
    }
    return () => { vivo = false }
  }, [])

  useEffect(() => {
    const ctx = getAudioContext()
    if (!ctx) return undefined
    const sync = () => setEstado(ctx.state)
    const retomar = () => { if (ctx.state === 'suspended') Promise.resolve(ctx.resume()).then(sync, () => {}) }
    ctx.addEventListener?.('statechange', sync)
    document.addEventListener('pointerdown', retomar)
    document.addEventListener('keydown', retomar)
    sync()
    return () => {
      ctx.removeEventListener?.('statechange', sync)
      document.removeEventListener('pointerdown', retomar)
      document.removeEventListener('keydown', retomar)
    }
  }, [])

  const ativar = () => {
    localStorage.setItem(CHAVE_ALERTAS, 'on')
    setOn(true)
    const ctx = getAudioContext()
    if (ctx) Promise.resolve(ctx.resume()).then(() => setEstado(ctx.state), () => {})
    onAtivado?.()
    // Push depois do som: chamado ainda dentro do clique (exigência do Safari), sem await.
    try {
      inscreverPush().then((r) => setPush(r === 'negado' || r === 'indisponivel' ? r : null), avisarFalha)
    } catch (e) {
      avisarFalha(e)
    }
  }
  const mudo = estado === 'suspended'
  const texto = iphone ? AVISO_IPHONE
    : push === 'negado' ? AVISO_NEGADO
    : push === 'indisponivel' ? AVISO_INDISPONIVEL : null
  const aviso = texto && <span className="hint">{texto}</span>
  if (on && !mudo) return <><span className="hint">Alertas ativados</span>{aviso}</>
  return <><button onClick={ativar}>{on ? 'Clique para ativar o som' : 'Ativar alertas'}</button>{aviso}</>
}
