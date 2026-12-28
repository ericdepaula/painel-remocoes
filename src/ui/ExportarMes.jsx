// "Exportar" no menu da conta do prestador: solicitações do mês em CSV, o mesmo arquivo da gestão
// (só solicitações, sem histórico: decisão do dono, 12/2026). A leitura já é liberada a todo perfil (0002).
import { useState } from 'react'
import { buscarSolicitacoesDoMes } from '../data/api.js'
import { baixarCSV, paraCSV } from '../lib/csv.js'
import { mesAtual } from '../lib/tempo.js'
import { COLUNAS_SOLICITACOES, linhasSolicitacoes } from '../lib/exportacao.js'
import { popup } from './Popups.jsx'

export default function ExportarMes({ destinos }) {
  const [mes, setMes] = useState(mesAtual)
  const [agindo, setAgindo] = useState(false)
  async function exportar() {
    if (!/^\d{4}-\d{2}$/.test(mes)) { popup('Escolha o mês a exportar.', true); return }
    setAgindo(true)
    try {
      const l = await buscarSolicitacoesDoMes(mes)
      baixarCSV(`remocoes-${mes}.csv`, paraCSV(linhasSolicitacoes(l, destinos), COLUNAS_SOLICITACOES))
      popup('Arquivo gerado.')
    } catch (e) { popup(e.message, true) } finally { setAgindo(false) }
  }
  return (
    <div className="menu-grupo">
      <span className="menu-rotulo">Exportar</span>
      <label className="hint">Mês <input type="month" value={mes} onChange={(e) => setMes(e.target.value)} /></label>
      <button type="button" onClick={exportar} disabled={agindo}>{agindo ? 'Aguarde…' : 'Solicitações (CSV)'}</button>
    </div>
  )
}
