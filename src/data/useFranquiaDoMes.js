// Franquia de UM mês: trajetos com chegada no mês (de qualquer competência, api.buscarChegadasDoMes) somados à
// lista ao vivo do painel, e o limite congelado no fechamento (api.franquiaDoMes; null = usar config.franquia).
// contaFranquia filtra pelo mês da chegada, então linhas a mais na lista ao vivo não mudam a conta.
import { useEffect, useMemo, useState } from 'react'
import { buscarChegadasDoMes, franquiaDoMes } from './api.js'

const VAZIO = { linhas: [], limite: null, erro: null }

export function useFranquiaDoMes(mes, lista) {
  const [busca, setBusca] = useState({ mes: null, ...VAZIO })
  useEffect(() => {
    if (!/^\d{4}-\d{2}$/.test(mes || '')) return undefined
    let vivo = true
    // Limite sem a coluna (migration 0010 ainda não aplicada) ou com erro: cai para config.franquia.
    Promise.all([buscarChegadasDoMes(mes), franquiaDoMes(mes).catch(() => null)]).then(
      ([linhas, limite]) => { if (vivo) setBusca({ mes, linhas, limite, erro: null }) },
      (e) => { if (vivo) setBusca({ mes, ...VAZIO, erro: e?.message || 'Falha ao carregar a franquia do mês' }) },
    )
    return () => { vivo = false }
  }, [mes])
  const atual = busca.mes === mes ? busca : VAZIO
  const chegadas = useMemo(() => {
    const porId = new Map(atual.linhas.map((r) => [r.id, r]))
    for (const r of lista || []) porId.set(r.id, { ...porId.get(r.id), ...r })
    return [...porId.values()]
  }, [atual.linhas, lista])
  return { chegadas, limite: atual.limite, erro: atual.erro }
}
