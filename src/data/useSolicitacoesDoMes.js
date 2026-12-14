// Solicitações de UMA competência para Indicadores e Atrasos: busca o mês inteiro no banco, paginado
// (api.buscarSolicitacoesDoMes, sem o corte de 1000 linhas do PostgREST), e sobrepõe as linhas da lista
// do painel (useSolicitacoes, em tempo real) do mesmo mês — elas são as mais novas. Assim os números de
// um mês antigo/fechado não dependem do que está carregado no painel, e o mês corrente segue ao vivo.
import { useEffect, useMemo, useState } from 'react'
import { buscarSolicitacoesDoMes } from './api.js'

// Junta busca do mês + lista ao vivo (por id; a ao vivo prevalece) e resolve destino_nome pelo cadastro.
export function mesclarDoMes(doMes, lista, mes, destinos) {
  const nomes = new Map((destinos || []).map((d) => [d.id, d.nome]))
  const porId = new Map()
  const comNome = (r) => ({ ...r, destino_nome: r.destino_nome ?? nomes.get(r.destino_id) ?? null })
  for (const r of doMes) porId.set(r.id, comNome(r))
  for (const r of lista || []) if (r.competencia === mes) porId.set(r.id, comNome({ ...porId.get(r.id), ...r }))
  return [...porId.values()]
}

export function useSolicitacoesDoMes(mes, lista, destinos) {
  const [busca, setBusca] = useState({ mes: null, linhas: [], erro: null })
  useEffect(() => {
    if (!/^\d{4}-\d{2}$/.test(mes || '')) return undefined
    let vivo = true
    buscarSolicitacoesDoMes(mes).then(
      (linhas) => { if (vivo) setBusca({ mes, linhas, erro: null }) },
      (e) => { if (vivo) setBusca({ mes, linhas: [], erro: e?.message || 'Falha ao carregar a competência' }) },
    )
    return () => { vivo = false }
  }, [mes])
  const doMes = busca.mes === mes ? busca.linhas : []
  const sols = useMemo(() => mesclarDoMes(doMes, lista, mes, destinos), [doMes, lista, mes, destinos])
  return { sols, carregando: busca.mes !== mes, erro: busca.mes === mes ? busca.erro : null }
}
