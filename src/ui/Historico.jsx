// Tabela do histórico de alterações de uma solicitação (Quando · Quem · Campo · De → Para).
import Carregando from './Carregando.jsx'
import { useEffect, useState } from 'react'
import { buscarHistorico } from '../data/api.js'
import { kgBR, ROTULOS } from '../lib/campos.js'
import { formatarCurto } from '../lib/tempo.js'
import { dataBR } from '../lib/idade.js'

const valor = (campo, v) => (v == null || v === '' ? '—' : campo.startsWith('h_') || campo === 'exame_em' ? formatarCurto(v) || v : campo === 'peso' ? kgBR(v) : dataBR(String(v)))

// vaga_zero acompanha tipo_vaga no banco (0012): no mesmo salvamento, mostra só o tipo de vaga.
const semRepetir = (linhas) => linhas.filter((h) => h.campo !== 'vaga_zero' || !linhas.some((x) => x.campo === 'tipo_vaga' && x.em === h.em))

export default function Historico({ solicitacaoId, versao }) {
  const [linhas, setLinhas] = useState(null)
  const [erro, setErro] = useState(null)
  useEffect(() => {
    let vivo = true
    buscarHistorico(solicitacaoId).then((r) => vivo && setLinhas(semRepetir(r)), (e) => vivo && setErro(e.message))
    return () => { vivo = false }
  }, [solicitacaoId, versao]) // versao muda a cada alteração da linha: refaz a busca
  if (erro) return <p className="msg" style={{ color: 'var(--red)' }}>{erro}</p>
  if (!linhas) return <Carregando texto="Carregando histórico…" />
  return (
    <section>
      <h3>Histórico de alterações</h3>
      {linhas.length === 0 ? <p className="hint">Nenhuma alteração registrada.</p> : (
        <table className="stack">
          <thead><tr><th>Quando</th><th>Quem</th><th>Campo</th><th>De → Para</th></tr></thead>
          <tbody>
            {linhas.map((h) => (
              <tr key={h.id}>
                <td data-l="Quando">{formatarCurto(h.em)}</td>
                <td data-l="Quem">{h.nome}{h.perfil ? ` (${h.perfil})` : ''}</td>
                <td data-l="Campo">{ROTULOS[h.campo] ?? h.campo}</td>
                <td data-l="De → Para">{valor(h.campo, h.valor_anterior)} → {valor(h.campo, h.valor_novo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
