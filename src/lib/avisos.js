// Central de notificações (sino do cabeçalho): transforma linhas do `historico` em avisos.
// Mesmas regras do push (push_evento, migration 0007), para o sino e o celular dizerem a mesma coisa:
// - um salvamento (mesma ficha, mesmo horário, mesmo perfil) = um aviso;
// - quem alterou não é avisado (o perfil autor não vê o próprio aviso);
// - ficha já finalizada não avisa mais, salvo quando volta para "Em andamento";
// - texto do aviso = montarMensagem da Edge Function (sem nome do paciente nem valor de campo).
// O estado "lido" é do aparelho (localStorage), porque as contas são compartilhadas por perfil.
import { montarMensagem } from '../../supabase/functions/notificar-prestador/mensagem.ts'

export const DIAS_AVISOS = 3
export const CHAVE_LIDOS = 'remocoes-avisos-lidos'
const ANDAMENTO = 'Em andamento'
const FORA = ['editado_por_nome', 'campos_gestao', 'finalizado_em']

// Classifica um salvamento (linhas do historico) como o push_evento do banco; null = não avisa.
export function classificar(linhas, registro) {
  if (linhas.some((h) => h.campo === '(criada)')) return { evento: 'nova', essencial: true, campos: [] }
  const mud = Object.fromEntries(linhas.filter((h) => !FORA.includes(h.campo) && !h.campo.startsWith('('))
    .map((h) => [h.campo, h]))
  const campos = Object.keys(mud).sort()
  if (!campos.length) return null
  const desf = mud.desf
  const ok = (evento) => ({ evento, essencial: true, campos })
  if (desf) {
    if (desf.valor_anterior !== ANDAMENTO) return desf.valor_novo === ANDAMENTO ? ok('reaberta') : null
    if (desf.valor_novo !== ANDAMENTO) return ok('finalizada')
  } else if (registro?.finalizado_em && linhas[0].em > registro.finalizado_em) {
    return null // correção numa ficha já finalizada
  }
  const ligou = (c) => mud[c] && mud[c].valor_anterior !== 'true' && mud[c].valor_novo === 'true'
  if (ligou('iot') || ligou('vaga_zero')) return ok('critica')
  const preencheu = (c) => mud[c] && mud[c].valor_anterior == null && mud[c].valor_novo != null
  if (preencheu('h_cham2')) return ok('retorno')
  // "Recebido" do prestador é essencial (decisão do Eric, 17/12/2026).
  if (preencheu('h_confirm') || preencheu('h_confirm2')) return ok('confirmada')
  return { evento: 'alteracao', essencial: false, campos }
}

// historico: linhas já sem o perfil do usuário, mais novas primeiro. lista: solicitações do painel.
export function montarAvisos(historico, lista) {
  const porId = new Map(lista.map((r) => [r.id, r]))
  const grupos = new Map()
  for (const h of historico) {
    const chave = `${h.solicitacao_id}|${h.em}|${h.perfil}`
    if (!grupos.has(chave)) grupos.set(chave, [])
    grupos.get(chave).push(h)
  }
  const avisos = []
  for (const [chave, linhas] of grupos) {
    const { solicitacao_id: id, em, perfil: autor } = linhas[0]
    const registro = porId.get(id)
    const ev = classificar(linhas, registro)
    if (!ev) continue
    const msg = montarMensagem({ autor, ...ev, record: { id, ...registro } })
    avisos.push({ chave, id, em, essencial: ev.essencial, titulo: msg.title, texto: msg.body })
  }
  return avisos.sort((a, b) => (a.em < b.em ? 1 : a.em > b.em ? -1 : 0))
}

// "agora", "há 5 min", "há 2 h", "ontem", "há 3 dias".
export function haQuanto(iso, agora = Date.now()) {
  const min = Math.max(0, Math.floor((agora - new Date(iso).getTime()) / 60000))
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `há ${h} h`
  const d = Math.floor(h / 24)
  return d === 1 ? 'ontem' : `há ${d} dias`
}

export function lerLidos() {
  try { return new Set(JSON.parse(localStorage.getItem(CHAVE_LIDOS)) ?? []) } catch { return new Set() }
}
// Guarda só as chaves que ainda aparecem no sino (a lista não cresce para sempre).
export function salvarLidos(lidos, avisos) {
  const vivas = avisos.map((a) => a.chave).filter((c) => lidos.has(c))
  try { localStorage.setItem(CHAVE_LIDOS, JSON.stringify(vivas)) } catch { /* modo privado */ }
}
