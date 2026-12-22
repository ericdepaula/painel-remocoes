// Carrega a lista do painel, config e destinos e mantém a lista em tempo real (com recarga ao reconectar
// e ao voltar para a aba).
// A lista do painel NÃO é a tabela inteira (o PostgREST corta respostas em 1000 linhas e cada recarga
// baixaria tudo pelo 4G do prestador): só solicitações "Em andamento" + as finalizadas nos últimos
// DIAS_PAINEL dias (cobre a janela de 24 h, reaberturas pela gestão e o mês anterior até o fechamento).
// Indicadores e Atrasos buscam a competência inteira à parte (useSolicitacoesDoMes).
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase.js'
import { buscarSolicitacoesDoPainel } from './api.js'

export const DIAS_PAINEL = 35
export const desdeDoPainel = (agora = Date.now()) => new Date(agora - DIAS_PAINEL * 864e5).toISOString()

const achatar = (l) => {
  const { destinos, ...resto } = l
  return { ...resto, destino_nome: destinos?.nome ?? resto.destino_nome ?? null }
}

export function useSolicitacoes() {
  const [lista, setLista] = useState([])
  const [config, setConfig] = useState(null)
  const [destinos, setDestinos] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState(null)
  const destinosRef = useRef([])

  const reqRef = useRef(0)

  const recarregar = useCallback(async () => {
    const meu = ++reqRef.current // descarta respostas de chamadas antigas
    try {
      const [s, c, d] = await Promise.all([
        buscarSolicitacoesDoPainel(desdeDoPainel()),
        supabase.from('config').select('*').eq('id', 1).single(),
        supabase.from('destinos').select('*').order('nome'),
      ])
      if (meu !== reqRef.current) return
      const e = c.error || d.error
      if (e) { setErro(e.message); return }
      destinosRef.current = d.data || []
      setDestinos(d.data || [])
      setConfig(c.data)
      setLista((s || []).map(achatar))
      setErro(null)
    } catch (e) {
      if (meu === reqRef.current) setErro(e?.message || 'Falha ao carregar')
    } finally {
      if (meu === reqRef.current) setCarregando(false)
    }
  }, [])

  useEffect(() => {
    recarregar()
    let caiu = false
    const aplicar = (p) => {
      if (p.eventType !== 'INSERT' && p.eventType !== 'UPDATE') return
      const nome = destinosRef.current.find((x) => x.id === p.new.destino_id)?.nome ?? null
      const linha = { ...p.new, destino_nome: nome }
      setLista((ant) => {
        const i = ant.findIndex((x) => x.id === linha.id)
        if (i >= 0) { const c = ant.slice(); c[i] = { ...ant[i], ...linha }; return c }
        return [linha, ...ant]
      })
    }
    const canal = supabase
      .channel('solicitacoes-rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'solicitacoes' }, aplicar)
      .subscribe((status) => {
        if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) caiu = true
        else if (status === 'SUBSCRIBED' && caiu) { caiu = false; recarregar() }
      })
    const visivel = () => { if (document.visibilityState === 'visible') recarregar() }
    document.addEventListener('visibilitychange', visivel)
    // Rede caiu ou voltou: recarrega nos dois casos (caiu -> a falha vira `erro`; voltou -> limpa o erro).
    window.addEventListener('offline', recarregar)
    window.addEventListener('online', recarregar)
    return () => {
      window.removeEventListener('offline', recarregar); window.removeEventListener('online', recarregar)
      document.removeEventListener('visibilitychange', visivel); supabase.removeChannel(canal)
    }
  }, [recarregar])

  return { lista, config, destinos, carregando, erro, recarregar }
}
