// Situação mostrada na tela: "Nova" é calculada (o banco só conhece "Em andamento").
import { expect, test } from 'vitest'
import { situacao } from '../src/lib/situacao.js'

test.each([
  ['sem nada do prestador', {}, 'Nova'],
  ['"Recebido"', { h_confirm: '2026-12-14T15:00:00Z' }, 'Em andamento'],
  ['viatura sem "Recebido"', { viat: 'V-01' }, 'Em andamento'],
  ['chegada sem "Recebido"', { h_upa: '2026-12-14T15:00:00Z' }, 'Em andamento'],
  ['retorno pedido', { h_confirm: '2026-12-14T15:00:00Z', h_cham2: '2026-12-14T16:00:00Z' }, 'Retornando à unidade'],
  ['chegada ao destino para buscar sem o pedido anotado', { h_confirm: '2026-12-14T15:00:00Z', h_busca: '2026-12-14T16:30:00Z' }, 'Retornando à unidade'],
  ['paciente já de volta à UPA', { h_confirm: '2026-12-14T15:00:00Z', h_cham2: '2026-12-14T16:00:00Z', h_ret: '2026-12-14T17:00:00Z' }, 'Em andamento'],
])('em andamento no banco, %s: %s', (_nome, extra, esperado) => {
  expect(situacao({ desf: 'Em andamento', ...extra })).toBe(esperado)
})

test('finalizada ou cancelada nunca é Nova, mesmo sem "Recebido"', () => {
  expect(situacao({ desf: 'Cancelada' })).toBe('Cancelada')
  expect(situacao({ desf: 'Negado – retorno à origem' })).toBe('Negado – retorno à origem')
})

test('retornando à unidade só enquanto está em andamento no banco', () => {
  expect(situacao({ desf: 'Negado – retorno à origem', h_cham2: '2026-12-14T16:00:00Z' })).toBe('Negado – retorno à origem')
})
