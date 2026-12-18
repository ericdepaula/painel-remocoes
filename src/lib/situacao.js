// Situação mostrada na lista, nos filtros e nos Indicadores. "Nova" e "Retornando à unidade" existem só na tela: no banco
// a solicitação é "Em andamento" desde o registro, e as regras (alertas, push, fechamento do mês, 24 h) continuam usando `desf`.
// Nova: até o "Recebido" ou até o prestador preencher qualquer campo dele (viatura, chegada...).
// Retornando à unidade: retorno pedido (h_cham2) ou ambulância já no destino para buscar (h_busca), até a chegada de volta (h_ret).
import { CAMPOS_PRESTADOR, SITUACOES } from './campos.js'

export const NOVA = 'Nova'
export const RETORNANDO = 'Retornando à unidade'
export const SITUACOES_TELA = [NOVA, SITUACOES[0], RETORNANDO, ...SITUACOES.slice(1)]

export function situacao(sol) {
  if (sol.desf !== 'Em andamento') return sol.desf
  if ((sol.h_cham2 || sol.h_busca) && !sol.h_ret) return RETORNANDO
  return sol.h_confirm || CAMPOS_PRESTADOR.some((c) => sol[c]) ? sol.desf : NOVA
}
