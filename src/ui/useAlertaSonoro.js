// Alerta sonoro (Web Audio, sem arquivos de som) e contador no título da aba para o prestador.
// O título conta pendências sempre; o som só com alertas ativados. Toca a cada 20 s enquanto houver pendências; o som crítico é mais grave-insistente que o comum.
import { useEffect } from 'react'

let ctx = null

// Áudio parado: 'suspended' (padrão) ou 'interrupted' (iOS, por exemplo depois de uma ligação).
export const audioParado = (estado) => estado === 'suspended' || estado === 'interrupted'

// AudioContext único, compartilhado com o botão "Ativar alertas"; null se o navegador não tiver Web Audio.
export function getAudioContext() {
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext
  if (!AC) return null
  try { ctx = ctx || new AC() } catch { return null }
  return ctx
}

// Toca uma sequência de bipes [freqHz, duraçãoS]; ignora silenciosamente se não houver AudioContext.
function bipes(sequencia) {
  try {
    const ctx = getAudioContext()
    if (!ctx) return
    if (audioParado(ctx.state)) Promise.resolve(ctx.resume()).catch(() => {})
    let t = ctx.currentTime
    for (const [freq, dur] of sequencia) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = freq
      gain.gain.value = 0.2
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + dur)
      t += dur + 0.12
    }
  } catch { /* som é auxiliar: nunca derruba a tela */ }
}

export const SOM_COMUM = [[660, 0.25]]
export const SOM_CRITICO = [[1100, 0.15], [1100, 0.15], [1100, 0.15]]

export function useAlertaSonoro({ ativo, pendentes, critico }) {
  useEffect(() => {
    document.title = pendentes ? `(${pendentes}) Remoções` : 'Remoções'
    return () => { document.title = 'Remoções' }
  }, [pendentes])

  useEffect(() => {
    if (!ativo || !pendentes) return undefined
    const tocar = () => bipes(critico ? SOM_CRITICO : SOM_COMUM)
    tocar()
    const id = setInterval(tocar, 20000)
    return () => clearInterval(id)
  }, [ativo, pendentes > 0, critico]) // eslint-disable-line react-hooks/exhaustive-deps
}
