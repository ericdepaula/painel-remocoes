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
export async function buscarSolicitacoesDoMes(mes) {
  return ok(await supabase.from('solicitacoes').select('*').eq('competencia', mes).order('criado_em'))
}
// Histórico de um mês = linhas do historico cujas solicitações têm essa competência.
export async function listarHistoricoDoMes(mes) {
  const sols = ok(await supabase.from('solicitacoes').select('id').eq('competencia', mes))
  const ids = sols.map((s) => s.id)
  if (!ids.length) return []
  return ok(await supabase.from('historico').select('*').in('solicitacao_id', ids).order('em'))
}
