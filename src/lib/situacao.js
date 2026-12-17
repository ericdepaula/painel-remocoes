// Situação mostrada na lista, nos filtros e nos Indicadores. "Nova" existe só na tela: no banco a solicitação é
// "Em andamento" desde o registro, e as regras (alertas, push, fechamento do mês, 24 h) continuam usando `desf`.
// Deixa de ser Nova com o "Recebido" ou quando o prestador preenche qualquer campo dele (viatura, chegada...).
import { CAMPOS_PRESTADOR, SITUACOES } from './campos.js'

export const NOVA = 'Nova'
export const SITUACOES_TELA = [NOVA, ...SITUACOES]

export function situacao(sol) {
  if (sol.desf !== 'Em andamento') return sol.desf
  return sol.h_confirm || CAMPOS_PRESTADOR.some((c) => sol[c]) ? sol.desf : NOVA
}
