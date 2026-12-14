// Botão "Ativar alertas": o navegador só libera som após um gesto do usuário; guarda a escolha no localStorage.
// Após recarregar a aba o áudio volta suspenso: o botão reaparece e o 1º clique/tecla em qualquer lugar o retoma.
import { useEffect, useState } from 'react'
import { getAudioContext } from './useAlertaSonoro.js'

export const CHAVE_ALERTAS = 'remocoes-alertas'
export const alertasAtivos = () => localStorage.getItem(CHAVE_ALERTAS) === 'on'

export default function AtivarAlertas({ onAtivado }) {
  const [on, setOn] = useState(alertasAtivos)
  const [estado, setEstado] = useState(() => getAudioContext()?.state ?? 'sem-audio')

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
  }
  const mudo = estado === 'suspended'
  if (on && !mudo) return <span className="hint">Alertas ativados</span>
  return <button onClick={ativar}>{on ? 'Clique para ativar o som' : 'Ativar alertas'}</button>
}
