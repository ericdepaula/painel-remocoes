// Testes da paginação das consultas de exportação em api.js (supabase simulado).
import { vi } from 'vitest'

const respostas = []
const chamadas = []
const q = {}
for (const m of ['select', 'eq', 'order', 'in', 'or']) q[m] = vi.fn((...a) => { chamadas.push([m, ...a]); return q })
q.range = vi.fn((...a) => { chamadas.push(['range', ...a]); return Promise.resolve({ data: respostas.shift(), error: null }) })
vi.mock('../src/data/supabase.js', () => ({ supabase: { from: vi.fn(() => q) } }))
import { buscarSolicitacoesDoMes, buscarChegadasDoMes, listarHistoricoDoMes } from '../src/data/api.js'

const linhas = (n) => Array.from({ length: n }, (_, i) => ({ id: i, solicitacoes: { competencia: '2026-12' } }))
beforeEach(() => { respostas.length = 0; chamadas.length = 0 })

test('solicitações: pagina até uma página incompleta', async () => {
  respostas.push(linhas(1000), linhas(3))
  expect(await buscarSolicitacoesDoMes('2026-12')).toHaveLength(1003)
  expect(q.range.mock.calls.slice(-2)).toEqual([[0, 999], [1000, 1999]])
})

test('histórico: embed interno, sem .in, pagina e remove o embed', async () => {
  respostas.push(linhas(1000), linhas(3))
  const r = await listarHistoricoDoMes('2026-12')
  expect(r).toHaveLength(1003)
  expect(r[0]).not.toHaveProperty('solicitacoes')
  expect(chamadas).toContainEqual(['select', '*, solicitacoes!inner(competencia)'])
  expect(chamadas).toContainEqual(['eq', 'solicitacoes.competencia', '2026-12'])
  expect(chamadas.some((c) => c[0] === 'in')).toBe(false)
})

test('chegadas do mês: ida ou volta dentro do mês de Brasília (03:00 UTC), paginado', async () => {
  respostas.push(linhas(2))
  expect(await buscarChegadasDoMes('2026-12')).toHaveLength(2)
  expect(chamadas.find((c) => c[0] === 'or')[1]).toBe(
    'and(h_upa.gte."2026-12-01T03:00:00.000Z",h_upa.lt."2027-01-01T03:00:00.000Z"),and(h_busca.gte."2026-12-01T03:00:00.000Z",h_busca.lt."2027-01-01T03:00:00.000Z")')
})
