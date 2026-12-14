// Botão "Ativar alertas": o navegador só permite som após um gesto do usuário; guarda a escolha no localStorage.
export const CHAVE_ALERTAS = 'remocoes-alertas'
export const alertasAtivos = () => localStorage.getItem(CHAVE_ALERTAS) === 'on'

export default function AtivarAlertas({ onAtivado }) {
  const ativar = () => {
    localStorage.setItem(CHAVE_ALERTAS, 'on')
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext
    try { if (AC) new AC().resume() } catch { /* sem áudio: segue só com o título */ }
    onAtivado?.()
  }
  if (alertasAtivos()) return <span className="hint">Alertas ativados</span>
  return <button onClick={ativar}>Ativar alertas</button>
}
