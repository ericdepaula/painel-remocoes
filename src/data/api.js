// Gravações e RPCs no Supabase; todas lançam Error com a mensagem do banco.
import { supabase } from './supabase.js'

function ok({ data, error }) {
  if (error) throw new Error(error.message)
  return data
}

export async function criarSolicitacao(campos, nome) {
  return ok(await supabase.from('solicitacoes').insert({ ...campos, editado_por_nome: nome }).select().single())
}

// Envia só os campos alterados (evita sobrescrever o que o outro perfil gravou).
export async function atualizarSolicitacao(id, alteracoes, nome) {
  return ok(await supabase.from('solicitacoes').update({ ...alteracoes, editado_por_nome: nome }).eq('id', id).select().single())
}

export async function confirmarRecebimento(id, perna, nome) {
  return ok(await supabase.rpc('confirmar_recebimento', { p_id: id, p_perna: perna, p_nome: nome }))
}
export async function reabrirSolicitacao(id, motivo, nome) {
  return ok(await supabase.rpc('reabrir_solicitacao', { p_id: id, p_motivo: motivo, p_nome: nome }))
}
export async function fecharCompetencia(mes, nome) {
  return ok(await supabase.rpc('fechar_competencia', { p_mes: mes, p_nome: nome }))
}
export async function reabrirCompetencia(mes, motivo, nome) {
  return ok(await supabase.rpc('reabrir_competencia', { p_mes: mes, p_motivo: motivo, p_nome: nome }))
}
export async function atualizarConfig(campos) {
  return ok(await supabase.from('config').update(campos).eq('id', 1).select().single())
}
export async function buscarHistorico(id) {
  return ok(await supabase.from('historico').select('*').eq('solicitacao_id', id).order('em', { ascending: false }))
}

// ---- Administração ----
export async function listarCompetencias() {
  return ok(await supabase.from('competencias').select('*').order('mes', { ascending: false }))
}
export async function adicionarDestino(nome) {
  return ok(await supabase.from('destinos').insert({ nome }).select().single())
}
export async function alternarDestino(id, ativo) {
  return ok(await supabase.from('destinos').update({ ativo }).eq('id', id).select().single())
}
// Lê todas as páginas (PostgREST limita a resposta a 1000 linhas); `montar` recebe (de, ate) e devolve a consulta.
const PAGINA = 1000
async function todasAsPaginas(montar) {
  const tudo = []
  for (let de = 0; ; de += PAGINA) {
    const pagina = ok(await montar(de, de + PAGINA - 1))
    tudo.push(...pagina)
    if (pagina.length < PAGINA) return tudo
  }
}
// Lista do painel (useSolicitacoes): em andamento OU finalizadas desde `desdeIso`, com o nome do destino.
// Valores entre aspas no filtro `or` (o horário ISO tem '.' e ':', reservados no PostgREST).
export async function buscarSolicitacoesDoPainel(desdeIso) {
  return todasAsPaginas((de, ate) =>
    supabase.from('solicitacoes').select('*, destinos(nome)')
      .or(`desf.eq."Em andamento",finalizado_em.gte."${desdeIso}"`)
      .order('criado_em', { ascending: false }).order('id').range(de, ate))
}
export async function buscarSolicitacoesDoMes(mes) {
  return todasAsPaginas((de, ate) =>
    supabase.from('solicitacoes').select('*').eq('competencia', mes).order('id').range(de, ate))
}
// Solicitações com chegada da ambulância (ida h_upa, volta h_busca, retorno de negado h_dest/h_ret) dentro do mês, de qualquer competência:
// a franquia conta cada trajeto no mês em que ele foi executado.
// shortcut: Brasília fixo em UTC−3 (sem horário de verão desde 2019); se voltar o horário de verão, calcular pelo fuso.
export async function buscarChegadasDoMes(mes) {
  const [a, m] = mes.split('-').map(Number)
  const ini = new Date(Date.UTC(a, m - 1, 1, 3)).toISOString()
  const fim = new Date(Date.UTC(a, m, 1, 3)).toISOString()
  return todasAsPaginas((de, ate) =>
    supabase.from('solicitacoes').select('*')
      .or(['h_upa', 'h_busca', 'h_dest', 'h_ret'].map((c) => `and(${c}.gte."${ini}",${c}.lt."${fim}")`).join(','))
      .order('id').range(de, ate))
}
// Franquia congelada no fechamento do mês (migration 0008); null se o mês está aberto ou ainda não existe.
export async function franquiaDoMes(mes) {
  const linha = ok(await supabase.from('competencias').select('franquia').eq('mes', mes).maybeSingle())
  return linha?.franquia ?? null
}
// Histórico de um mês = linhas do historico cujas solicitações têm essa competência (embed interno, sem lista de ids na URL).
export async function listarHistoricoDoMes(mes) {
  const linhas = await todasAsPaginas((de, ate) =>
    supabase.from('historico').select('*, solicitacoes!inner(competencia)').eq('solicitacoes.competencia', mes).order('id').range(de, ate))
  return linhas.map(({ solicitacoes, ...h }) => h)
}
// Sino de notificações: alterações recentes feitas pelos OUTROS perfis (quem alterou não é avisado).
export async function buscarAvisos(meuPerfil, desdeIso) {
  return ok(await supabase.from('historico').select('solicitacao_id, campo, valor_anterior, valor_novo, perfil, em')
    .neq('perfil', meuPerfil).gte('em', desdeIso).order('em', { ascending: false }).limit(500))
}
