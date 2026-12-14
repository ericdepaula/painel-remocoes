// Testes do hook useSolicitacoes: carga inicial, realtime e recarga ao reconectar.
import { renderHook, waitFor, act } from '@testing-library/react'
import { vi } from 'vitest'

const h = vi.hoisted(() => ({ selects: [], statusCb: null, handler: null }))
vi.mock('../src/data/supabase.js', () => {
  const dados = {
    solicitacoes: [{ id: 'REM-1', nome: 'A', destino_id: 1, destinos: { nome: 'Hosp X' } }],
    config: { id: 1, franquia: 400 },
    destinos: [{ id: 1, nome: 'Hosp X' }, { id: 2, nome: 'Hosp Y' }],
  }
  const consulta = (t) => {
    const q = {
      select: () => { if (t === 'solicitacoes') h.selects.push(1); return q },
      order: () => q, eq: () => q, single: () => q, maybeSingle: () => q,
      then: (res) => res({ data: t === 'config' ? dados.config : dados[t], error: null }),
    }
    return q
  }
  const canal = { on: (_t, _f, cb) => { h.handler = cb; return canal }, subscribe: (cb) => { h.statusCb = cb; return canal } }
  return { supabase: { from: consulta, channel: () => canal, removeChannel: vi.fn() } }
})
import { useSolicitacoes } from '../src/data/useSolicitacoes.js'

beforeEach(() => { h.selects.length = 0 })

test('carga inicial achata destino_nome', async () => {
  const { result } = renderHook(() => useSolicitacoes())
  await waitFor(() => expect(result.current.carregando).toBe(false))
  expect(result.current.lista[0].destino_nome).toBe('Hosp X')
})

test('reconectar após CHANNEL_ERROR recarrega a lista', async () => {
  const { result } = renderHook(() => useSolicitacoes())
  await waitFor(() => expect(result.current.carregando).toBe(false))
  expect(h.selects).toHaveLength(1)
  await act(async () => { h.statusCb('SUBSCRIBED') })
  expect(h.selects).toHaveLength(1)
  await act(async () => { h.statusCb('CHANNEL_ERROR') })
  await act(async () => { h.statusCb('SUBSCRIBED') })
  await waitFor(() => expect(h.selects).toHaveLength(2))
})

test('UPDATE substitui a linha de mesmo id e resolve destino_nome', async () => {
  const { result } = renderHook(() => useSolicitacoes())
  await waitFor(() => expect(result.current.carregando).toBe(false))
  act(() => { h.handler({ eventType: 'UPDATE', new: { id: 'REM-1', nome: 'B', destino_id: 2 } }) })
  expect(result.current.lista).toHaveLength(1)
  expect(result.current.lista[0]).toMatchObject({ nome: 'B', destino_nome: 'Hosp Y' })
  act(() => { h.handler({ eventType: 'INSERT', new: { id: 'REM-2', destino_id: 1 } }) })
  expect(result.current.lista[0].id).toBe('REM-2')
})
