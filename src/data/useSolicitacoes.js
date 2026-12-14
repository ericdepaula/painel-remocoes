// Carrega solicitações/config/destinos e mantém a lista em tempo real (com recarga ao reconectar).
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase.js'

const achatar = (l) => {
  const { destinos, ...resto } = l
  return { ...resto, destino_nome: destinos?.nome ?? resto.destino_nome ?? null }
}

export function useSolicitacoes(competencia) {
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
      let q = supabase.from('solicitacoes').select('*, destinos(nome)').order('criado_em', { ascending: false })
      if (competencia) q = q.eq('competencia', competencia)
      const [s, c, d] = await Promise.all([
        q,
        supabase.from('config').select('*').eq('id', 1).single(),
        supabase.from('destinos').select('*').order('nome'),
      ])
      if (meu !== reqRef.current) return
      const e = s.error || c.error || d.error
      if (e) { setErro(e.message); return }
      destinosRef.current = d.data || []
      setDestinos(d.data || [])
      setConfig(c.data)
      setLista((s.data || []).map(achatar))
      setErro(null)
    } catch (e) {
      if (meu === reqRef.current) setErro(e?.message || 'Falha ao carregar')
    } finally {
      if (meu === reqRef.current) setCarregando(false)
    }
  }, [competencia])

  useEffect(() => {
    recarregar()
    let caiu = false
    const aplicar = (p) => {
      if (p.eventType !== 'INSERT' && p.eventType !== 'UPDATE') return
      const nome = destinosRef.current.find((x) => x.id === p.new.destino_id)?.nome ?? null
      const linha = { ...p.new, destino_nome: nome }
      if (competencia && linha.competencia && linha.competencia !== competencia) return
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
    return () => { document.removeEventListener('visibilitychange', visivel); supabase.removeChannel(canal) }
  }, [recarregar, competencia])

  return { lista, config, destinos, carregando, erro, recarregar }
}
