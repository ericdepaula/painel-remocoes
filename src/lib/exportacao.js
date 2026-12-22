// Monta as linhas das exportações CSV (solicitações e histórico) já formatadas para o Excel.
import { kgBR, ROTULOS } from './campos.js'
import { formatarCompleto } from './tempo.js'
import { dataBR } from './idade.js'

const BOOLS = new Set(['iot', 'dva', 'acomp', 'pront', 'vaga_zero'])
const ehData = (k) => k.startsWith('h_') || k === 'exame_em' || k === 'criado_em' || k === 'finalizado_em'

export const COLUNAS_SOLICITACOES = Object.keys(ROTULOS).filter((c) => c !== 'campos_gestao').concat('campos_gestao')

export const COLUNAS_HISTORICO = ['em', 'perfil', 'nome', 'solicitacao_id', 'campo', 'valor_anterior', 'valor_novo']
export const ROTULOS_HISTORICO = {
  em: 'Quando', perfil: 'Perfil', nome: 'Nome', solicitacao_id: 'Nº',
  campo: 'Campo', valor_anterior: 'De', valor_novo: 'Para',
}

export function linhasSolicitacoes(lista, destinos) {
  const nomes = new Map(destinos.map((d) => [d.id, d.nome]))
  return lista.map((l) => {
    const o = {}
    for (const c of COLUNAS_SOLICITACOES) {
      const v = l[c]
      if (v === null || v === undefined) o[c] = ''
      else if (c === 'destino_id') o[c] = nomes.get(v) ?? ''
      else if (BOOLS.has(c)) o[c] = v ? 'Sim' : 'Não'
      else if (ehData(c)) o[c] = formatarCompleto(v)
      else if (c === 'data_nascimento') o[c] = dataBR(v)
      else if (c === 'peso') o[c] = kgBR(v)
      else if (Array.isArray(v)) o[c] = v.join(', ')
      else o[c] = v
    }
    return o
  })
}

// O histórico guarda valores como texto: converte datas h_* e booleanos 'true'/'false'.
function valorHistorico(campo, v) {
  if (v === null || v === undefined) return ''
  if (BOOLS.has(campo) && (v === 'true' || v === 'false')) return v === 'true' ? 'Sim' : 'Não'
  if (campo.startsWith('h_') || campo === 'exame_em') return formatarCompleto(v) || v
  if (campo === 'data_nascimento') return dataBR(v)
  if (campo === 'peso') return kgBR(v)
  return v
}

export function linhasHistorico(historico) {
  return historico.map((h) => ({
    em: formatarCompleto(h.em),
    perfil: h.perfil ?? '',
    nome: h.nome ?? '',
    solicitacao_id: h.solicitacao_id ?? '',
    campo: ROTULOS[h.campo] || h.campo || '',
    valor_anterior: valorHistorico(h.campo || '', h.valor_anterior),
    valor_novo: valorHistorico(h.campo || '', h.valor_novo),
  }))
}
