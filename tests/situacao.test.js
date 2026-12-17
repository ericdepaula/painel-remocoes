// Situação mostrada na tela: "Nova" é calculada (o banco só conhece "Em andamento").
import { expect, test } from 'vitest'
import { situacao } from '../src/lib/situacao.js'

test.each([
  ['sem nada do prestador', {}, 'Nova'],
  ['"Recebido"', { h_confirm: '2026-12-14T15:00:00Z' }, 'Em andamento'],
  ['viatura sem "Recebido"', { viat: 'V-01' }, 'Em andamento'],
  ['chegada sem "Recebido"', { h_upa: '2026-12-14T15:00:00Z' }, 'Em andamento'],
  ['retorno chamado depois do "Recebido"', { h_confirm: '2026-12-14T15:00:00Z', h_cham2: '2026-12-14T16:00:00Z' }, 'Em andamento'],
])('em andamento no banco, %s: %s', (_nome, extra, esperado) => {
  expect(situacao({ desf: 'Em andamento', ...extra })).toBe(esperado)
})

test('finalizada ou cancelada nunca é Nova, mesmo sem "Recebido"', () => {
  expect(situacao({ desf: 'Cancelada' })).toBe('Cancelada')
  expect(situacao({ desf: 'Negado – retorno à origem' })).toBe('Negado – retorno à origem')
})
