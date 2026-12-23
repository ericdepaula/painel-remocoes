// Painel de acompanhamento: lista filtrável, alertas de confirmação e botão "Recebido" do prestador.
// Estados de alerta são recalculados a cada 30 s (spec 5.9).
import Carregando from './Carregando.jsx'
import { useEffect, useState } from 'react'
import { estadoAlerta } from '../lib/alertas.js'
import { NOVA, RETORNANDO, SITUACOES_TELA, situacao } from '../lib/situacao.js'
import { formatarCurto } from '../lib/tempo.js'
import { confirmarRecebimento } from '../data/api.js'
import { useNome } from '../data/useNome.js'
import { popup } from './Popups.jsx'

const CLASSE_SIT = { [NOVA]: 'nova', 'Em andamento': 'and', [RETORNANDO]: 'ret', Cancelada: 'can' }
const classeSit = (d) => CLASSE_SIT[d] || (d?.startsWith('Concl') ? 'ok' : 'neg')
const curto = (d) => (d || '').split(' –')[0]

export default function Painel({ perfil, lista, config, carregando, onAbrir }) {
  const [nome, setNome] = useNome()
  const [enviando, setEnviando] = useState({}) // ids com confirmação em andamento
  const [pedirNome, setPedirNome] = useState(false)
  const [busca, setBusca] = useState('')
  const [sit, setSit] = useState('')
  const [agora, setAgora] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setAgora(Date.now()), 30000)
    return () => clearInterval(id)
  }, [])

  const q = busca.trim().toLowerCase()
  const linhas = lista.filter((r) =>
    (!sit || situacao(r) === sit) &&
    (!q || [r.id, r.nome, r.sisreg, r.hd, r.destino_nome, r.destino_outro].some((v) => String(v ?? '').toLowerCase().includes(q))))

  const recebido = async (e, r, perna) => {
    e.stopPropagation()
    if (!nome.trim()) { setPedirNome(true); return }
    if (enviando[r.id]) return
    setEnviando((m) => ({ ...m, [r.id]: true }))
    try {
      await confirmarRecebimento(r.id, perna, nome)
      setPedirNome(false)
    } catch (err) {
      popup(err?.message || 'Não foi possível confirmar o recebimento.', true)
    } finally {
      setEnviando((m) => ({ ...m, [r.id]: false }))
    }
  }

  return (
    <>
      <div className="tools">
        <input aria-label="Buscar" placeholder="Buscar por nº, paciente, SISREG, destino…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select aria-label="Filtrar por situação" value={sit} onChange={(e) => setSit(e.target.value)}>
          <option value="">Todas as situações</option>
          {SITUACOES_TELA.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      {pedirNome && (
        <div className="tools">
          <label>Seu nome <input aria-label="Seu nome" placeholder="Informe seu nome para confirmar o recebimento" value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        </div>
      )}
      <table className="stack">
        <thead><tr><th>Nº</th><th>Paciente</th><th>Recurso / tipo</th><th>Destino</th><th>Chamado</th><th>Viatura / chegada na UPA</th><th>Situação</th></tr></thead>
        <tbody>
          {linhas.map((r) => {
            const estado = estadoAlerta(r, agora, config)
            const perna = r.h_cham2 && !r.h_confirm2 ? 2 : 1
            const ref = perna === 2 ? r.h_cham2 : (r.h_cham || r.criado_em)
            const min = Math.max(0, Math.floor((agora - new Date(ref).getTime()) / 60000))
            const alerta = estado === 'critico' || estado === 'atrasado'
            return (
              <tr key={r.id} className={`row${alerta ? ` ${estado}` : ''}`} onClick={() => onAbrir(r)}>
                <td data-l="Nº"><b>{r.id}</b><br /><span className="hint">SISREG {r.sisreg}</span></td>
                <td data-l="Paciente">{r.nome}, {r.idade}<br /><span className="hint">{r.hd}</span></td>
                <td data-l="Recurso / tipo">
                  {curto(r.recurso)} · {r.tipo}
                  {r.exame && <><br /><span className="exame">{r.exame}{r.exame_em ? ` · ${formatarCurto(r.exame_em)}` : ''}</span></>}
                  {r.iot && <><br /><span className="pend">IOT</span></>}
                  {r.dva && <><br /><span className="pend">Droga vasoativa{r.dva_qual ? `: ${r.dva_qual}` : ''}</span></>}
                </td>
                <td data-l="Destino">{r.destino_nome || r.destino_outro}</td>
                <td data-l="Chamado">{formatarCurto(r.h_cham)}</td>
                <td data-l="Viatura / chegada na UPA">
                  {r.viat && <><b>{r.viat}</b><br /></>}
                  {r.h_upa ? formatarCurto(r.h_upa) : (r.desf === 'Em andamento' && <span className="pend">aguardando prestador</span>)}
                </td>
                <td data-l="Situação">
                  <span className={`st ${classeSit(situacao(r))}`}>{curto(situacao(r))}</span>
                  {r.desf === 'Cancelada' && r.canc_por && <><br /><span className="hint">por {r.canc_por}</span></>}
                  {r.pront === false && r.desf === 'Em andamento' && <><br /><span className="pend">prontuário não separado</span></>}
                  {estado !== 'ok' && <><br /><span className="pend">aguardando confirmação do prestador · {min} min</span></>}
                  {estado === 'atrasado' && <><br /><span className="pend"><b>Acione o prestador por telefone</b></span></>}
                  {perfil === 'prestador' && estado !== 'ok' && <><br /><button disabled={Boolean(enviando[r.id])} onClick={(e) => recebido(e, r, perna)}>Recebido</button></>}
                </td>
              </tr>
            )
          })}
          {!linhas.length && <tr><td colSpan="7">{carregando ? <Carregando texto="Carregando solicitações…" /> : 'Nenhuma solicitação.'}</td></tr>}
        </tbody>
      </table>
      <p className="hint">Clique em uma linha para atualizar a solicitação. Cada perfil edita apenas os campos sob sua responsabilidade.</p>
    </>
  )
}
